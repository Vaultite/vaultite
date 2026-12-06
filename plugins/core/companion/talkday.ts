import { useEffect, useState, useSyncExternalStore } from "react"
import { addDays, op } from "@vaultite"
import { getState, subscribe } from "./live"
import type { TalkPage } from "./talkentry.ts"
import { atRest, type Exchange, exchangesOf, type SessionCard, sessionsOf } from "./talkfold.ts"

export type JobCard = { id: string; title: string; state: string; link: string | null; at: number; result?: string; where?: string; why?: string; now?: string; ended?: number }
export type Day = { day: string; exchanges: Exchange[]; jobs: JobCard[] }
type Read = TalkPage & { sessions: Record<string, { state: SessionCard["state"]; at: number }> }

const two = (n: number) => String(n).padStart(2, "0")
const dayAt = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` }
export function dayOf(day: string, r: Read): Day {
  const jobs = sessionsOf(r.entries).map((c): JobCard => {
    const now = r.sessions[c.id], state = now?.state ?? c.state
    return { ...c, id: c.id.replace(/^job:/, ""), state, ended: now && atRest(state) ? now.at : c.ended }
  })
  return { day, exchanges: exchangesOf(r.entries), jobs }
}
export const readDay = async (day: string) => dayOf(day, await op<Read>("companion.conversation", { day, details: true }))

export async function dayWithTalkBefore(day: string): Promise<Day | null> {
  const last = (await op<Read>("companion.conversation", { to: addDays(day, -1), kind: "ask,reply,react", limit: 1 })).entries.at(-1)
  return last ? readDay(dayAt(last.t)) : null
}

export function useDay(day: string) {
  const [data, setData] = useState<Day | null>(null), [error, setError] = useState<unknown>(null), [asked, setAsked] = useState(0)
  const news = useSyncExternalStore(subscribe, () => `${getState().talk}:${getState().connected}`)
  useEffect(() => {
    let on = true
    readDay(day).then((d) => { if (on) { setData(d); setError(null) } }, (e) => on && setError(e))
    return () => { on = false }
  }, [day, news, asked])
  return { data, error, again: () => setAsked((n) => n + 1) }
}
