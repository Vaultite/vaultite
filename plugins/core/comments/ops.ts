import { byUser, type OpCtx, OpError } from "../../../core/plugins.ts"
import { plugin } from "./self.ts"
import { comments, changed, drawing, drop, lineText, past, put, reopen, of } from "./store.ts"
import { emit } from "./events.ts"
import { cut, plant, proposeText, review, textOf } from "./proposals.ts"
import { focus } from "./socket.ts"
import { nearest, tally } from "./text.ts"
import type { Comment, Reply } from "./types.ts"

const AS = { type: "string", description: "your name on it, when several agents work with the user (default: the companion's)" } as const
const PATH = { type: "string", format: "path", description: "the note (Notes/Idea.md); default: the one the user is in" } as const
const LINE = { type: "integer", minimum: 0, description: "a line of it (from 1, counting its frontmatter)" } as const
const FIND = { type: "string", description: "text in that line or near it, exactly as in the file (the occurrence nearest line)" } as const

type Place = { path?: string; line?: number; find?: string }
const author = async (p: { as?: string }, ctx: OpCtx) => {
  const n = p.as?.trim() ?? ""
  return await plugin.ask("companion:named", n || ctx.who.agent || "Agent", n)
}
function target(p: Place) {
  const path = p.path || focus()?.path
  if (!path) throw new OpError("the user has no note open: give `path`")
  if (drawing(path)) throw new OpError(`${path} is a drawing: comments are for notes (companion say --find <id> by an element)`)
  const t: Place & { path: string } = { path }
  if (p.line !== undefined) t.line = p.line
  if (p.find) t.find = p.find
  return t
}
const byText = (c: Comment) => (c.by === "guest" ? `${c.agent} (a guest: not the user)` : c.by === "user" ? "the user" : c.agent)
const where = (p: Place) => p.path || focus()?.path || "a note"

plugin.op({
  id: "comments.add",
  cli: "comments add",
  summary: "Comment on a note, by a line or a passage, until the user resolves it; they can reply (with id, your words join its replies).",
  help: `For what's worth keeping a moment: an answer to their ask, a thought on what they wrote. The user's reply to it reaches
the companion's agents as a moment; replying back: with id (the comment's), your words join its replies.

  vau comments add "Alice moved this to Thursday." --path Notes/Plans.md --find "Meet Alice"
  vau comments add "Yes, both work." --id c12f`,
  kind: "write",
  lock: false,
  params: { id: { type: "string", description: "a comment to reply in" }, path: PATH, line: LINE, find: FIND,
    text: { type: "string", required: true, description: "the comment (Markdown, short)" }, as: AS },
  args: ["text"],
  run: async (p, ctx) => {
    const name = await author(p, ctx)
    if (p.id) {
      const c = comments.get(p.id) ?? reopen(p.id)
      if (!c || c.kind !== "comment") throw new OpError(`there's no comment ${p.id}`, 404)
      const reply: Reply = { by: "agent", text: p.text, t: Date.now() }
      if (c.by) reply.name = name
      c.replies = [...(c.replies ?? []), reply]
      changed(c)
      emit.wrote({ comment: c, name, how: "reply" })
      return c
    }
    const t = target(p), anchor = !t.find && t.line ? lineText(t.path, t.line) : ""
    const c = put({ kind: "comment", agent: name, text: p.text, ...t, anchor: anchor || undefined })
    emit.wrote({ comment: c, name, how: "comment" })
    return c
  },
  text: (r) => `Commented (${r.id}).`,
  did: (p) => ({ action: "ui", text: `Commented in ${where(p)}`, paths: [], by: p.as || undefined }),
})

plugin.op({
  id: "comments.suggest",
  cli: "comments suggest",
  summary: "Suggest a change in a note: shown struck through and in your colour; the user takes it (Tab) or not (Esc).",
  help: `find is the text to change, exactly as in the file; replace what it becomes (empty: removed).

  vau comments suggest --path Notes/Idea.md --find "recieve" --replace "receive"
  vau comments suggest --find "We could maybe try" --replace "We'll try" --why "Firmer"`,
  kind: "write",
  lock: false,
  params: { find: { ...FIND, description: "the text to change, exactly as in the file" }, replace: { type: "string", required: true, description: "what it becomes" },
    why: { type: "string", description: "a few words on why, by it" }, path: PATH, line: LINE, as: AS },
  run: async (p, ctx) => {
    if (!p.find) throw new OpError("give `find`: the text to change")
    const name = await author(p, ctx), t = target(p)
    const c = put({ kind: "suggestion", agent: name, ...t, replace: p.replace, text: p.why || undefined })
    emit.wrote({ comment: c, name, how: "suggest" })
    return c
  },
  text: (r) => `Suggested (${r.id}).`,
  did: (p) => ({ action: "ui", text: `Suggested a change in ${where(p)}`, paths: [], by: p.as || undefined }),
})

const editIn = (cur: string, find: string, line: number | undefined, text: string) => {
  const best = nearest(cur, find, line)
  if (best < 0) throw new OpError(`"${cut(find, 60)}" isn't in the file: read it again (it may have changed) and copy the text exactly`)
  return cur.slice(0, best) + text + cur.slice(best + find.length)
}

