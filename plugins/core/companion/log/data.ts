import { useEffect, useSyncExternalStore } from "react"
import { op } from "@vaultite"
import { getState, subscribe as onLive } from "../live"
import { talkOf } from "../livewire"
import type { Entry } from "../talkentry.ts"
import type { Now } from "./stream.ts"

type Read = { entries: Entry[]; before: string | null; sessions: Now; name: string }
export type Log = { entries: Entry[]; sessions: Now; before: string | null; ready: boolean; error: unknown; loading: boolean }

const PAGE = 300
let log: Log = { entries: [], sessions: {}, before: null, ready: false, error: null, loading: false }
const subs = new Set<() => void>()
const set = (next: Partial<Log>) => { log = { ...log, ...next }; for (const fn of subs) fn() }

function merged(have: Entry[], add: Entry[]): Entry[] {
  const ids = new Set(have.map((e) => e.id)), fresh = add.filter((e) => !ids.has(e.id))
  return fresh.length ? [...have, ...fresh].sort((a, b) => a.t - b.t) : have
}
function sessionsAfter(was: Now, add: Entry[]): Now {
  const now = { ...was }
  for (const e of add) if (e.kind === "session" && (now[e.session]?.at ?? 0) <= e.t) now[e.session] = { state: e.state, at: e.t }
  return now
}

let asking: Promise<void> | null = null
function latest() {
  asking ??= op<Read>("companion.log", { limit: PAGE }).then((r) => {
    const first = !log.ready
    set({ entries: merged(log.entries, r.entries), sessions: { ...log.sessions, ...r.sessions }, before: first ? r.before : log.before, ready: true, error: null })
  }, (e) => set({ error: e })).finally(() => { asking = null })
  return asking
}

export function older(): boolean {
  if (!log.before || log.loading) return !!log.before
  set({ loading: true })
  op<Read>("companion.log", { before: log.before, limit: PAGE }).then(
    (r) => set({ entries: merged(log.entries, r.entries), sessions: { ...r.sessions, ...log.sessions }, before: r.before, loading: false }),
    (e) => set({ loading: false, error: e }))
  return true
}

let lastTalk: object | null = null, connected = false
function heard() {
  const s = getState()
  if (s.connected !== connected) { connected = s.connected; if (connected && subs.size) void latest() }
  const m = s.talk
  if (!m || m === lastTalk) return
  lastTalk = m
  const add = talkOf(m)
  if (add.length && log.ready) set({ entries: merged(log.entries, add), sessions: sessionsAfter(log.sessions, add) })
}
onLive(heard)

const subscribe = (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn) } }
const read = () => log

export function useLog(): Log {
  const l = useSyncExternalStore(subscribe, read)
  useEffect(() => { if (!log.ready) void latest() }, [])
  return l
}
export const again = () => void latest()
