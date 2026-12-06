import type { Entry } from "./chatlog.ts"
import type { Ask, Tool } from "./chatbits"
import { rec, recs, str } from "./inputs.ts"

export type User = Extract<Entry, { k: "user" }>
export type Row = { kind: "one"; e: Entry } | { kind: "tools"; key: string; tools: Tool[] }
export type Kids = ReadonlyMap<string, Entry[]>
export type Turn = { key: string; user: User | null; work: Row[]; rest: Row[]; tail: Row[]; ms: number; last: Entry | null
  ended: boolean; kids: Kids }
type Group = { user: User | null; items: Entry[]; start: number }
type Kept = { user: User | null; items: Entry[]; steps: (Entry[] | undefined)[]; turn: Turn }

const same = <T>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((x, n) => x === b[n])
const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((x) => b.has(x))
const isWork = (r: Row) => r.kind === "tools" || r.e.k === "thinking"
const parentOf = (e: Entry) => ("parent" in e && e.parent) || ""
const askedTool = (e: Entry) => (e.id.startsWith("ask:") ? e.id.slice(4) : "")

export function turnsOf() {
  const g = new Grouping()
  return (entries: Entry[], away: Set<string>): Turn[] => g.of(entries, away)
}

class Grouping {
  private was: Entry[] = []
  private away = new Set<string>()
  private groups: Group[] = []
  private turns: Turn[] = []
  private kids = new Map<string, Entry[]>()
  private asked = new Set<string>()
  private kept = new Map<string, Kept>()
  private asks = new WeakMap<Tool, Ask>()

  of(entries: Entry[], away: Set<string>): Turn[] {
    const d = sameSet(away, this.away) ? firstChange(this.was, entries) : 0
    if (d === entries.length && d === this.was.length) { this.was = entries; return this.turns }
    const g = d > 0 ? this.groups.findLastIndex((x) => x.start < d) : -1
    const from = g < 0 ? 0 : this.groups[g].start
    const touched = g < 0 ? [] : this.patchSteps(entries, d)
    if (g < 0 || anyBefore(entries, from, touched)) return this.all(entries, away)
    const groups = this.group(entries, from, away)
    this.done(entries, away, [...this.groups.slice(0, g), ...groups], this.turns.slice(0, g), g)
    return this.turns
  }

  private all(entries: Entry[], away: Set<string>) {
    const kids = new Map<string, Entry[]>()
    this.asked = new Set()
    for (const e of entries) {
      if (askedTool(e)) this.asked.add(e.id)
      const p = parentOf(e)
      if (p) { const k = kids.get(p); if (k) k.push(e); else kids.set(p, [e]) }
    }
    for (const [p, k] of kids) { const was = this.kids.get(p); if (was && same(was, k)) kids.set(p, was) }
    this.kids = kids
    this.done(entries, away, this.group(entries, 0, away), [], 0)
    return this.turns
  }

  private patchSteps(entries: Entry[], d: number): string[] {
    const gone = this.was.slice(d), come = entries.slice(d), parents = new Set<string>(), touched: string[] = []
    for (const e of gone) { if (askedTool(e)) this.asked.delete(e.id); if (parentOf(e)) parents.add(parentOf(e)) }
    for (const e of come) { if (askedTool(e)) this.asked.add(e.id); if (parentOf(e)) parents.add(parentOf(e)) }
    for (const e of [...gone, ...come]) if (askedTool(e)) touched.push(askedTool(e))
    const left = parents.size ? new Set(gone) : null
    for (const p of parents) {
      const was = this.kids.get(p) ?? [], k = [...was.filter((e) => !left?.has(e)), ...come.filter((e) => parentOf(e) === p)]
      if (!k.length) this.kids.delete(p)
      else if (!same(was, k)) this.kids.set(p, k)
      touched.push(p)
    }
    return touched
  }

  private group(entries: Entry[], from: number, away: Set<string>): Group[] {
    const groups: Group[] = []
    for (let n = from; n < entries.length; n++) {
      const e = entries[n]
      if (parentOf(e) || away.has(e.id)) continue
      if (e.k === "user") { groups.push({ user: e, items: [], start: n }); continue }
      if (!groups.length) groups.push({ user: null, items: [], start: n })
      if (e.k === "tool" && (e.name === "AskUserQuestion" || e.name === "ExitPlanMode")) {
        if (!this.asked.has(`ask:${e.id}`) && e.result !== undefined) groups[groups.length - 1].items.push(this.askFor(e))
        continue
      }
      if (e.k === "tool" && away.has(`ask:${e.id}`)) continue
      groups[groups.length - 1].items.push(e)
    }
    return groups
  }

