import { type OpCtx, OpError, readFile } from "../../../core/plugins.ts"
import { requestWriter, type Writer } from "../../../core/vault.ts"
import { proposeText } from "@plugins/comments/api"
import { linesIn } from "@plugins/comments/text"
import "./innotes.ts"
import { plugin } from "./self.ts"
import { EMOJI, HIGHLIGHT_MS, str } from "./settings.ts"
import { did, focus, agentOf, setAgent, writingAt, putNote } from "./state.ts"
import { resolve } from "./windowpanes.ts"
import { applyEdit, BIG_EDIT, editText, streams, toolUse, finishStream } from "./edits.ts"
import { apiCtx } from "./chat.ts"
import { AS, PATH, LINE, FIND, PANE, UI, ROW, EL, target, notOnDrawing, who, type Given } from "./args.ts"

export const textOf = async (ctx: OpCtx, p: string) => (await readFile(ctx, p)).text

plugin.provide("companion:edit", (writer: Writer, agent: string, e: { path: string; find: string; line: number; text: string }) =>
  requestWriter.run(writer, () => applyEdit(apiCtx, agentOf(agent), e, false)))
plugin.provide("companion:named", (name: string) => who({ as: name }))

plugin.op({
  id: "companion.edit",
  cli: "companion edit",
  summary: "Write in a note: typed in before the user's eyes when it's open (they can undo it), else saved to the file.",
  help: `Only in pair mode or when they asked you to (a note you write with them, made with open's new). find and text: find replaced by text. after and text: new lines after
the line with that text. Else new lines after line (0: at the top), or at the end. Prefer find or after: a line number
goes stale as they type. Edits of a note go one at a time; each returns once it's in. In the app's chat your words are
typed in as you write them, its place first; your cursor stays at their end.

  vau companion edit --path Notes/Idea.md --find "- [ ] Call Alice" --text "- [x] Call Alice"
  vau companion edit --after "## Budget" --text "- Ask Ben about the budget"
  vau companion edit --path "Notes/Lisbon trip.md" --append --text "## Day one"`,
  kind: "write",
  lock: false,
  params: { path: PATH, find: { type: "string", description: "the text it replaces, exactly as in the file" },
    after: { type: "string", description: "new lines go after the line with this text (exactly as in the file)" },
    line: LINE, append: { type: "boolean", description: "at the end of the file" }, text: { type: "string", required: true, description: "what to write" }, as: AS },
  args: ["text"],
  run: async (p, ctx) => {
    const name = who(p), t = target(p), after = str(p.after) || undefined
    notOnDrawing(t, "change it with companion draw")
    if (t.find && linesIn(t.find) > BIG_EDIT) {
      const cur = await textOf(ctx, t.path!)
      const n = proposeText(ctx, name, t.path!, editText(cur, { find: t.find, line: t.line, text: str(p.text) }), cur)
      return { path: t.path, how: "proposed", id: n.id }
    }
    did(name, "edit", undefined, `${linesIn(str(p.text))} lines in ${t.path ?? "the note"}`)
    const use = toolUse.getStore(), s = use ? streams.get(use) : undefined
    if (s?.edit) {
      const x = s.edit
      x.text = x.e.text = str(p.text)
      finishStream(s)
      try {
        const how = await x.job
        if (how === "stopped") throw new OpError("the user stopped you (Esc) as you wrote it: what you had typed by then stays", 409)
        return { path: x.e.path, how: how === "typed" ? how : await applyEdit(ctx, agentOf(name), x.e) }
      } finally { setAgent(name, {}) }
    }
    const done = writingAt(name, { ...t, ...(after ? { find: after } : {}) })
    try {
      const how = await applyEdit(ctx, agentOf(name), { path: t.path!, find: t.find, after, line: t.line, text: str(p.text), append: !!p.append })
      return { path: t.path, how }
    } finally { done() }
  },
  text: (r) => (r.how === "proposed" ? `Proposed it in ${r.path} instead (${r.id}): it replaces more than ${BIG_EDIT} lines, so the user takes it or not.`
    : `${r.how === "typed" ? "Typed into" : "Wrote"} ${r.path}.`),
  did: (p) => edited(p),
})

export function edited(p: Given) {
  const path = str(p.path) || focus()?.path || ""
  return { action: "edit" as const, text: path ? `Edited ${path}` : "Edited a note", paths: path ? [path] : [], by: who(p) }
}

plugin.op({
  id: "companion.highlight",
  cli: "companion highlight",
  summary: "Highlight text in your colour: in a note (for a while, or kept as ==🟠text== with keep), on a drawing an element, in a pane a terminal's text or a page's element, or the app's UI.",
  help: `  vau companion highlight --find "the budget is due Friday"
  vau companion highlight --path Notes/Idea.md --find "key insight" --keep`,
  kind: "write",
  lock: false,
  params: { find: { ...FIND, description: "the text to highlight, exactly as in the file (in a terminal, on its screen)" }, keep: { type: "boolean", description: "keep it in the file, as a highlight of your colour" },
    path: PATH, line: LINE, pane: PANE, ui: UI, row: ROW, el: EL, as: AS },
  run: async (p, ctx) => {
    const name = who(p), t = await resolve(target(p, true), name)
    if (!t.find && !t.el && !t.ui && !t.row) throw new OpError("give `find`: the text to highlight (in a page, `el`; in the app, `ui`)")
    if (!t.path && p.keep) throw new OpError("keep is for notes")
    did(name, "highlight")
    if (p.keep) notOnDrawing(t, "keep is for notes; its highlight is your selection there for a while")
    const a = setAgent(name, { ...t, pointed: Date.now() })
    if (!p.keep) return putNote({ kind: "highlight", agent: name, ...t }, HIGHLIGHT_MS)
    await applyEdit(ctx, a, { path: t.path!, find: t.find, line: t.line, text: `==${EMOJI[a.tint] ?? ""}${t.find}==` }, false)
    return { path: t.path, kept: true }
  },
  text: (r) => ("kept" in r ? `Highlighted in ${r.path}.` : `Highlighted (${r.id}).`),
  did: (p) => (p.keep ? edited(p) : { action: "ui", text: `Highlighted text in ${str(p.path) || focus()?.path || "a note"}`, paths: [] }),
})
