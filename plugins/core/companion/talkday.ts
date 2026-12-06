import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { addDays, op } from "@vaultite"
import { getState, subscribe } from "./live"
import { talkOf } from "./livewire"
import type { Entry, TalkPage } from "./talkentry.ts"
import { atRest, type Exchange, exchangesOf, localDay, newsFor, type SessionCard, sessionsOf } from "./talkfold.ts"

export type JobCard = { id: string; title: string; state: string; link: string | null; at: number; result?: string; where?: string; why?: string; now?: string; ended?: number }
export type Day = { day: string; exchanges: Exchange[]; jobs: JobCard[] }
type Read = TalkPage & { sessions: Record<string, { state: SessionCard["state"]; at: number }> }

export function dayFrom(day: string, r: Read): Day {
  const jobs = sessionsOf(r.entries).map((c): JobCard => {
    const now = r.sessions[c.id], state = now?.state ?? c.state
    return { ...c, id: c.id.replace(/^job:/, ""), state, ended: now && atRest(state) ? now.at : c.ended }
  })
  return { day, exchanges: exchangesOf(r.entries), jobs }
}
const fetchDay = (day: string) => op<Read>("companion.conversation", { day, details: true })
export const readDay = async (day: string) => dayFrom(day, await fetchDay(day))

export async function dayWithTalkBefore(day: string): Promise<Day | null> {
  const last = (await op<Read>("companion.conversation", { to: addDays(day, -1), kind: "ask,reply,react", limit: 1 })).entries.at(-1)
  return last ? readDay(localDay(last.t)) : null
}

const heard = new Set<(added: Entry[]) => void>()
let last: object | null = null
subscribe(() => {
  const m = getState().talk
  if (!m || m === last) return
  last = m
  const added = talkOf(m)
  for (const fn of heard) fn(added)
})

export function withNews(r: Read, added: Entry[], day: string): Read {
  const fresh = newsFor(r.entries, added, day)
  if (!fresh.length) return r
  const sessions = { ...r.sessions }
  for (const e of fresh) if (e.kind === "session") sessions[e.session] = { state: e.state, at: e.t }
  return { ...r, entries: [...r.entries, ...fresh].sort((a, b) => a.t - b.t), sessions }
}
const pressedOn = (day: string) => (e: Entry) => e.kind === "ask" && !!e.summoned && localDay(e.t) === day

export function useDay(day: string) {
  const [read, setRead] = useState<Read | null>(null), [error, setError] = useState<unknown>(null), [asked, setAsked] = useState(0)
  const connected = useSyncExternalStore(subscribe, () => getState().connected)
  useEffect(() => {
    let on = true
    fetchDay(day).then((r) => { if (on) { setRead(r); setError(null) } }, (e) => on && setError(e))
    return () => { on = false }
  }, [day, connected, asked])
  useEffect(() => {
    const fn = (added: Entry[]) => { setRead((r) => r && withNews(r, added, day)); if (added.some(pressedOn(day))) setAsked((n) => n + 1) }
    heard.add(fn)
    return () => { heard.delete(fn) }
  }, [day])
  const data = useMemo(() => read && dayFrom(day, read), [day, read])
  return { data, error, again: () => setAsked((n) => n + 1) }
}
