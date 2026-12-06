import fs from "node:fs"
import type { IncomingMessage } from "node:http"
import type { RawData } from "ws"
import { z } from "zod"
import { liveMarkdown, logger, type ServedSocket, type Who } from "../../../core/plugins.ts"
import { parseJson } from "../../../core/agents.ts"
import { plugin } from "./self.ts"
import { comments, drop, lineText, MAX_COMMENTS, MAX_REPLIES, MAX_TEXT, of, onNews, type News, put, reopen, resolve, changed } from "./store.ts"
import { emit } from "./events.ts"
import { review } from "./proposals.ts"
import { type Comment, type Verdict, VERDICTS } from "./types.ts"

const log = logger("comments")
const messageOf = (e: Error | string) => (e instanceof Error ? e.message : e)
const Message = z.object({ t: z.string(), id: z.string().optional(), verdict: z.enum(VERDICTS).optional(), text: z.string().optional(), change: z.string().optional(),
  path: z.string().optional(), line: z.number().optional(), find: z.string().optional(), selection: z.string().optional() })
type Message = z.infer<typeof Message>
const messageFrom = (data: RawData) => parseJson(String(data), Message)
type Out = News | { t: "state"; comments: Comment[] }
const send = (ws: ServedSocket, m: Out) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)) }

export type Guest = { id: string; name: string; who: Who; role: "read" | "comment" | "edit"; see: (rel: string) => string | null; at: (p: string) => string; said: () => boolean
  holds: () => boolean; since: number }
const windows = new Map<ServedSocket, { focus: { path: string; line: number } | null; at: number }>()
const guests = new Map<ServedSocket, Guest>()

export const focus = () => [...windows.values()].sort((a, b) => b.at - a.at).find((w) => w.focus)?.focus ?? null

const PEOPLE = ["blue", "green", "purple", "teal", "pink", "indigo"]
const tintFor = (name: string) => PEOPLE[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PEOPLE.length]

function personComment(who: { by: "user" | "guest"; agent: string; share?: string }, rel: string, m: Message) {
  const text = (m.text ?? "").trim().slice(0, MAX_TEXT)
  if (!text || !/\.md$/i.test(rel) || !fs.existsSync(plugin.vault.abs(rel))) return null
  if (who.share && (of(rel).filter((n) => n.share === who.share).length >= MAX_COMMENTS || [...comments.values()].filter((n) => n.share === who.share).length >= MAX_COMMENTS * 10)) return null
  const line = Math.max(1, Math.floor(m.line ?? 1) || 1), find = (m.find ?? "").slice(0, 200)
  const c: Omit<Comment, "id" | "t"> = { kind: "comment", ...who, text, path: rel, line }
  if (who.by === "guest") c.tint = tintFor(who.agent)
  if (find) c.find = find; else c.anchor = lineText(rel, line) || undefined
  return put(c)
}

export function answer(id: string, verdict: Verdict, text?: string, from?: IncomingMessage) {
  const c = comments.get(id)
  if (!c) return
  if (c.kind === "proposal") return verdict === "reply" ? undefined : void review(id, verdict === "accept" ? "accept" : "reject", undefined, from).catch((e) => log.error(messageOf(e)))
  if (verdict === "reply" && text) {
    c.replies = [...(c.replies ?? []), { by: "user", text: text.slice(0, MAX_TEXT), t: Date.now() }]
    changed(c)
  } else if (verdict === "dismiss") resolve(c)
  else drop(id)
  emit.answered({ comment: c, verdict, text, from })
}

