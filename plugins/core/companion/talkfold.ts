import type { AnswerEntry, Entry, KeptDrawing, Link, PressLine, SaidEntry, SessionEntry, SessionState } from "./talkentry.ts"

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
  link?: Link
}
export type SessionCard = { id: string; title: string; state: SessionState; link: string | null; at: number; ended?: number; where: string; why?: string
  now?: string; result?: string; by: SessionEntry["by"]; agent?: string; lines: number }

export type Answer = { said: string[]; did: string[]; results: string[]; drawings: KeptDrawing[]; word?: number; total?: number; parts: number; at: number; last: string }
const noAnswer = (): Answer => ({ said: [], did: [], results: [], drawings: [], parts: 0, at: 0, last: "" })
export const partText = (e: Pick<AnswerEntry, "withdrawn" | "said" | "did" | "results" | "drawings" | "word" | "total">) =>
  JSON.stringify([e.withdrawn ?? false, e.said ?? [], e.did ?? [], e.results ?? [], e.drawings ?? null, e.word ?? null, e.total ?? null])
const partOf = (e: AnswerEntry) => Number(/\/a(\d+)$/.exec(e.id)?.[1] ?? Number.NaN)
function inPartOrder(a: AnswerEntry, b: AnswerEntry) {
  const byPart = partOf(a) - partOf(b)
  return Number.isNaN(byPart) || byPart === 0 ? a.t - b.t : byPart
}
function addPart(was: Answer, e: AnswerEntry): Answer {
  const a = e.withdrawn ? noAnswer() : was
  a.said.push(...(e.said ?? []))
  for (const d of e.did ?? []) if (!a.did.includes(d)) a.did.push(d)
  a.results.push(...(e.results ?? []))
  a.drawings = e.drawings ?? a.drawings
  a.word = e.word ?? a.word
  a.total = e.total ?? a.total
  return { ...a, parts: was.parts + 1, at: Math.max(was.at, e.t), last: partText(e) }
}
export function answersOf(entries: Entry[]): Map<string, Answer> {
  const parts = new Map<string, AnswerEntry[]>(), answers = new Set(entries.flatMap((e) => (e.kind === "answer" ? [e.id] : [])))
  for (const e of entries) if (e.kind === "answer" && e.re && !answers.has(e.re)) parts.set(e.re, [...(parts.get(e.re) ?? []), e])
  return new Map([...parts].map(([re, list]) => [re, list.sort(inPartOrder).reduce(addPart, noAnswer())]))
}

export const SPOKE = "spoke"
const spoke = (e: AnswerEntry): Exchange => ({ id: e.id, t: e.t, seq: -1, kind: SPOKE, text: "", where: "", voice: false, summoned: false, channel: e.channel, said: e.said ?? [], did: e.did ?? [], vault: e.vault, link: e.link })
const kindOf = (e: SaidEntry) => (e.kind === "react" ? e.how ?? "edit" : e.kind === "ask" && e.how ? e.how : e.kind)
export function exchangesOf(entries: Entry[]): Exchange[] {
  const answers = answersOf(entries)
  return entries.flatMap((e): Exchange[] => {
    if (e.kind === "answer") return e.re ? [] : [spoke(e)]
    if (e.kind !== "ask" && e.kind !== "reply" && e.kind !== "react") return []
    const a = answers.get(e.id) ?? noAnswer()
    return [{ id: e.id, t: e.t, seq: e.seq ?? -1, kind: kindOf(e), text: e.text, where: e.where ?? "", voice: e.channel === "voice", summoned: !!e.summoned, channel: e.channel,
      said: a.said, did: a.did, results: a.results.length ? a.results : undefined, vault: e.vault, word: a.word, total: a.total, press: e.press, shot: e.shot, edit: e.edit,
      drawings: a.drawings.length ? a.drawings : undefined, link: e.link }]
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

const two = (n: number) => String(n).padStart(2, "0")
export const localDay = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` }
const follows = (e: Entry, have: Entry[]) => (e.kind === "answer" ? have.some((x) => x.id === e.re) : e.kind === "session" && have.some((x) => x.kind === "session" && x.session === e.session))
export function newsFor(have: Entry[], added: Entry[], day: string): Entry[] {
  const ids = new Set(have.map((e) => e.id))
  return added.filter((e) => !ids.has(e.id) && (localDay(e.t) === day || follows(e, have)))
}
