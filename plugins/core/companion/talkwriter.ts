import os from "node:os"
import { localDate, logger } from "../../../core/plugins.ts"
import { type Exchange, exchanges } from "./conversation.ts"
import { plugin } from "./self.ts"
import { ownName } from "./settings.ts"
import { acts, drawnLog, log, send, windows } from "./state.ts"
import { Entry, type AnswerEntry, type SaidEntry } from "./talkentry.ts"
import { type Answer, answersOf } from "./talkfold.ts"
import { logged } from "./talkhook.ts"
import { talkLog } from "./talklog.ts"

const said = logger("companion")
export const talk = talkLog(() => plugin.localDir())
export const machineName = () => os.hostname().replace(/\.local$/, "")
const news = talk.onAppend((entries) => { for (const ws of windows.keys()) send(ws, { t: "talk", entries }) })
plugin.onUnload(news)

export function addTalk(list: Entry[]): Entry[] {
  const ok = list.flatMap((e) => {
    const r = Entry.safeParse({ machine: machineName(), ...e })
    if (!r.success) said.error("an entry the talk's log can't keep", { id: e.id, why: r.error.issues[0]?.message })
    return r.data ?? []
  })
  return talk.append(ok)
}

const REACT = ["edit", "accept", "reject", "dismiss"] as const, HOW = ["point", "shown"] as const
const idOf = (e: Exchange) => `${talk.origin()}.${e.t.toString(36)}.${e.seq}`
function saidOf(e: Exchange, id: string): SaidEntry {
  const react = REACT.find((k) => k === e.kind), how = react ?? HOW.find((k) => k === e.kind)
  return { id, t: e.t, kind: react ? "react" : e.kind === "reply" ? "reply" : "ask", channel: e.channel ?? "app", text: e.text.slice(0, 20_000), seq: e.seq,
    how, where: e.where ? e.where.slice(0, 400) : undefined, summoned: e.summoned || undefined, shot: e.shot, edit: e.edit, link: e.link }
}

const starts = (a: string[], b: string[]) => a.length <= b.length && a.every((x, i) => x === b[i])
const NONE: Answer = { said: [], did: [], results: [], drawings: [], parts: 0 }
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

const RECENT_MS = 10 * 60_000
export function writeDay(day: string, name = ownName()) {
  const xs = exchanges(log.read(day), acts.read(day), [], name, { reactions: true, drawn: drawnLog.read(day) })
  if (!xs.length) return
  const have = talk.between(xs[0].t, Infinity), ids = new Set(have.map((e) => e.id)), answers = answersOf(have), now = Date.now()
  const add: Entry[] = []
  for (const e of xs) {
    const id = idOf(e), a = answers.get(id), d = answerDelta(a, e)
    if (!ids.has(id)) add.push(saidOf(e, id))
    if (d) add.push({ ...d, id: `${id}/a${a?.parts ?? 0}`, t: now - e.t < RECENT_MS ? Math.max(now, e.t + 1) : e.t + 1 + (a?.parts ?? 0), kind: "answer", re: id, channel: e.channel ?? "app" })
  }
  addTalk(add)
}

const WRITE_MS = 150
let due: ReturnType<typeof setTimeout> | null = null, caught = ""
const dirty = new Set<string>()
const nameOn = (day: string) => (day === localDate(Date.now()) ? ownName() : log.read(day).findLast((m) => m.summoned && m.for)?.for ?? ownName())
function catchUp() {
  if (caught === plugin.vault.path) return
  caught = plugin.vault.path
  const through = plugin.kept<{ day: string }>("talk-through", { day: "" }).day
  for (const day of log.days()) if (day >= through) writeDay(day, nameOn(day))
  plugin.keep("talk-through", { day: localDate(Date.now()) })
}
export function written() {
  if (due) clearTimeout(due)
  due = null
  try {
    catchUp()
    const days = new Set([...dirty, localDate(Date.now())])
    dirty.clear()
    for (const day of days) writeDay(day, nameOn(day))
  } catch (e) { said.error("the talk's log", e) }
  return talk
}
function soon(t: number) {
  dirty.add(localDate(t))
  due ??= setTimeout(written, WRITE_MS)
  due.unref?.()
}
logged.add(soon)
plugin.onUnload(() => { logged.delete(soon); if (due) clearTimeout(due); due = null; caught = "" })
