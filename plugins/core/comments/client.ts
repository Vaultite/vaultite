import type { ReactNode } from "react"
import type { EditorView } from "@codemirror/view"
import { openFile, openSocket, share } from "@vaultite"
import { isRec, commentOf, commentsOf, type Rec } from "./wire.ts"
import { nearest } from "./text.ts"
import type { Comment, Reply, Verdict } from "./types.ts"

export type { Comment, Reply } from "./types.ts"
export type Draft = { path: string; line: number; find?: string; text?: string; selection?: string }
type State = { comments: Comment[]; picked: string | null; draft: Draft | null; connected: boolean }
let state: State = { comments: [], picked: null, draft: null, connected: false }
const subs = new Set<() => void>()
export const getState = () => state
export const subscribe = (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn) } }
const set = (next: Partial<State>) => { state = { ...state, ...next }; for (const fn of subs) fn() }

export type Host = {
  tintOf: (agent: string) => string
  faces: (at: { path: string; big?: boolean }) => ReactNode
  type: (view: EditorView, e: { agent: string; path: string; find: string; line?: number; text: string }) => Promise<void>
}
let host: Partial<Host> = {}
export const lend = (h: Partial<Host>) => { host = h; set({}) }
export const faces = (at: { path: string; big?: boolean }) => host.faces?.(at) ?? null
export const tintOf = (agent: string) => host.tintOf?.(agent) ?? "var(--orange)"
export const threadTint = (c: Comment) => (c.tint ? `var(--${c.tint})` : c.by === "user" ? "var(--muted-foreground)" : tintOf(c.agent))
export const authorOf = (c: Comment) => (c.by === "user" ? (share ? "Owner" : "You") : c.by === "guest" && share?.guest === c.agent ? "You" : c.agent)
export const replyAuthor = (c: Comment, r: Reply) => (r.by === "user" ? (share ? "Owner" : "You") : r.by === "guest" ? (share?.guest === r.name ? "You" : r.name ?? "Guest") : r.name ?? c.agent)

export const views = new Map<EditorView, string>()
const onScreen = (v: EditorView) => v.dom.isConnected && (v.hasFocus || v.dom.getClientRects().length > 0)
export function viewOf(path: string): EditorView | null {
  let best: EditorView | null = null
  for (const [v, p] of views) {
    if (p !== path || !onScreen(v)) continue
    if (v.hasFocus) return v
    best ??= v
  }
  return best
}
const bumps = new Set<() => void>()
export const bump = () => { for (const fn of bumps) fn() }
export const onBump = (fn: () => void) => { bumps.add(fn); return () => { bumps.delete(fn) } }

let ws: WebSocket | ReturnType<typeof openSocket> | null = null
let retry: ReturnType<typeof setTimeout> | null = null, tries = 0, users = 0
export function connect() {
  users++
  if (!ws && !retry) open()
  return () => {
    if (--users > 0) return
    if (retry) { clearTimeout(retry); retry = null }
    ws?.close(); ws = null
  }
}
function open() {
  retry = null
  const s = openSocket("comments/live")
  ws = s
  s.onopen = () => { tries = 0; set({ connected: true }); if (focused) say({ t: "focus", ...focused }) }
  s.onclose = () => {
    if (ws !== s) return
    ws = null
    set({ connected: false })
    if (users > 0) retry = setTimeout(open, Math.min(30_000, 1000 * 2 ** tries++))
  }
  s.onmessage = (ev: MessageEvent) => {
    let raw: unknown
    try { raw = JSON.parse(String(ev.data)) } catch { return }
    if (isRec(raw)) heard(raw)
  }
}
function heard(m: Rec) {
  if (m.t === "state") set({ comments: commentsOf(m.comments) })
  else if (m.t === "comment") {
    const c = isRec(m.comment) ? commentOf(m.comment) : null
    if (!c) return
    set({ comments: state.comments.some((x) => x.id === c.id) ? state.comments.map((x) => (x.id === c.id ? c : x)) : [...state.comments, c] })
  } else if (m.t === "drop") set({ comments: state.comments.filter((x) => x.id !== m.id), picked: state.picked === m.id ? null : state.picked })
}
type Said = { t: "focus" | "comment" | "reopen" | "answer" | "review"; [k: string]: string | number | undefined }
const say = (m: Said) => { if (ws?.readyState !== WebSocket.OPEN) return false; ws.send(JSON.stringify(m)); return true }

let focused: { path: string; line: number } | null = null
export function sayFocus(at: { path: string; line: number } | null) {
  if (at?.path === focused?.path && at?.line === focused?.line) return
  focused = at
  say({ t: "focus", ...(at ?? { path: "" }) })
}

export const pick = (id: string | null) => { if (state.picked !== id) set({ picked: id }) }
export const startComment = (d: Draft | null) => set({ draft: d, picked: d ? "draft" : state.picked === "draft" ? null : state.picked })
export function comment(text: string) {
  const d = state.draft
  if (!d || !text.trim()) return true
  if (!say({ t: "comment", ...d, text: text.trim() })) return false
  set({ draft: null, picked: null })
  return true
}
export const reopen = (id: string) => say({ t: "reopen", id })
export function answer(id: string, verdict: Verdict, text?: string) {
  if (verdict === "reply" && ws?.readyState !== WebSocket.OPEN) return false
  if (verdict !== "reply") set({ comments: state.comments.filter((x) => x.id !== id) })
  say({ t: "answer", id, verdict, text })
  return true
}
export function review(id: string, verdict: "accept" | "reject", change?: string) {
  if (verdict === "reject") {
    const c = state.comments.find((x) => x.id === id), rest = (c?.changes ?? []).filter((x) => change && x.id !== change)
    set({ comments: rest.length ? state.comments.map((x) => (x.id === id ? { ...x, changes: rest } : x)) : state.comments.filter((x) => x.id !== id) })
  }
  say({ t: "review", id, verdict, ...(change ? { change } : {}) })
}

export async function accept(c: Comment) {
  const v = c.path ? viewOf(c.path) : null
  if (v && c.find !== undefined) {
    const e = { agent: c.agent, path: c.path!, find: c.find, line: c.line, text: c.replace ?? "" }
    if (host.type) await host.type(v, e)
    else {
      const doc = v.state.doc, i = nearest(doc.toString(), c.find, c.line)
      if (i >= 0) v.dispatch({ changes: { from: i, to: i + c.find.length, insert: e.text }, userEvent: "input.suggestion" })
    }
  }
  answer(c.id, "accept")
}

export function posIn(v: EditorView, t: { line?: number; find?: string }) {
  const doc = v.state.doc
  if (t.find) { const i = nearest(doc.toString(), t.find, t.line); if (i >= 0) return i }
  return t.line ? doc.line(Math.max(1, Math.min(t.line, doc.lines))).from : null
}

export function goTo(c: Pick<Comment, "path" | "line" | "find">) {
  if (!c.path) return
  const path = c.path, go = () => {
    const v = viewOf(path), pos = v && posIn(v, { find: c.find, line: c.line || 1 })
    if (!v || pos === null) return false
    void import("@codemirror/view").then(({ EditorView }) => v.dispatch({ effects: EditorView.scrollIntoView(pos, { y: "center" }) }))
    return true
  }
  if (go()) return
  openFile(path)
  let n = 0
  const t = setInterval(() => { if (go() || ++n > 40) clearInterval(t) }, 100)
}