  private done(entries: Entry[], away: Set<string>, groups: Group[], kept: Turn[], g: number) {
    const old = new Map<string, Kept>()
    for (const x of this.groups.slice(g)) { const k = keyOf(x), v = this.kept.get(k); if (v) old.set(k, v); this.kept.delete(k) }
    const fresh = new Map<string, Kept>()
    const turns = groups.slice(g).map(({ user, items }): Turn => {
      const key = keyOf({ user, items }), steps = items.map((e) => (e.k === "tool" ? this.kids.get(e.id) : undefined))
      const was = old.get(key)
      const turn = was && was.user === user && same(was.items, items) && same(was.steps, steps) ? was.turn : turnOf(key, user, items, this.kids, was?.turn)
      fresh.set(key, { user, items, steps, turn })
      return turn
    })
    if (g === 0) this.kept = fresh
    else for (const [k, v] of fresh) this.kept.set(k, v)
    Object.assign(this, { was: entries, away, groups, turns: [...kept, ...turns] })
  }

  private askFor(t: Tool) { let a = this.asks.get(t); if (!a) this.asks.set(t, a = askOf(t)); return a }
}

const keyOf = ({ user, items }: { user: User | null; items: Entry[] }) => user?.id ?? `from:${items[0]?.id ?? ""}`
function anyBefore(entries: Entry[], from: number, ids: string[]) {
  if (!ids.length) return false
  const after = new Set<string>()
  for (let n = from; n < entries.length; n++) after.add(entries[n].id)
  const rest = new Set(ids.filter((id) => !after.has(id)))
  return rest.size > 0 && entries.slice(0, from).some((e) => rest.has(e.id))
}
function firstChange(a: Entry[], b: Entry[]) {
  const n = Math.min(a.length, b.length)
  let d = 0
  while (d < n && a[d] === b[d]) d++
  return d
}

function rowsOf(items: Entry[], kids: Kids) {
  const rows: Row[] = [], mine = new Map<string, Entry[]>()
  let ms = 0
  for (const e of items) {
    const prev = rows[rows.length - 1]
    if (e.k === "result") ms += e.ms
    if (e.k !== "tool") { if (!(e.k === "result" && e.ok)) rows.push({ kind: "one", e }); continue }
    const k = kids.get(e.id)
    if (k) mine.set(e.id, k)
    if (prev?.kind === "tools") prev.tools.push(e)
    else rows.push({ kind: "tools", key: e.id, tools: [e] })
  }
  return { rows, mine, ms }
}

const rowKey = (r: Row) => (r.kind === "tools" ? r.key : r.e.id)
const sameRow = (o: Row, r: Row) => (o.kind === "one" ? r.kind === "one" && o.e === r.e : r.kind === "tools" && same(o.tools, r.tools))
function keptRows(rows: Row[], was: Turn | undefined) {
  const old = new Map(was ? [...was.work, ...was.rest, ...was.tail].map((r) => [rowKey(r), r] as const) : [])
  return rows.map((r) => { const o = old.get(rowKey(r)); return o && sameRow(o, r) ? o : r })
}

function sinceAsked(user: User, items: Entry[]) {
  const from = Date.parse(user.at)
  let ms = 0
  for (const e of items) { const n = Date.parse(e.at) - from; if (n > ms) ms = n }
  return ms
}

const isText = (r: Row) => r.kind === "one" && r.e.k === "text"
function turnOf(key: string, user: User | null, items: Entry[], kids: Kids, was: Turn | undefined): Turn {
  const { rows, mine, ms } = rowsOf(items, kids), kept = keptRows(rows, was)
  const end = kept.findLastIndex(isWork), before = kept.slice(0, end + 1)
  const ownKids = was && same([...was.kids.values()], [...mine.values()]) && same([...was.kids.keys()], [...mine.keys()]) ? was.kids : mine
  return { key, user, work: before.filter((r) => isWork(r) || isText(r)), rest: before.filter((r) => !isWork(r) && !isText(r)), tail: kept.slice(end + 1),
    ms: Math.max(0, !ms && user ? sinceAsked(user, items) : ms), last: items[items.length - 1] ?? null, ended: items.some((e) => e.k === "result"), kids: ownKids }
}

function askOf(t: Tool): Ask {
  const question = t.name === "AskUserQuestion" ? recs(rec(t.input).questions).map((q) => str(q.question)).filter(Boolean).join(" ") || "Claude asked" : "Claude had a plan"
  const answers = [...(t.result ?? "").matchAll(/"[^"]*"="([^"]*)"/g)].map((m) => m[1])
  const answer = t.error ? (t.name === "ExitPlanMode" ? "Kept planning" : "Not answered") : t.name === "ExitPlanMode" ? "Approved" : answers.length ? `Answered: ${answers.join("; ")}` : "Answered"
  return { k: "ask", id: `ask:${t.id}`, kind: t.name === "ExitPlanMode" ? "plan" : "question", tool: t.name, title: question, answer, at: t.at }
}

export const took = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000))
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}
