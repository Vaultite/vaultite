import { useEffect, useSyncExternalStore } from "react"
import { op } from "@vaultite"
import { getState, subscribe as onLive } from "../live"
import { talkOf } from "../livewire"
import type { Entry } from "../talkentry.ts"
import type { Now, Show } from "./stream.ts"

type Read = { entries: Entry[]; before: string | null; sessions: Now; name: string; machine?: string; here?: string }
export type Log = { entries: Entry[]; sessions: Now; before: string | null; ready: boolean; error: unknown; loading: boolean }
export type Here = { machine: string; word: string }

const PAGE = 300, PATCH_MS = 1000
const EMPTY: Log = { entries: [], sessions: {}, before: null, ready: false, error: null, loading: false }
let log: Log = EMPTY, here: Here = { machine: "", word: "This computer" }
const subs = new Set<() => void>()
const set = (next: Partial<Log>) => { log = { ...log, ...next }; for (const fn of subs) fn() }
export const hereNow = () => here

function merged(have: Entry[], add: Entry[]): Entry[] {
  const ids = new Set(have.map((e) => e.id)), fresh = add.filter((e) => !ids.has(e.id))
  if (!fresh.length) return have
  const last = have.at(-1)?.t ?? -Infinity
  return fresh.every((e) => e.t >= last) ? [...have, ...fresh.sort((a, b) => a.t - b.t)] : [...have, ...fresh].sort((a, b) => a.t - b.t)
}
function sessionsAfter(was: Now, add: Entry[]): Now {
  const now = { ...was }
  for (const e of add) if (e.kind === "session" && (now[e.session]?.at ?? 0) <= e.t) now[e.session] = { state: e.state, at: e.t }
  return now
}

let waiting: Entry[] = [], patch: ReturnType<typeof setTimeout> | null = null
function flush() {
  patch = null
  if (!log.ready || !waiting.length) return
  const add = waiting
  waiting = []
  set({ entries: merged(log.entries, add), sessions: sessionsAfter(log.sessions, add) })
}
function heardEntries(add: Entry[]) {
  waiting.push(...add)
  patch ??= setTimeout(flush, PATCH_MS)
}

const gapBefore = (r: Read) => !!r.before && !!log.entries.length && (r.entries[0]?.t ?? 0) > (log.entries.at(-1)?.t ?? Infinity)
let asking: Promise<void> | null = null
function latest() {
  asking ??= op<Read>("companion.log", { limit: PAGE, details: true }).then((r) => {
    here = { machine: r.machine ?? "", word: r.here ?? "This computer" }
    const fresh = !log.ready || gapBefore(r), base = fresh ? EMPTY : log, add = waiting
    waiting = []
    set({ entries: merged(merged(base.entries, r.entries), add), sessions: sessionsAfter({ ...base.sessions, ...r.sessions }, add), before: fresh ? r.before : log.before, ready: true, error: null })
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
  if (add.length) heardEntries(add)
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

const KINDS: Record<Show, string> = { all: "", said: "ask,reply,react,answer", sessions: "session" }
type Found = Log & { key: string }
let found: Found = { ...EMPTY, key: "" }
const foundSubs = new Set<() => void>()
const setFound = (next: Partial<Found>) => { found = { ...found, ...next }; for (const fn of foundSubs) fn() }
const keyOf = (show: Show, q: string) => (show === "all" && !q ? "" : `${show}\n${q}`)
function find(show: Show, q: string, before?: string) {
  const key = keyOf(show, q), params = { limit: PAGE, kind: KINDS[show] || undefined, q: q || undefined, before }
  setFound(before ? { loading: true } : { ...EMPTY, key, loading: true })
  op<Read>("companion.log", params).then((r) => {
    if (found.key !== key) return
    setFound({ entries: merged(before ? found.entries : [], r.entries), sessions: { ...r.sessions, ...found.sessions }, before: r.before, ready: true, loading: false, error: null })
  }, (e) => { if (found.key === key) setFound({ loading: false, error: e }) })
}
const SHOWS: Show[] = ["all", "said", "sessions"]
export function olderFound(): boolean {
  if (!found.before || found.loading || !found.key) return !!found.before
  const [show, q] = found.key.split("\n")
  find(SHOWS.find((s) => s === show) ?? "all", q ?? "", found.before)
  return true
}

export function useFound(show: Show, q: string): Log | null {
  const f = useSyncExternalStore((fn) => { foundSubs.add(fn); return () => { foundSubs.delete(fn) } }, () => found)
  const key = keyOf(show, q)
  useEffect(() => { if (key && found.key !== key) find(show, q) }, [key, show, q])
  if (!key) return null
  return f.key === key ? f : { ...EMPTY, loading: true }
}