plugin.op({
  id: "comments.propose",
  cli: "comments propose",
  summary: "Propose a large change to a note: shown as tracked changes in your colour that the user takes or leaves one by one. None of it is in the file until they take it.",
  help: `For a change too big to type in before their eyes: a rewrite, a section, several places at once. Give the note as
you'd have it (text: a shadow copy, which is cut into changes; its frontmatter may be left out), or one stretch (find and
replace). While you work it out, you may first plant a placeholder where it will land (pending: what's coming; find: the
text of the line it comes after), then propose with its id to fill it. An accept or reject moment says what they took
("took 3 of 4 changes").

  vau comments propose --path Notes/Plan.md --pending "Risks: checking last week's notes" --find "## Risks"
  vau comments propose --id c4k2 --path Notes/Plan.md --text "$(cat /var/tmp/plan.md)" --why "Tighter, risks updated"
  vau comments propose --find "We could maybe try" --replace "We'll try" --why "Firmer"`,
  kind: "write",
  lock: false,
  params: { text: { type: "string", description: "the whole note as you'd have it (its frontmatter may be left out)" },
    find: { ...FIND, description: "with replace: the text to change, exactly as in the file; with pending: text of the line it comes after" },
    replace: { type: "string", description: "what find becomes (empty: removed)" },
    pending: { type: "string", description: "a placeholder: what you're writing, shown where it will land until you propose" },
    why: { type: "string", description: "a few words on why, on its card" },
    id: { type: "string", description: "your proposal to fill (its placeholders), or to add a placeholder to" }, path: PATH, line: LINE, as: AS },
  run: async (p, ctx) => {
    const name = await author(p, ctx), into = p.id ? comments.get(p.id) : undefined
    if (p.id && (!into || into.kind !== "proposal")) throw new OpError(`there's no proposal ${p.id}`, 404)
    if (into && into.agent.toLowerCase() !== name.toLowerCase()) throw new OpError(`proposal ${into.id} is ${into.agent}'s`, 403)
    const t = target(into ? { ...p, path: into.path } : p), cur = await textOf(ctx, t.path)
    if (p.pending) return plant(ctx, name, t.path, cur, t, p.pending, into)
    let next: string
    if (p.text) next = p.text
    else if (t.find && p.replace !== undefined) next = editIn(cur, t.find, t.line, p.replace)
    else throw new OpError("give text (the note as you'd have it), find and replace, or pending")
    return proposeText(ctx, name, t.path, next, cur, p.why ?? "", into)
  },
  text: (r: Comment) => {
    const ready = (r.changes ?? []).filter((c) => !c.intent), waits = (r.changes?.length ?? 0) - ready.length
    if (!ready.length) return `Placeholder planted (proposal ${r.id}): propose with --id ${r.id} and the text to fill it.`
    const sum = ready.reduce((a, c) => { const x = tally(c); return { come: a.come + x.come, gone: a.gone + x.gone } }, { come: 0, gone: 0 })
    return `Proposed ${ready.length === 1 ? "1 change" : `${ready.length} changes`} (+${sum.come} −${sum.gone} lines) in ${r.path} (${r.id})${waits ? `, ${waits} placeholder${waits === 1 ? "" : "s"} still waiting` : ""}: the user takes or leaves each.`
  },
  did: (p) => ({ action: "ui", text: `Proposed a change to ${where(p)}`, paths: [], by: p.as || undefined }),
})

plugin.op({
  id: "comments.review",
  cli: "comments review",
  summary: "Take or leave an agent's proposal: all its changes, or one (the user's call: agents propose, people decide).",
  help: `  vau comments review c4k2 accept
  vau comments review c4k2 reject --change c8f1`,
  kind: "write",
  lock: false,
  params: { id: { type: "string", required: true, description: "the proposal (c4k2)" },
    verdict: { type: "string", required: true, enum: ["accept", "reject"], description: "accept: take them (written as its agent's); reject: leave them" },
    change: { type: "string", description: "one of its changes (c8f1); default: all those that still fit" } },
  args: ["id", "verdict"],
  run: async (p, ctx) => {
    if (!byUser(ctx.who)) throw new OpError("only the user takes or leaves a proposal (in the app, or vau typed by hand)", 403)
    return review(p.id, p.verdict === "accept" ? "accept" : "reject", p.change || undefined)
  },
  text: (r) => `Took ${r.took}, left ${r.left}${r.failed ? `; ${r.failed} no longer fit${r.failed === 1 ? "s" : ""} the note` : ""}${r.open ? `; ${r.open} still open` : "; it's closed"}.`,
})

plugin.op({
  id: "comments.history",
  cli: "comments history",
  summary: "A note's comments: the ones open in it now, and those resolved (newest last).",
  kind: "read",
  params: { path: PATH },
  run: async (p) => {
    const path = target(p).path
    return { path, open: of(path).filter((c) => c.kind === "comment"), past: past.get(path) ?? [] }
  },
  text: (r) => [`${r.path}: ${r.open.length} open, ${r.past.length} resolved.`,
    ...[...r.open, ...r.past].map((c: Comment) => `- ${c.id}${c.dismissed ? " (resolved)" : ""} by ${byText(c)} at line ${c.line ?? "?"}: ${cut(c.text ?? "", 80)}${c.replies?.length ? ` (${c.replies.length} replies)` : ""}`)].join("\n"),
})

plugin.op({
  id: "comments.clear",
  cli: "comments clear",
  summary: "Take back your comments, suggestions and proposals: one by id, or all of yours.",
  kind: "write",
  lock: false,
  params: { id: { type: "string", description: "the comment (c12f); default: all of yours" }, as: AS },
  run: async (p, ctx) => {
    const name = p.id ? "" : await author(p, ctx)
    const gone = [...comments.values()].filter((c) => !c.by && (p.id ? c.id === p.id : c.agent.toLowerCase() === name.toLowerCase()))
    for (const c of gone) drop(c.id)
    return { cleared: gone.length }
  },
  text: (r) => `Cleared ${r.cleared}.`,
  did: (p) => ({ action: "ui", text: p.id ? `Took back ${p.id}` : "Took back its comments", paths: [], by: p.as || undefined }),
})

