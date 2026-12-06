import type { IncomingMessage } from "node:http"
import { type OpCtx, OpError, readFile } from "../../../core/plugins.ts"
import { requestWriter, type Writer } from "../../../core/vault.ts"
import { plugin } from "./self.ts"
import { comments, changed, drop, placeAt, put } from "./store.ts"
import { emit } from "./events.ts"
import { type Change, changeAt, changesOf, nearest } from "./text.ts"
import type { Comment } from "./types.ts"

const changeId = () => `c${Math.random().toString(36).slice(2, 6)}`
const firstLine = (s: string) => s.split("\n")[0] || undefined
export const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)
export const textOf = async (ctx: OpCtx, p: string) => (await readFile(ctx, p)).text
const writerOf = (ctx: OpCtx): Writer => ({ client: ctx.who.client, agent: ctx.who.agent })

export function proposeText(ctx: OpCtx, name: string, p: string, next: string, cur: string, why = "", into?: Comment) {
  const fm = /^---\n[\s\S]*?\n---\n\n*/.exec(cur)?.[0]
  if (fm && !next.startsWith("---\n")) next = fm + next.replace(/^\n+/, "")
  const changes = changesOf(cur, next, changeId)
  if (!changes.length) throw new OpError("it's the note as it is: nothing to propose")
  const writer = writerOf(ctx)
  let c: Comment
  if (!into) c = put({ kind: "proposal", agent: name, path: p, line: changes[0].line, ...(firstLine(changes[0].find) ? { find: firstLine(changes[0].find) } : {}), changes, writer, ...(why ? { text: why } : {}) })
  else {
    c = Object.assign(into, { changes, writer, t: Date.now() }, why ? { text: why } : {})
    placeAt(c)
    changed(c)
  }
  emit.wrote({ comment: c, name, how: "propose" })
  return c
}

export function plant(ctx: OpCtx, name: string, path: string, cur: string, t: { find?: string; line?: number }, pending: string, into?: Comment) {
  if (!t.find && t.line === undefined) throw new OpError("with pending, give find (the text of the line it comes after) or line")
  const at = t.find ? nearest(cur, t.find, t.line) : -1
  if (t.find && at < 0) throw new OpError(`"${cut(t.find, 60)}" isn't in the file: read it again and copy the text exactly`)
  const line = at >= 0 ? cur.slice(0, at).split("\n").length : Math.max(1, Math.min(t.line!, cur.split("\n").length))
  const ch: Change = { id: changeId(), find: at >= 0 ? t.find! : cur.split("\n")[line - 1] ?? "", text: "", line, intent: cut(pending, 200) }
  let c: Comment
  if (!into) c = put({ kind: "proposal", agent: name, path, line, ...(firstLine(ch.find) ? { find: firstLine(ch.find) } : {}), changes: [ch], writer: writerOf(ctx) })
  else {
    c = into
    c.changes = [...(c.changes ?? []), ch]
    placeAt(c)
    changed(c)
  }
  emit.wrote({ comment: c, name, how: "pending" })
  return c
}

async function take(c: Comment, ch: Change) {
  const writer: Writer = c.writer ?? { client: "cli", agent: c.agent }
  const edit = { path: c.path!, find: ch.find, line: ch.line, text: ch.text }
  if (typeof plugin.service("companion:edit") === "function") return void await plugin.service("companion:edit")!(writer, c.agent, edit)
  const ctx = plugin.ctx()
  await requestWriter.run(writer, async () => {
    const f = await readFile(ctx, edit.path), at = changeAt(f.text, ch)
    if (at < 0) throw new OpError(`"${cut(ch.find, 60)}" isn't in the file`)
    await ctx.api("PUT", "file", { path: f.path, text: f.text.slice(0, at) + ch.text + f.text.slice(at + ch.find.length), base: f.text })
  })
}

export async function review(id: string, verdict: "accept" | "reject", change?: string, from?: IncomingMessage) {
  const c = comments.get(id)
  if (!c || c.kind !== "proposal") throw new OpError(`there's no proposal ${id}`, 404)
  const picked = (c.changes ?? []).filter((x) => (change ? x.id === change : verdict === "reject" || (!x.intent && !x.stale)))
  if (change && !picked.length) throw new OpError(`proposal ${id} has no change ${change}`, 404)
  let took = 0, left = 0, failed = 0
  for (const ch of picked) {
    if (verdict === "accept") {
      if (ch.intent || ch.stale) { failed++; continue }
      try { await take(c, ch); took++ } catch { ch.stale = true; failed++; continue }
    } else if (!ch.intent) left++
    c.changes = (c.changes ?? []).filter((x) => x !== ch)
  }
  c.took = (c.took ?? 0) + took; c.left = (c.left ?? 0) + left
  const open = c.changes?.length ?? 0
  if (open) {
    placeAt(c)
    changed(c)
  } else {
    drop(id)
    const all = c.took + c.left
    emit.answered({ comment: c, verdict: c.took ? "accept" : "reject", from,
      text: `${c.took === all ? "took all" : c.took ? `took ${c.took} of` : "left all"} ${all === 1 ? "the change" : `${all} changes`} of your proposal${c.text ? ` (${cut(c.text, 80)})` : ""}` })
  }
  return { id, took, left, failed, open }
}