function forGuest(c: Comment, g: Guest): Comment | null {
  const p = g.role !== "read" && c.path && c.kind === "comment" && c.by && (c.by === "guest" || c.t >= g.since) ? g.see(c.path) : null
  if (p === null || p === undefined) return null
  const { anchor: _a, share: _s, ...rest } = c
  return { ...rest, path: p, replies: (c.replies ?? []).filter((r) => r.by !== "agent") }
}
function toGuest(ws: ServedSocket, g: Guest, m: News) {
  if (m.t === "comment") {
    const c = forGuest(m.comment, g)
    send(ws, c ? { t: "comment", comment: c } : { t: "drop", id: m.comment.id })
  } else send(ws, m)
}
onNews((m) => {
  const text = JSON.stringify(m)
  for (const ws of windows.keys()) if (ws.readyState === ws.OPEN) ws.send(text)
  for (const [ws, g] of guests) if (ws.readyState === ws.OPEN) toGuest(ws, g, m)
})

plugin.socket("comments/live", (ws, req) => {
  windows.set(ws, { focus: null, at: 0 })
  send(ws, { t: "state", comments: [...comments.values()] })
  ws.on("message", (data: RawData) => {
    const m = messageFrom(data), w = windows.get(ws)
    if (!m || !w) return
    if (m.t === "focus") {
      w.focus = m.path ? { path: m.path, line: Math.max(1, Math.floor(m.line ?? 1) || 1) } : null
      w.at = Date.now()
    } else if (m.t === "reopen" && m.id) reopen(m.id)
    else if (m.t === "answer" && m.id && m.verdict) answer(m.id, m.verdict, m.text || undefined, req)
    else if (m.t === "review" && m.id && (m.verdict === "accept" || m.verdict === "reject")) {
      void review(m.id, m.verdict, m.change || undefined, req).catch((e) => log.error(messageOf(e)))
    } else if (m.t === "comment") {
      const c = personComment({ by: "user", agent: "" }, m.path ?? "", m)
      if (c) emit.added({ comment: c, selection: (m.selection ?? "").slice(0, 20_000), from: req })
    }
  })
  ws.on("close", () => windows.delete(ws))
})

const told = new Map<string, number>()
function tell(who: string, text: string, rel: string) {
  const k = `${who}\0${rel}`
  if (Date.now() - (told.get(k) ?? 0) < 10 * 60_000) return
  told.set(k, Date.now())
  try { void plugin.runOp("ui.notify", { text, actionOpen: rel }).catch(() => {}) } catch {}
}
const title = (rel: string) => rel.split("/").pop()!.replace(/\.md$/i, "")

/** A guest's comments socket, as the share's gateway checked them: their comments, and what they say in them. */
plugin.provide("comments:guest", (ws: ServedSocket, g: Guest) => {
  guests.set(ws, g)
  send(ws, { t: "state", comments: [...comments.values()].flatMap((c) => forGuest(c, g) ?? []) })
  ws.on("message", (data: RawData) => {
    const m = messageFrom(data)
    if (!m || g.role === "read" || (m.t !== "comment" && m.t !== "answer")) return
    if (!g.holds()) return void ws.terminate()
    const text = (m.text ?? "").trim().slice(0, MAX_TEXT)
    if (g.said() || liveMarkdown(text)) return
    if (m.t === "comment") {
      let rel: string | null = null
      try { rel = m.path ? g.at(m.path) : null } catch {}
      if (!rel) return
      const c = personComment({ by: "guest", agent: g.name, share: g.id }, rel, { ...m, text })
      if (c) tell(g.id, `${g.name} commented on ${title(rel)}`, rel)
      return
    }
    const c = m.id ? comments.get(m.id) : undefined
    if (!c || !forGuest(c, g)) return
    if (m.verdict === "reply" && text && (c.replies?.length ?? 0) < MAX_REPLIES) {
      c.replies = [...(c.replies ?? []), { by: "guest", name: g.name, text, t: Date.now() }]
      changed(c)
      tell(g.id, `${g.name} replied in ${title(c.path!)}`, c.path!)
    } else if (m.verdict === "dismiss" && c.share === g.id) resolve(c)
  })
  ws.on("close", () => guests.delete(ws))
})

plugin.onUnload(() => { for (const ws of [...windows.keys(), ...guests.keys()]) ws.close() })
