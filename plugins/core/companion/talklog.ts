import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { z } from "zod"
import { Entry } from "./talkentry.ts"

export type Filter = { channels?: string[]; kinds?: string[]; from?: number; to?: number; text?: string }
export type Elsewhere = { dir: string; vault: string }
type Day = { size: number; entries: Entry[]; ids: Map<string, Entry> }
type Arrival = { t: number; id: string; from: string; at: number }
type Index = { size: number; clean: boolean; old: boolean; arrivals: Arrival[]; ids: Set<string>; marks: Map<string, Set<string>> }

const DAY = /^(\d{4}-\d\d-\d\d)\.jsonl$/
const Cursor = z.tuple([z.number(), z.string()])
const StoreFile = z.object({ id: z.string().min(4), journal: z.string().catch("") })
const Line = z.tuple([z.number(), z.string(), z.string(), z.string(), z.string()])
const OldLine = z.tuple([z.number(), z.string(), z.string()])
const CACHED = 40
export const utcDay = (t: number) => new Date(t).toISOString().slice(0, 10)
const older = (a: Entry, b: Entry) => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
const folder = (dir: string) => path.join(dir, "talk"), fileOf = (dir: string, day: string) => path.join(folder(dir), `${day}.jsonl`)
const journalOf = (dir: string) => path.join(folder(dir), "_arrivals.log"), storeOf = (dir: string) => path.join(folder(dir), "_store.json")

export function cursorOf(e: Pick<Entry, "t" | "id">) { return Buffer.from(JSON.stringify([e.t, e.id])).toString("base64url") }
function cursorIn(s: string | undefined) {
  if (!s) return null
  try { const c = Cursor.safeParse(JSON.parse(Buffer.from(s, "base64url").toString("utf8"))).data; return c ? { t: c[0], id: c[1] } : null } catch { return null }
}

function wordsOf(e: Entry): string[] {
  if (e.kind === "answer") return [...(e.said ?? []), ...(e.did ?? []), ...(e.results ?? [])]
  if (e.kind === "session") return [e.title, e.text ?? ""]
  if (e.kind === "summary") return [e.text]
  return [e.text, e.where ?? ""]
}
const says = (e: Entry, text: string) => wordsOf(e).some((w) => w.toLowerCase().includes(text))
function passes(e: Entry, f: Filter) {
  if (f.text && !says(e, f.text)) return false
  if (f.from !== undefined && e.t < f.from) return false
  if (f.to !== undefined && e.t > f.to) return false
  if (f.kinds?.length && !f.kinds.includes(e.kind)) return false
  if (!f.channels?.length) return true
  return "channel" in e && !!e.channel && f.channels.includes(e.channel)
}
const marked = (has: Set<string> | undefined, f: Filter) => !has ||
  ((!f.kinds?.length || f.kinds.some((k) => has.has(`k:${k}`))) && (!f.channels?.length || f.channels.some((c) => has.has(`c:${c}`))))

const days = new Map<string, Day>()
function parsed(text: string): Entry[] {
  return text.split("\n").flatMap((l) => {
    if (!l) return []
    try { return Entry.safeParse(JSON.parse(l)).data ?? [] } catch { return [] }
  })
}
function read(file: string): Day {
  const size = fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0, was = days.get(file)
  const entries = was?.size === size ? was.entries : size ? parsed(fs.readFileSync(file, "utf8")).sort(older) : []
  const day = was?.size === size ? was : { size, entries, ids: new Map(entries.map((e) => [e.id, e])) }
  days.delete(file)
  days.set(file, day)
  if (days.size > CACHED) days.delete(days.keys().next().value ?? "")
  return day
}
function listed(dir: string): string[] {
  try { return fs.readdirSync(folder(dir)).flatMap((f) => DAY.exec(f)?.[1] ?? []).sort() } catch { return [] }
}

const endsWithNewline = (file: string) => {
  const size = fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0
  if (!size) return true
  const fd = fs.openSync(file, "r"), last = Buffer.alloc(1)
  try { fs.readSync(fd, last, 0, 1, size - 1) } finally { fs.closeSync(fd) }
  return last[0] === 10
}
const whole = new Set<string>()
function addLine(file: string, line: string) {
  const lead = whole.has(file) || endsWithNewline(file) ? "" : "\n", text = `${lead}${line}\n`
  fs.appendFileSync(file, text)
  whole.add(file)
  return { lead: lead.length, bytes: Buffer.byteLength(text) }
}

