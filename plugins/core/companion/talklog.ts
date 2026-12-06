import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { z } from "zod"
import { Entry } from "./talkentry.ts"

export type Filter = { channels?: string[]; kinds?: string[]; from?: number; to?: number }
export type Elsewhere = { dir: string; vault: string }
type Day = { size: number; entries: Entry[]; ids: Set<string> }

const DAY = /^(\d{4}-\d\d-\d\d)\.jsonl$/
const Cursor = z.tuple([z.number(), z.string()])
const StoreFile = z.object({ id: z.string().min(4) })
const CACHED = 12
export const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10)
const older = (a: Entry, b: Entry) => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

export function cursorOf(e: Pick<Entry, "t" | "id">) { return Buffer.from(JSON.stringify([e.t, e.id])).toString("base64url") }
function cursorIn(s: string | undefined) {
  if (!s) return null
  try { const c = Cursor.safeParse(JSON.parse(Buffer.from(s, "base64url").toString("utf8"))).data; return c ? { t: c[0], id: c[1] } : null } catch { return null }
}

function passes(e: Entry, f: Filter) {
  if (f.from !== undefined && e.t < f.from) return false
  if (f.to !== undefined && e.t > f.to) return false
  if (f.kinds?.length && !f.kinds.includes(e.kind)) return false
  if (!f.channels?.length) return true
  return "channel" in e && !!e.channel && f.channels.includes(e.channel)
}

const days = new Map<string, Day>()
function read(file: string): Day {
  const size = fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0, was = days.get(file)
  if (was?.size === size) return was
  const entries = !size ? [] : fs.readFileSync(file, "utf8").split("\n").flatMap((l) => {
    if (!l) return []
    try { return Entry.safeParse(JSON.parse(l)).data ?? [] } catch { return [] }
  })
  const day = { size, entries: entries.sort(older), ids: new Set(entries.map((e) => e.id)) }
  if (days.size >= CACHED) days.delete(days.keys().next().value ?? "")
  days.set(file, day)
  return day
}
const folder = (dir: string) => path.join(dir, "talk"), fileOf = (dir: string, day: string) => path.join(folder(dir), `${day}.jsonl`)
function listed(dir: string): string[] {
  try { return fs.readdirSync(folder(dir)).flatMap((f) => DAY.exec(f)?.[1] ?? []).sort() } catch { return [] }
}

const stores = new Map<string, string>()
function originOf(dir: string) {
  const file = path.join(folder(dir), "_store.json")
  let id = stores.get(dir) ?? ""
  try { id ||= StoreFile.parse(JSON.parse(fs.readFileSync(file, "utf8"))).id } catch {}
  if (!id) {
    id = crypto.randomBytes(5).toString("hex")
    fs.mkdirSync(folder(dir), { recursive: true })
    fs.writeFileSync(file, JSON.stringify({ id }) + "\n")
  }
  stores.set(dir, id)
  return id
}

function appendIn(dir: string, list: Entry[]): Entry[] {
  const added: Entry[] = []
  for (const e of list) {
    const file = fileOf(dir, dayOf(e.t))
    if (read(file).ids.has(e.id)) continue
    const { vault: _, ...kept } = e
    fs.mkdirSync(folder(dir), { recursive: true })
    fs.appendFileSync(file, JSON.stringify(kept) + "\n")
    added.push(e)
  }
  return added
}

type Asked = { before?: string; limit: number; filter?: Filter; elsewhere?: Elsewhere[] }
function pageIn(dir: string, o: Asked) {
  const f = o.filter ?? {}, cut = cursorIn(o.before), places: Elsewhere[] = [{ dir, vault: "" }, ...(o.elsewhere ?? [])]
  const end = Math.min(cut?.t ?? Infinity, f.to ?? Infinity), last = Number.isFinite(end) ? dayOf(end) : "9999-12-31", first = f.from !== undefined ? dayOf(f.from) : ""
  const all = [...new Set(places.flatMap((p) => listed(p.dir)))].filter((d) => d <= last && d >= first).sort().reverse()
  const out: Entry[] = []
  let more = false
  for (const [i, day] of all.entries()) {
    const here = places.flatMap((p) => read(fileOf(p.dir, day)).entries.map((e) => (p.vault ? { ...e, vault: p.vault } : e)))
      .filter((e) => passes(e, f) && (!cut || older(e, { ...e, ...cut }) < 0)).sort(older).reverse()
    const room = o.limit - out.length
    out.push(...here.slice(0, room))
    if (here.length > room || (out.length >= o.limit && i < all.length - 1)) { more = true; break }
  }
  out.reverse()
  return { entries: out, before: more && out.length ? cursorOf(out[0]) : null }
}

export function talkLog(dir: () => string) {
  const heard = new Set<(added: Entry[]) => void>()
  function append(list: Entry[]) {
    const added = appendIn(dir(), list)
    if (added.length) for (const fn of heard) fn(added)
    return added
  }
  const page = (o: Asked) => pageIn(dir(), o)
  return { origin: () => originOf(dir()), append, page, has: (e: Pick<Entry, "id" | "t">) => read(fileOf(dir(), dayOf(e.t))).ids.has(e.id),
    between: (from: number, to: number, f: Filter = {}, elsewhere?: Elsewhere[]) => page({ limit: Infinity, filter: { ...f, from, to }, elsewhere }).entries,
    days: () => listed(dir()), onAppend: (fn: (added: Entry[]) => void) => { heard.add(fn); return () => { heard.delete(fn) } } }
}
export type TalkLog = ReturnType<typeof talkLog>
