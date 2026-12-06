import type { IncomingMessage } from "node:http"
import { OpError } from "../../../core/plugins.ts"
import { requestWriter, type Writer } from "../../../core/vault.ts"
import type { Target } from "../../../core/desktop/places.ts"
import { anchorLine, lineCount, put } from "@plugins/comments/api"
import { waiters, agents, notes, said, setSaid, SAID, timers, windows, MAX_TEXT, broadcast, key, focus, agentOf, acted, setAgent, putNote, dropNote } from "./state.ts"
import { addMoment } from "./intake.ts"
import { plugin } from "./self.ts"
import type { Moment, Note } from "./types.ts"
import { sayMs } from "./settings.ts"
import { applyEdit, lineText, vaultText } from "./edits.ts"
import { apiCtx } from "./chat.ts"
import { unhearChats, watchdog } from "./chatturns.ts"
import { textOf } from "./propose.ts"

export type Draw = (text: string, actions: unknown[]) => { text: string; touched: string[] }
export function drawer(p: string): Draw | null {
  const exts = p.slice(p.lastIndexOf("/") + 1).toLowerCase().split(".").slice(1)
  for (let i = 0; i < exts.length; i++) { const fn = plugin.service(`draw:${exts.slice(i).join(".")}`); if (typeof fn === "function") return fn }
  return null
}
export const drawing = (p: string) => !!drawer(p)
export const point = (o: Record<string, unknown>) => (typeof o.x === "number" && typeof o.y === "number" && Number.isFinite(o.x + o.y) ? { x: Math.round(o.x), y: Math.round(o.y) } : {})

export function answer(id: string, verdict: "accept" | "reject" | "dismiss" | "reply", text?: string, from?: IncomingMessage) {
  const n = notes.get(id) ?? said.find((x) => x.id === id)
  if (n?.kind === "say") answerSay(n, verdict, text, from)
}

function answerSay(n: Note, verdict: string, text: string | undefined, from?: IncomingMessage) {
  if (verdict !== "reply" && verdict !== "dismiss") return
  if (notes.has(n.id)) dropNote(n.id)
  saw([n.id])
  if (verdict === "reply" && !text?.trim()) return
  addMoment({ kind: verdict, for: n.agent, item: n.id, bubble: true, path: n.path, line: n.line, ...(n.find ? { find: n.find } : {}),
    text: verdict === "reply" ? text!.slice(0, MAX_TEXT) : n.text }, from)
}

export function saw(ids: string[]) {
  let changed = false
  for (const x of said) if (ids.includes(x.id) && !x.seen) { x.seen = true; changed = true }
  if (changed) broadcast({ t: "said", said })
}

export function hide(id: string) {
  if (notes.get(id)?.kind === "say") dropNote(id)
}

function sayLine(text: string, n: Pick<Note, "find" | "line">) {
  return n.find ? anchorLine(text, n) : n.line ? Math.max(1, Math.min(n.line, lineCount(text))) : null
}

export async function place(id: string) {
  const n = said.find((x) => x.id === id) ?? notes.get(id)
  if (!n || n.kind !== "say" || !n.text?.trim()) throw new OpError(`there's no bubble ${id}`, 404)
  const a = agents.get(key(n.agent)), t: Target = n.path ? n : a?.path ? a : focus() ?? {}
  if (!t.path || drawing(t.path)) throw new OpError("it wasn't said by a note", 409)
  const cur = await textOf(apiCtx, t.path), lines = cur.split("\n")
  let at = sayLine(cur, t)
  if (at !== null) while (at < lines.length && lines[at]?.trim()) at++
  const text = at === null ? n.text.trim() : `\n${n.text.trim()}`
  const writer: Writer = n.writer ?? { client: "cli", agent: n.agent }
  await requestWriter.run(writer, () => applyEdit(apiCtx, agentOf(n.agent), { path: t.path!, text, ...(at === null ? { append: true } : { line: at }) }, false))
  if (notes.has(id)) dropNote(id)
  for (const x of said) if (x.id === id) Object.assign(x, { placed: true, seen: true })
  broadcast({ t: "said", said })
  addMoment({ kind: "move", into: "note", for: n.agent, item: id, path: t.path, line: at === null ? lineCount(cur) + 1 : at + 2, text: n.text })
  return { path: t.path, line: at === null ? lineCount(cur) + 1 : at + 2 }
}

export function fold(name: string, path: string, line: number, text: string) {
  const a = agents.get(key(name))
  if (!a || !text.trim()) throw new OpError(`${name} isn't here to say it`, 404)
  acted(a.name)
  setAgent(a.name, { path, line, find: undefined, x: undefined, y: undefined })
  const n = putNote({ kind: "say", agent: a.name, text: text.trim(), path, line }, sayMs(text))
  keepSaid(n)
  addMoment({ kind: "move", into: "bubble", for: a.name, item: n.id, path, line, text: text.trim() })
  return n
}

export function keepSaid(n: Note) {
  const mine = said.filter((x) => key(x.agent) === key(n.agent) && (x.kind === "ask") === (n.kind === "ask"))
  setSaid([...said.filter((x) => !mine.slice(0, -(SAID - 1)).includes(x)), { ...n }])
  broadcast({ t: "said", said })
}

const askRows = new Map<number, string>()
export function keepAsked(m: Moment) {
  if (!m.for || m.tour || !m.text?.trim() || !((m.kind === "ask" && !m.item) || (m.kind === "reply" && m.bubble))) return
  const id = askRows.get(m.more ?? m.seq) ?? `ask-${m.seq}`, text = m.text.trim()
  askRows.set(m.seq, id)
  if (askRows.size > 200) askRows.delete(askRows.keys().next().value!)
  const n = said.find((x) => x.id === id)
  if (n) { Object.assign(n, { text, t: m.t }); return void broadcast({ t: "said", said }) }
  keepSaid({ id, kind: "ask", by: "user", agent: m.for, text, t: m.t, seen: true, ...(m.path ? { path: m.path, line: m.line } : {}) })
}

export function pin(id: string) {
  const s = said.find((n) => n.id === id) ?? notes.get(id)
  if (!s || s.kind !== "say" || s.pinned) return null
  const a = agents.get(key(s.agent))
  const t: Target = s.path ? s : a?.path ? a : focus() ?? {}
  if (!t.path) return null
  if (notes.has(id)) dropNote(id)
  let line = t.line ?? 1
  const text = t.find ? vaultText(t.path) : null
  if (text !== null) line = anchorLine(text, t) ?? line
  const anchor = t.find ? "" : lineText(t.path, line)
  const c = put({ kind: "comment", agent: s.agent, text: s.text, path: t.path, line, ...(t.find ? { find: t.find } : {}), ...(anchor ? { anchor } : {}) })
  s.pinned = c.id
  broadcast({ t: "said", said })
  return c
}

plugin.onUnload(() => {
  for (const t of timers.values()) clearTimeout(t)
  for (const ws of windows.keys()) ws.close()
  for (const wake of waiters.values()) wake([])
  clearInterval(watchdog)
  unhearChats()
})