const channelOf = (e: Entry) => ("channel" in e && e.channel) || ""
function note(ix: Index, a: Arrival, kind: string, channel: string) {
  ix.arrivals.push(a)
  ix.ids.add(a.id)
  const day = utcDay(a.t), has = ix.marks.get(day) ?? new Set<string>()
  has.add(`k:${kind}`)
  if (channel) has.add(`c:${channel}`)
  ix.marks.set(day, has)
}
const lineIn = (l: string) => { try { return JSON.parse(l) } catch { return null } }
function indexIn(file: string): Index | null {
  let text = ""
  try { text = fs.readFileSync(file, "utf8") } catch { return null }
  const ix: Index = { size: Buffer.byteLength(text), clean: !text || text.endsWith("\n"), old: false, arrivals: [], ids: new Set(), marks: new Map() }
  let at = 0
  for (const l of text.split("\n")) {
    const raw = lineIn(l), a = Line.safeParse(raw).data
    if (a) note(ix, { t: a[0], id: a[1], from: a[2], at }, a[3], a[4])
    else if (OldLine.safeParse(raw).success) ix.old = true
    at += Buffer.byteLength(l) + 1
  }
  return ix
}

type Store = { id: string; journal: string }
const stores = new Map<string, Store>(), indexes = new Map<string, Index>()
function storeIn(dir: string): Store {
  let s = stores.get(dir)
  try { s ??= StoreFile.parse(JSON.parse(fs.readFileSync(storeOf(dir), "utf8"))) } catch {}
  if (!s?.journal) s = keepStore(dir, { id: s?.id || crypto.randomBytes(5).toString("hex"), journal: crypto.randomBytes(4).toString("hex") })
  stores.set(dir, s)
  return s
}
function keepStore(dir: string, s: Store) {
  fs.mkdirSync(folder(dir), { recursive: true })
  fs.writeFileSync(storeOf(dir), JSON.stringify(s) + "\n")
  stores.set(dir, s)
  return s
}
const lineOf = (e: Entry, from: string) => JSON.stringify([e.t, e.id, from, e.kind, channelOf(e)])
function rebuilt(dir: string): Index {
  const all = listed(dir).flatMap((day) => read(fileOf(dir, day)).entries).sort(older)
  fs.mkdirSync(folder(dir), { recursive: true })
  fs.writeFileSync(journalOf(dir), all.map((e) => `${lineOf(e, "")}\n`).join(""))
  keepStore(dir, { id: storeIn(dir).id, journal: crypto.randomBytes(4).toString("hex") })
  return indexIn(journalOf(dir))!
}
function journal(ix: Index, dir: string, e: Entry, from: string) {
  const w = addLine(journalOf(dir), lineOf(e, from))
  note(ix, { t: e.t, id: e.id, from, at: ix.size + w.lead }, e.kind, channelOf(e))
  ix.size += w.bytes
}
const SLACK_MS = 5000
function unshared(ix: Index, dir: string) {
  const since = (fs.statSync(journalOf(dir), { throwIfNoEntry: false })?.mtimeMs ?? 0) - SLACK_MS
  for (const day of listed(dir)) {
    if ((fs.statSync(fileOf(dir, day), { throwIfNoEntry: false })?.mtimeMs ?? 0) < since) continue
    for (const e of read(fileOf(dir, day)).entries) if (!ix.ids.has(e.id)) journal(ix, dir, e, "")
  }
}
function own(dir: string): Index {
  const was = indexes.get(dir), size = fs.statSync(journalOf(dir), { throwIfNoEntry: false })?.size
  if (was && was.size === size) return was
  const loaded = indexIn(journalOf(dir)), ix = !loaded || loaded.old ? rebuilt(dir) : loaded
  unshared(ix, dir)
  indexes.set(dir, ix)
  return ix
}
const beside = new Map<string, Index>()
function peek(dir: string): Index | null {
  const size = fs.statSync(journalOf(dir), { throwIfNoEntry: false })?.size, was = beside.get(dir)
  if (size === undefined) return null
  if (was?.size === size) return was
  const ix = indexIn(journalOf(dir))
  if (ix && !ix.old) beside.set(dir, ix)
  return ix && !ix.old ? ix : null
}

