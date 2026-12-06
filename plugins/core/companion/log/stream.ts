import type { Entry, SessionEntry, SessionState } from "../talkentry.ts"
import { atRest, type Exchange, exchangesOf, localDay } from "../talkfold.ts"

export type Show = "all" | "said" | "sessions"
export type Session = { id: string; title: string; state: SessionState; by: SessionEntry["by"]; where: string; machine?: string; agent?: string; started: number; at: number
  ended?: number; now?: string; result?: string; question?: string; why?: string; link: string | null; needed: boolean }
export type Later = { key: string; s: Session; state: SessionState; t: number; text?: string }
export type Item =
  | { k: "day"; key: string; day: string; t: number }
  | { k: "gap"; key: string; t: number }
  | { k: "turn"; key: string; t: number; x: Exchange; started: Session[]; asking?: string }
  | { k: "cards"; key: string; t: number; list: Session[]; asking?: string }
  | { k: "laters"; key: string; t: number; list: Later[] }
  | { k: "needs"; key: string; t: number; s: Session }
export type Now = Record<string, { state: SessionState; at: number }>
type Options = { show?: Show; query?: string }

const LATER = new Set<SessionState>(["needs you", "ready for review", "done", "failed", "stopped"])
const GAP_MS = 2 * 3_600_000, TINY_MS = 60_000, TURN_MS = 30 * 60_000, GROUP_MS = 10 * 60_000

type Event = { t: number; state: SessionState; text?: string }
type Built = Session & { events: Event[] }

const rests = (s: SessionState) => atRest(s) || s === "ready for review"
function textsOf(was: Built | undefined, e: SessionEntry): Pick<Session, "now" | "result" | "question"> {
  if (rests(e.state)) return { result: e.text }
  if (e.state === "needs you") return { question: e.text }
  return { now: e.text ?? was?.now }
}
type Kept = Pick<Built, "title" | "started" | "at" | "link" | "needed" | "events" | "agent" | "why" | "where" | "machine">
function next(was: Built | undefined, e: SessionEntry): Built {
  const k: Kept = was ?? { title: "", where: "", started: e.started, at: e.t, link: null, needed: false, events: [], machine: e.machine }
  return { id: e.session, state: e.state, by: e.by, where: e.where || k.where, machine: k.machine ?? e.machine, title: e.title || k.title || "A session", agent: e.agent ?? k.agent, why: e.why ?? k.why,
    started: k.started, at: k.at, link: e.link?.to ?? k.link, needed: k.needed || e.state === "needs you", ended: atRest(e.state) ? e.t : undefined,
    ...textsOf(was, e), events: [...k.events, { t: e.t, state: e.state, text: e.text }] }
}

function nowOf(s: Built, now: Now): Built {
  const n = now[s.id]
  if (!n || n.at < (s.events.at(-1)?.t ?? 0) || n.state === s.state) return s
  return { ...s, state: n.state, ended: atRest(n.state) ? n.at : undefined, question: n.state === "needs you" ? s.question : undefined }
}

function sessionsIn(entries: Entry[], now: Now): Built[] {
  const by = new Map<string, Built>()
  for (const e of entries) if (e.kind === "session") by.set(e.session, next(by.get(e.session), e))
  return [...by.values()].map((s) => nowOf(s, now))
}

export const tiny = (s: Session) => s.by === "user" && !s.needed && s.ended !== undefined && s.ended - s.started < TINY_MS

type Placed = { t: number; key: string; kind: "turn"; x: Exchange } | { t: number; key: string; kind: "start"; s: Built } | { t: number; key: string; kind: "later"; l: Later }
const order = (p: Placed) => (p.kind === "turn" ? 0 : p.kind === "start" ? 1 : 2)

function latersOf(s: Built): Placed[] {
  const last = s.events.length - 1
  return s.events.flatMap((e, i): Placed[] => {
    if (i === 0 || !LATER.has(e.state) || (i === last && s.state === "needs you" && e.state === "needs you")) return []
    const key = `l:${s.id}:${i}`
    return [{ t: e.t, key, kind: "later", l: { key, s, state: e.state, t: e.t, text: e.text } }]
  })
}

