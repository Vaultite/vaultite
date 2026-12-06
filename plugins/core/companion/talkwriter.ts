import os from "node:os"
import { localDate, logger } from "../../../core/plugins.ts"
import { type Exchange, exchanges } from "./conversation.ts"
import { plugin } from "./self.ts"
import { ownName } from "./settings.ts"
import { acts, drawnLog, log, send, windows } from "./state.ts"
import { AnswerEntry, Entry, type SaidEntry } from "./talkentry.ts"
import { type Answer, answersOf, partText } from "./talkfold.ts"
import { logged } from "./talkhook.ts"
import { talkLog } from "./talklog.ts"

const said = logger("companion")
export const talk = talkLog(() => plugin.localDir())
export const machineName = () => os.hostname().replace(/\.local$/, "")
const news = talk.onAppend((entries) => { for (const ws of windows.keys()) send(ws, { t: "talk", entries }) })
plugin.onUnload(news)

function kept(e: Entry): Entry[] {
  const r = Entry.safeParse({ machine: machineName(), ...e })
  if (r.success) return [r.data]
  said.warn("an entry the talk's log can't keep as it is", { id: e.id, why: r.error.issues[0]?.message })
  return e.kind === "ask" || e.kind === "reply" || e.kind === "react" ? [{ id: e.id.slice(0, 300), t: e.t, kind: "ask", channel: "app", text: e.text.slice(0, 20_000) }] : []
}
export const addTalk = (list: Entry[]): Entry[] => talk.append(list.flatMap(kept))

const REACT = ["edit", "accept", "reject", "dismiss"] as const, HOW = ["point", "shown"] as const
const idOf = (e: Exchange) => `${talk.origin()}.${e.t.toString(36)}.${e.seq}`
function saidOf(e: Exchange, id: string): SaidEntry {
  const react = REACT.find((k) => k === e.kind), how = react ?? HOW.find((k) => k === e.kind)
  return { id, t: e.t, kind: react ? "react" : e.kind === "reply" ? "reply" : "ask", channel: e.channel ?? "app", text: e.text.slice(0, 20_000), seq: e.seq,
    how, where: e.where ? e.where.slice(0, 400) : undefined, summoned: e.summoned || undefined, shot: e.shot, edit: e.edit, link: e.link }
}

const starts = (a: string[], b: string[]) => a.length <= b.length && a.every((x, i) => x === b[i])
const NONE: Answer = { said: [], did: [], results: [], drawings: [], parts: 0, at: 0, last: "" }
const more = <T>(xs: T[]) => (xs.length ? xs : undefined)
const changed = (now: number | undefined, was: number | undefined) => (now !== was ? now : undefined)
export function answerDelta(have: Answer | undefined, e: Exchange): Omit<AnswerEntry, "id" | "t" | "kind" | "re"> | null {
  const h = have ?? NONE, results = e.results ?? [], drawings = e.drawings ?? []
  const cut = !starts(h.said, e.said) || !starts(h.results, results) || h.did.some((d) => !e.did.includes(d))
  const was = cut ? NONE : h
  const out = { withdrawn: cut || undefined, said: more(e.said.slice(was.said.length)), did: more(e.did.filter((x) => !was.did.includes(x))), results: more(results.slice(was.results.length)),
    drawings: JSON.stringify(drawings) !== JSON.stringify(was.drawings) ? drawings : undefined, word: changed(e.word, was.word), total: changed(e.total, was.total) }
  return Object.values(out).some((v) => v !== undefined) ? out : null
}

const MAX_PARTS = 400
const cut = (xs: string[] | undefined, n: number) => xs?.map((x) => x.slice(0, n))
function partOf(said: Exchange, id: string, a: Answer | undefined): Entry[] {
  const e = { ...said, said: cut(said.said, 20_000) ?? [], did: cut(said.did, 2400) ?? [], results: cut(said.results, 20_000) }
  const d = answerDelta(a, e), parts = a?.parts ?? 0
  const part = d && AnswerEntry.safeParse({ ...d, id: `${id}/a${parts}`, t: Math.max(e.t, a?.at ?? 0) + 1, kind: "answer", re: id, channel: e.channel ?? "app" }).data
  return part && partText(part) !== a?.last && parts < MAX_PARTS ? [part] : []
}
const DAY_MS = 86_400_000, noon = (day: string) => new Date(`${day}T12:00:00`).getTime()
const dayAfter = (day: string) => localDate(noon(day) + DAY_MS), dayBefore = (day: string) => localDate(noon(day) - DAY_MS)
export function writeDay(day: string, name = ownName()) {
  const next = dayAfter(day), drawn = [...drawnLog.read(day), ...drawnLog.read(next)]
  const xs = exchanges([...log.read(day), ...log.read(next)], [...acts.read(day), ...acts.read(next)], [], name, { reactions: true, drawn }).filter((e) => localDate(e.t) === day)
  if (!xs.length) return
  const have = talk.between(xs[0].t, xs[xs.length - 1].t + 2 * DAY_MS), ids = new Set(have.map((e) => e.id)), answers = answersOf(have)
  addTalk(xs.flatMap((e) => { const id = idOf(e); return [...(ids.has(id) ? [] : [saidOf(e, id)]), ...partOf(e, id, answers.get(id))] }))
}

const WRITE_MS = 150, ASKS = new Set(["ask", "point", "reply"])
let due: ReturnType<typeof setTimeout> | null = null, caught = ""
const dirty = new Map<string, number>()
const nameOn = (day: string) => (day === localDate(Date.now()) ? ownName() : log.read(day).findLast((m) => m.summoned && m.for)?.for ?? ownName())
function catchUp() {
  if (caught === plugin.vault.path) return
  caught = plugin.vault.path
  const through = plugin.kept<{ day: string }>("talk-through", { day: "" }).day, from = through && dayBefore(through)
  for (const day of log.days()) if (day >= from) writeDay(day, nameOn(day))
  plugin.keep("talk-through", { day: localDate(Date.now()) })
}
const answersYesterday = (day: string, t: number) => !log.read(day).some((m) => m.t <= t && ASKS.has(m.kind))
export function written() {
  if (due) clearTimeout(due)
  due = null
  try {
    catchUp()
    const days = [...dirty]
    dirty.clear()
    for (const [day, t] of days) {
      if (answersYesterday(day, t)) writeDay(dayBefore(day), nameOn(dayBefore(day)))
      writeDay(day, nameOn(day))
    }
  } catch (e) { said.error("the talk's log", e) }
  return talk
}
function soon(t: number) {
  const day = localDate(t)
  dirty.set(day, Math.min(t, dirty.get(day) ?? t))
  due ??= setTimeout(written, WRITE_MS)
  due.unref?.()
}
logged.add(soon)
plugin.onUnload(() => { logged.delete(soon); if (due) clearTimeout(due); due = null; caught = "" })