function keepEntry(dir: string, e: Entry) {
  const file = fileOf(dir, utcDay(e.t)), day = days.get(file), { vault: _, ...kept } = e
  if ("press" in kept) delete kept.press
  const w = addLine(file, JSON.stringify(kept))
  if (!day) return
  if (w.lead) return void days.delete(file)
  day.entries.splice(day.entries.findLastIndex((x) => older(x, kept) <= 0) + 1, 0, kept)
  day.ids.set(kept.id, kept)
  day.size += w.bytes
}
function appendIn(dir: string, list: Entry[], from: string): Entry[] {
  if (!list.length) return []
  const ix = own(dir), added: Entry[] = []
  for (const e of list) {
    if (ix.ids.has(e.id)) continue
    read(fileOf(dir, utcDay(e.t)))
    keepEntry(dir, e)
    journal(ix, dir, e, from)
    added.push(e)
  }
  return added
}

function firstAt(all: Arrival[], after: number) {
  let lo = 0, hi = all.length
  while (lo < hi) { const mid = (lo + hi) >> 1; if (all[mid].at < after) lo = mid + 1; else hi = mid }
  return lo
}
function sinceIn(dir: string, after: number, limit: number, notFrom: string) {
  const ix = own(dir), all = ix.arrivals, entries: Entry[] = []
  let i = firstAt(all, after)
  for (; i < all.length && entries.length < limit; i++) {
    const a = all[i], e = a.from && a.from === notFrom ? undefined : read(fileOf(dir, utcDay(a.t))).ids.get(a.id)
    if (e) entries.push(e)
  }
  return { seq: i < all.length ? all[i].at : ix.size, entries, more: i < all.length }
}

type Asked = { before?: string; limit: number; filter?: Filter; elsewhere?: Elsewhere[] }
type Place = Elsewhere & { marks: Map<string, Set<string>> | null }
function daysOf(places: Place[], f: Filter, endT: number) {
  const last = Number.isFinite(endT) ? utcDay(endT) : "9999-12-31", first = f.from !== undefined ? utcDay(Math.max(0, f.from)) : ""
  const all = places.flatMap((p) => (p.marks ? [...p.marks].flatMap(([day, has]) => (marked(has, f) ? [day] : [])) : listed(p.dir)))
  return [...new Set(all)].filter((d) => d <= last && d >= first).sort().reverse()
}
function pageIn(dir: string, o: Asked) {
  const f = o.filter ?? {}, cut = cursorIn(o.before)
  const places: Place[] = [{ dir, vault: "", marks: own(dir).marks }, ...(o.elsewhere ?? []).map((p) => ({ ...p, marks: peek(p.dir)?.marks ?? null }))]
  const out: Entry[] = []
  let more = false
  for (const day of daysOf(places, f, Math.min(cut?.t ?? Infinity, f.to ?? Infinity))) {
    const here = places.flatMap((p) => (marked(p.marks?.get(day), f) ? read(fileOf(p.dir, day)).entries.map((e) => (p.vault ? { ...e, vault: p.vault } : e)) : []))
      .filter((e) => passes(e, f) && (!cut || older(e, { ...e, ...cut }) < 0)).sort(older).reverse()
    const room = o.limit - out.length
    out.push(...here.slice(0, room))
    if (here.length > room) { more = true; break }
  }
  out.reverse()
  return { entries: out, before: more && out.length ? cursorOf(out[0]) : null }
}

export function talkLog(dir: () => string) {
  const heard = new Set<(added: Entry[], from: string) => void>()
  function append(list: Entry[], from = "") {
    const added = appendIn(dir(), list, from)
    if (added.length) for (const fn of heard) fn(added, from)
    return added
  }
  const page = (o: Asked) => pageIn(dir(), o)
  return { origin: () => storeIn(dir()).id, space: () => { own(dir()); return `${storeIn(dir()).id}.${storeIn(dir()).journal}` }, append, page,
    has: (id: string) => own(dir()).ids.has(id), size: () => own(dir()).size,
    between: (from: number, to: number, f: Filter = {}, elsewhere?: Elsewhere[]) => page({ limit: Infinity, filter: { ...f, from, to }, elsewhere }).entries,
    since: (after: number, limit: number, notFrom = "") => sinceIn(dir(), after, limit, notFrom),
    days: () => listed(dir()), onAppend: (fn: (added: Entry[], from: string) => void) => { heard.add(fn); return () => { heard.delete(fn) } } }
}
export type TalkLog = ReturnType<typeof talkLog>
