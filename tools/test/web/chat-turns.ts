import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { check, section } from "../lib.ts"
import { type Any, plugin } from "./lib.ts"

type Json = string | number | boolean | undefined | Json[] | { [field: string]: Json }
type E = { id: string; k: string; [field: string]: Json }
type Message = { t: "hello"; entries: E[] } | { t: "put"; e: E } | { t: "drop"; e: string } | { t: "earlier"; entries: E[] } | { t: "away"; ids: string[] }

function rng(seed: number) {
  let a = seed
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const T0 = Date.UTC(2026, 10, 2, 9)
const WORDS = ["the", "launch", "page", "builds", "from", "its", "front", "matter", "now", "and", "`build.ts`", "reads", "**the date**", "\n\n- a point\n", "\n\n```ts\nconst x = 1\n```\n"]
const TOOLS = ["Read", "Bash", "Grep", "Glob", "Edit", "Write", "TodoWrite", "mcp__vault__notes_read"]
const EVERY_INPUT = { file_path: "/Users/alice/lighthouse/site/a.ts", command: "npm test", old_string: "a\nb", new_string: "a\nc", content: "x\ny", pattern: "date",
  todos: [{ content: "one", status: "completed" }, { content: "two", status: "pending" }] }

class Session {
  out: Message[] = []
  private r: () => number
  private clock = 0
  private n = 0
  private away: string[] = []
  private seed: number
  constructor(seed: number) { this.seed = seed; this.r = rng(seed) }
  private pick<T>(xs: T[]) { return xs[Math.floor(this.r() * xs.length)] }
  private at() { return new Date(T0 + (this.clock += Math.floor(this.r() * 9000))).toISOString() }
  private put(e: E) { this.out.push({ t: "put", e: { ...e } }) }
  private words(k: number) { return Array.from({ length: k }, () => this.pick(WORDS)).join(" ") }
  private told(ids: string[]) { this.out.push({ t: "away", ids }) }
  private stream(k: "text" | "thinking", id: string, parent?: string) {
    let text = ""
    const steps = 1 + Math.floor(this.r() * 5), when = this.at()
    for (let i = 0; i < steps; i++) { text += `${this.words(3)} `; this.put({ k, id, text, at: when, live: true, parent }) }
    this.put({ k, id, text: text.trim(), at: when, parent })
  }
  private tool(name: string, input: Json, parent?: string, result = "ok\n", error = false) {
    const id = `toolu_${this.seed}_${this.n++}`, base = { k: "tool", id, name, summary: name.toLowerCase(), input, at: this.at(), parent }
    this.put({ ...base, live: true })
    return { id, done: (said = result, failed = error) => this.put({ ...base, result: said, error: failed || undefined }) }
  }
  turn(t: number) {
    const uid = `user_${this.seed}_${t}`, r = this.r
    this.put({ k: "user", id: uid, text: this.words(4), at: this.at(), images: r() < 0.1 ? [{ src: `image/${uid}/0` }] : undefined })
    if (r() < 0.08) { this.told([...this.away, uid]); this.told(this.away) }
    const steps = 1 + Math.floor(r() * (r() < 0.1 ? 40 : 8))
    for (let s = 0; s < steps; s++) this.step(r(), `msg_${this.seed}_${t}_${s}`)
    if (r() < 0.9) this.put({ k: "result", id: `result_${this.seed}_${t}`, ok: r() < 0.9, ms: Math.floor(r() * 90000), error: r() < 0.1 ? "It stopped" : undefined, at: this.at() })
  }
  private step(x: number, m: string) {
    if (x < 0.15) this.stream("thinking", `${m}:0`)
    else if (x < 0.35) this.stream("text", `${m}:1`)
    else if (x < 0.65) this.oneTool()
    else if (x < 0.75) this.agent(m)
    else if (x < 0.83) this.question()
    else if (x < 0.9) this.permission()
    else if (x < 0.95) this.put({ k: "note", id: `note_${this.seed}_${this.n++}`, text: this.words(3), at: this.at(), tone: this.r() < 0.5 ? "error" : undefined })
    else if (this.out.length > 3) { const was = this.out[this.out.length - 1 - Math.floor(this.r() * 3)]; if (was.t === "put") this.out.push({ t: "drop", e: was.e.id }) }
  }
  private oneTool() {
    const r = this.r, name = this.pick(TOOLS), result = r() < 0.2 ? "ℹ pass 4\nℹ fail 1" : "ok\n".repeat(1 + Math.floor(r() * 4))
    const c = this.tool(name, EVERY_INPUT, undefined, result, r() < 0.1)
    if (r() < 0.9) c.done()
  }
  private agent(m: string) {
    const a = this.tool(this.r() < 0.5 ? "Agent" : "Task", { description: "Look around", prompt: "Find the date" })
    for (let k = 0, kk = 1 + Math.floor(this.r() * 6); k < kk; k++) {
      const c = this.tool(this.pick(["Read", "Grep"]), { pattern: "x" }, a.id)
      if (this.r() < 0.3) this.stream("text", `${m}:k${k}`, a.id)
      c.done()
    }
    if (this.r() < 0.8) a.done()
  }
  private question() {
    const r = this.r, name = r() < 0.7 ? "AskUserQuestion" : "ExitPlanMode", c = this.tool(name, { questions: [{ question: "Where should the date live?", options: [{ label: "Front matter" }] }] })
    const ask = `ask:${c.id}`, told = r() < 0.7
    if (told) { this.put({ k: "ask", id: ask, kind: name === "ExitPlanMode" ? "plan" : "question", tool: name, title: "Where?", at: this.at() }); this.away.push(ask); this.told([...this.away]) }
    if (r() >= 0.85) return
    c.done(r() < 0.5 ? '"Where should the date live?"="Front matter"' : "", r() < 0.2)
    if (!told) return
    this.away.splice(this.away.indexOf(ask), 1)
    this.told([...this.away])
    if (r() < 0.5) this.put({ k: "ask", id: ask, kind: "question", tool: name, title: "Where?", answer: "Answered", at: this.at() })
    else this.out.push({ t: "drop", e: ask })
  }
  private permission() {
    const c = this.tool("Bash", { command: "npx wrangler deploy" }), ask = `ask:${c.id}`
    this.put({ k: "ask", id: ask, kind: "permission", tool: "Bash", title: "Run a command?", at: this.at() })
    this.away.push(ask); this.told([...this.away])
    this.away.splice(this.away.indexOf(ask), 1); this.told([...this.away])
    this.put({ k: "ask", id: ask, kind: "permission", tool: "Bash", title: "Run a command?", answer: "Allowed", at: this.at() })
    c.done()
  }
}

function session(seed: number, turns: number): Message[] {
  const g = new Session(seed), out = g.out
  for (let t = 0; t < turns; t++) g.turn(t)
  if (out.length <= 40) return out
  const cut = Math.floor(out.length / 3), older = new Map<string, E>()
  for (const m of out.slice(0, cut)) if (m.t === "put") older.set(m.e.id, m.e)
  const all = [...older.values()], mid = Math.floor(all.length / 2)
  out.splice(cut, 0, { t: "hello", entries: all.slice(mid) }, { t: "earlier", entries: all.slice(0, mid) })
  return out
}

const SESSIONS: [string, number, number][] = [["short", 1, 6], ["asks", 7, 40], ["long", 42, 160]]
const shown = (turns: Any[]) => JSON.stringify(turns.map((t) => ({ key: t.key, user: t.user, work: t.work, rest: t.rest, tail: t.tail, ms: t.ms, last: t.last, ended: t.ended, kids: [...t.kids] })))
const hash = (s: string) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 8)
const FILE = path.join(import.meta.dirname, "chat-turns.json")

