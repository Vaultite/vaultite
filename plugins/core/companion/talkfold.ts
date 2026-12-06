import type { Entry, KeptDrawing, PressLine, SaidEntry, SessionEntry, SessionState } from "./talkentry.ts"

export type Exchange = {
  id?: string
  t: number; seq: number; kind: string; text: string
  where: string; vault?: string; voice: boolean; summoned: boolean; channel?: string
  said: string[]; did: string[]; results?: string[]
  word?: number; total?: number
  press?: { id: string; steps: PressLine[]; cost?: number }
  shot?: string
  edit?: { added: number; removed: number }
  drawings?: KeptDrawing[]
}
export type SessionCard = { id: string; title: string; state: SessionState; link: string | null; at: number; ended?: number; where: string; why?: string
  now?: string; result?: string; by: SessionEntry["by"]; agent?: string; lines: number }

export type Answer = { said: string[]; did: string[]; results: string[]; drawings: KeptDrawing[]; word?: number; total?: number; parts: number }
const noAnswer = (): Answer => ({ said: [], did: [], results: [], drawings: [], parts: 0 })
export function answersOf(entries: Entry[]): Map<string, Answer> {
  const by = new Map<string, Answer>()
  for (const e of entries) {
    if (e.kind !== "answer") continue
    const was = by.get(e.re) ?? noAnswer(), a = e.withdrawn ? { ...noAnswer(), parts: was.parts } : was
    a.said.push(...(e.said ?? []))
    for (const d of e.did ?? []) if (!a.did.includes(d)) a.did.push(d)
    a.results.push(...(e.results ?? []))
    if (e.drawings) a.drawings = e.drawings
    if (e.word !== undefined) a.word = e.word
    if (e.total !== undefined) a.total = e.total
    a.parts++
    by.set(e.re, a)
  }
  return by
}

const kindOf = (e: SaidEntry) => (e.kind === "react" ? e.how ?? "edit" : e.kind === "ask" && e.how ? e.how : e.kind)
export function exchangesOf(entries: Entry[]): Exchange[] {
  const answers = answersOf(entries)
  return entries.flatMap((e): Exchange[] => {
    if (e.kind !== "ask" && e.kind !== "reply" && e.kind !== "react") return []
    const a = answers.get(e.id) ?? noAnswer()
    return [{ id: e.id, t: e.t, seq: e.seq ?? -1, kind: kindOf(e), text: e.text, where: e.where ?? "", voice: e.channel === "voice", summoned: !!e.summoned, channel: e.channel,
      said: a.said, did: a.did, results: a.results.length ? a.results : undefined, vault: e.vault, word: a.word, total: a.total, press: e.press, shot: e.shot, edit: e.edit,
      drawings: a.drawings.length ? a.drawings : undefined }]
  }).sort((a, b) => a.t - b.t)
}

const RESTS = new Set<SessionState>(["done", "failed", "stopped"])
export const atRest = (s: SessionState) => RESTS.has(s)
export function sessionsOf(entries: Entry[]): SessionCard[] {
  const by = new Map<string, SessionCard>()
  for (const e of entries) {
    if (e.kind !== "session") continue
    const was = by.get(e.session), rests = atRest(e.state) || e.state === "ready for review"
    by.set(e.session, { id: e.session, title: e.title, state: e.state, link: e.link?.to ?? was?.link ?? null, at: e.started, where: e.where, by: e.by, lines: (was?.lines ?? 0) + 1,
      agent: e.agent, why: e.why, ended: atRest(e.state) ? e.t : undefined, result: rests ? e.text : undefined, now: rests ? undefined : e.text })
  }
  return [...by.values()].sort((a, b) => a.at - b.at)
}