function placed(xs: Exchange[], sessions: Built[], show: Show): Placed[] {
  const turns: Placed[] = show === "sessions" ? [] : xs.map((x) => ({ t: x.t, key: `x:${x.id ?? x.t}`, kind: "turn", x }))
  const shown = show === "said" ? [] : sessions.filter((s) => show === "sessions" || !tiny(s))
  const starts: Placed[] = shown.flatMap((s) => [{ t: s.at, key: `s:${s.id}`, kind: "start", s }, ...latersOf(s)])
  return [...turns, ...starts].sort((a, b) => a.t - b.t || order(a) - order(b))
}

const ownerOf = (x: Exchange, s: Built) => s.by === "companion" && s.at >= x.t && s.at - x.t < TURN_MS
const sessionsOfItem = (it: Item | undefined): string[] => (it?.k === "turn" ? it.started.map((s) => s.id) : it?.k === "cards" ? it.list.map((s) => s.id) : [])

function addLater(items: Item[], l: Later) {
  const last = items.at(-1)
  if (sessionsOfItem(last).includes(l.s.id)) return
  if (last?.k === "laters") last.list = [...last.list.filter((x) => x.s.id !== l.s.id), l]
  else items.push({ k: "laters", key: l.key, t: l.t, list: [l] })
}

function addStart(items: Item[], s: Built, show: Show) {
  const last = items.at(-1)
  if (show !== "sessions" && last?.k === "turn" && ownerOf(last.x, s)) last.started.push(s)
  else if (last?.k === "cards" && s.at - (last.list.at(-1)?.at ?? 0) < GROUP_MS) last.list.push(s)
  else items.push({ k: "cards", key: `s:${s.id}`, t: s.at, list: [s] })
}

function folded(list: Placed[], show: Show): Item[] {
  const items: Item[] = []
  for (const p of list) {
    if (p.kind === "turn") items.push({ k: "turn", key: p.key, t: p.t, x: p.x, started: [] })
    else if (p.kind === "start") addStart(items, p.s, show)
    else addLater(items, p.l)
  }
  return items
}

const lastAt = (s: Built) => s.events.at(-1)?.t ?? s.at
function withNeeds(items: Item[], sessions: Built[], show: Show): Item[] {
  if (show === "said") return items
  for (const s of sessions.filter((x) => x.state === "needs you").sort((a, b) => lastAt(a) - lastAt(b))) {
    const last = items.at(-1)
    if ((last?.k === "turn" || last?.k === "cards") && sessionsOfItem(last).includes(s.id) && !last.asking) last.asking = s.id
    else items.push({ k: "needs", key: `n:${s.id}`, t: lastAt(s), s })
  }
  return items
}

function withDays(items: Item[]): Item[] {
  const out: Item[] = []
  let day = "", t = 0
  for (const it of items) {
    const d = localDay(it.t)
    if (d !== day) out.push({ k: "day", key: `d:${d}`, day: d, t: it.t })
    else if (it.k !== "needs" && it.t - t >= GAP_MS) out.push({ k: "gap", key: `g:${it.t}`, t: it.t })
    out.push(it)
    day = d
    t = Math.max(t, it.t)
  }
  return out
}

const has = (q: string, ...texts: (string | undefined)[]) => texts.some((s) => !!s && s.toLowerCase().includes(q))
const sessionHas = (q: string, s: Session) => has(q, s.title, s.now, s.result, s.question)
function matches(it: Item, q: string): boolean {
  if (it.k === "turn") return has(q, it.x.text, it.x.where, ...it.x.said) || it.started.some((s) => sessionHas(q, s))
  if (it.k === "cards") return it.list.some((s) => sessionHas(q, s))
  if (it.k === "laters") return it.list.some((l) => has(q, l.s.title, l.text))
  return it.k === "needs" && sessionHas(q, it.s)
}

export function streamOf(entries: Entry[], now: Now = {}, o: Options = {}): Item[] {
  const show = o.show ?? "all", q = (o.query ?? "").trim().toLowerCase()
  const sessions = sessionsIn(entries, now)
  const items = withNeeds(folded(placed(exchangesOf(entries), sessions, show), show), sessions, show)
  return withDays(q ? items.filter((it) => matches(it, q)) : items)
}