type Group = (entries: E[], away: Set<string>) => Any[]
const turnsModule = async (): Promise<{ turnsOf: () => Group }> => plugin("claude-code/turns.ts")

function apply(m: Message, map: Map<string, E>, away: Set<string>): [Map<string, E>, Set<string>] {
  if (m.t === "hello") return [new Map(m.entries.map((e) => [e.id, e])), away]
  if (m.t === "earlier") return [new Map([...m.entries.map((e) => [e.id, e] as const), ...map]), away]
  if (m.t === "put") map.set(m.e.id, m.e)
  else if (m.t === "drop") map.delete(m.e)
  else return [map, new Set(m.ids)]
  return [map, away]
}

function replay(group: Group, seed: number, count: number) {
  let map = new Map<string, E>(), away = new Set<string>(), chain = ""
  const hashes: string[] = [], messages = session(seed, count)
  messages.forEach((m, n) => {
    [map, away] = apply(m, map, away)
    chain = hash(chain + shown(group([...map.values()], away)))
    if ((n + 1) % 8 === 0) hashes.push(chain)
  })
  hashes.push(chain)
  return { hashes, steps: messages.length, list: [...map.values()], away }
}

function keepsOthers(group: Group, list: E[], away: Set<string>) {
  const before = group(list, away), last = list.length - 1
  const after = group(list.with(last, { ...list[last] }), away)
  const rows = (t: Any) => [...t.work, ...t.rest, ...t.tail]
  check("chat turns: a word put into the last entry keeps every other turn, and the last turn's other rows, as they were",
    before.slice(0, -1).every((t, n) => t === after[n]) && before.at(-1) !== after.at(-1)
      && rows(after.at(-1)).filter((r: Any, n: number) => r !== rows(before.at(-1))[n]).length === 1, { turns: before.length })
}

