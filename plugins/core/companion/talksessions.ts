import { addTalk, machineName, talk } from "./talkwriter.ts"
import { sessions } from "./alwayson.ts"
import { cardOf, type Job } from "./jobs.ts"
import { COMPANION, THEM } from "./jobtold.ts"
import { plugin } from "./self.ts"
import { type Entry, SessionSeen, type SessionState } from "./talkentry.ts"
import { atRest } from "./talkfold.ts"

type Known = { state: SessionState; started: number; title: string; at: number; lines?: number }
const KEY = "talk-sessions", KEEP_MS = 7 * 86_400_000
let known: { vault: string; by: Map<string, Known> } | null = null
function knownNow() {
  if (known?.vault !== plugin.vault.path) known = { vault: plugin.vault.path, by: new Map(Object.entries(plugin.kept<Record<string, Known>>(KEY, {}))) }
  return known.by
}
function keep(by: Map<string, Known>, now: number) {
  for (const [id, k] of by) if (atRest(k.state) && now - k.at > KEEP_MS) by.delete(id)
  plugin.keep(KEY, Object.fromEntries(by))
}

export const sessionsNow = (refs: string[]) => Object.fromEntries(refs.flatMap((r) => { const k = knownNow().get(r); return k ? [[r, { state: k.state, at: k.at }]] : [] }))

export function linesUp(was: SessionState | undefined, to: SessionState, loud: boolean) {
  if (was === to) return false
  if (!was) return loud || !atRest(to)
  if (atRest(was) && to === "stopped") return false
  return loud || to !== "working" || was === "needs you"
}

const nextKnown = (was: Known | undefined, s: SessionSeen, at: number): Known => ({ state: s.state, started: was?.started ?? s.started ?? at,
  title: (s.title || was?.title || s.agent || "A session").slice(0, 300), at, lines: (was?.lines ?? 0) + 1 })
const lineOf = (s: SessionSeen, k: Known, t: number): Entry => ({ id: `${talk.origin()}.s.${s.session}.${k.started.toString(36)}.${k.lines}`, t, kind: "session", session: s.session, state: s.state,
  title: k.title, where: (s.where || machineName()).slice(0, 200), by: s.by, started: k.started, agent: s.agent?.slice(0, 60), text: s.text?.slice(0, 2000) || undefined,
  why: s.why?.slice(0, 400) || undefined, link: s.link ? { kind: "session", to: s.link } : undefined })

export function sessionSeen(s: SessionSeen, loud = false, at = Date.now()): Entry | null {
  const by = knownNow(), was = by.get(s.session)
  if (s.parent || !linesUp(was?.state, s.state, loud)) return null
  const k = nextKnown(was, s, at)
  by.set(s.session, k)
  keep(by, at)
  return addTalk([lineOf(s, k, at)])[0] ?? null
}

export const from = { jobs: (): Job[] => [] }
const bare = (id: string) => id.split("@")[0]
const ofJob = (id: string) => from.jobs().some((j) => j.terminal && bare(j.terminal) === id) || (plugin.kept<{ ids: string[] }>("workers-here", { ids: [] }).ids ?? []).includes(id)
plugin.provide("sessions:seen", (said: SessionSeen) => {
  const s = SessionSeen.safeParse(said).data, id = s ? bare(s.session.slice(s.session.indexOf(":") + 1)) : ""
  if (!s || s.by === "companion" || ofJob(id) || sessions().some((x) => x.id === id)) return null
  return sessionSeen(s)?.id ?? null
})

const starter = (by: string | undefined) => (!by || by === COMPANION || by.startsWith(`${COMPANION} (`) ? "companion" as const : by === THEM ? "user" as const : "agent" as const)
export function jobLines(list: Job[]) {
  for (const j of list) {
    const c = cardOf(j), rests = atRest(c.state) || c.state === "ready for review"
    sessionSeen({ session: `job:${j.id}`, state: c.state, title: c.title, where: c.where, by: starter(j.by), started: j.started, why: c.why,
      text: c.waits?.question || (rests ? c.result : ""), link: c.link || undefined }, true, atRest(c.state) ? j.at : undefined)
  }
}