await section("chat turns", async () => {
  const { turnsOf } = await turnsModule()
  const want: Record<string, string[]> = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : {}
  const got: Record<string, string[]> = {}
  for (const [name, seed, count] of SESSIONS) {
    const group = turnsOf(), { hashes, steps, list, away } = replay(group, seed, count)
    got[name] = hashes
    if (name === "long") keepsOthers(group, list, away)
    const at = (want[name] ?? []).findIndex((h, i) => h !== hashes[i])
    check(`chat turns: the ${name} session (${steps} messages) groups as it did, message by message`, want[name]?.length === hashes.length && at < 0,
      { firstChangeBefore: at * 8 + 8, of: steps, meantTo: "CHAT_TURNS_WRITE=1 writes chat-turns.json again, only for a change meant to group differently" })
  }
  if (process.env.CHAT_TURNS_WRITE) fs.writeFileSync(FILE, `${JSON.stringify(got)}\n`)
})

const WHEN = new Date(T0).toISOString()
function edit(map: Map<string, E>, r: () => number, step: number): Set<string> | null {
  const list = [...map.values()], x = r(), any = () => list[Math.floor(r() * list.length)]
  const tools = list.filter((e) => e.k === "tool"), tool = () => tools[Math.floor(r() * tools.length)]
  if (x < 0.25) { const e = any(); map.set(e.id, { ...e }) }
  else if (x < 0.4) map.delete(any().id)
  else if (x < 0.55) map.set(`late${step}`, { k: "tool", id: `late${step}`, name: "Read", summary: "", input: {}, result: "ok", at: WHEN, parent: tool().id })
  else if (x < 0.65) { const t = tool(); map.set(`ask:${t.id}`, { k: "ask", id: `ask:${t.id}`, kind: "question", tool: "AskUserQuestion", title: "Where?", at: WHEN }) }
  else if (x < 0.72) { const t = tool(); map.set(t.id, { ...t, name: r() < 0.5 ? "AskUserQuestion" : "ExitPlanMode", result: "ok" }) }
  else if (x < 0.8) return new Set(list.flatMap((e) => (r() < 0.02 ? [r() < 0.5 ? e.id : `ask:${e.id}`] : [])))
  else map.set(`new${step}`, r() < 0.3 ? { k: "user", id: `new${step}`, text: "more", at: WHEN } : { k: "text", id: `new${step}`, text: "words", at: WHEN })
  return null
}

await section("chat turns, edited anywhere", async () => {
  const { turnsOf } = await turnsModule()
  const r = rng(99), map = new Map<string, E>(), group = turnsOf()
  for (const m of session(5, 30)) if (m.t === "put") map.set(m.e.id, m.e)
  let away = new Set<string>(), bad = -1
  for (let step = 0; step < 1500 && bad < 0; step++) {
    away = edit(map, r, step) ?? away
    const now = [...map.values()]
    if (shown(group(now, away)) !== shown(turnsOf()(now, away))) bad = step
  }
  check("chat turns: after random edits anywhere (late steps, asks, drops, away), the kept grouping equals a fresh one", bad < 0, { step: bad })
})
