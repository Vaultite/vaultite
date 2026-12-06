// The chat's turns (plugins/core/claude-code/turns.ts) on made-up recorded sessions, replayed message by message as
// useChat takes them: after every message the grouped output is hashed into a chain, kept every 8th message in
// chat-turns.json (written from the grouping before it was made incremental), so a change at any message shows. `CHAT_TURNS_WRITE=1` writes it again: only for a change meant to show differently.
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { check, section } from "../lib.ts"
import { type Any, plugin } from "./lib.ts"

type E = Record<string, unknown> & { id: string; k: string }
type Message = { t: "hello"; entries: E[] } | { t: "put"; e: E } | { t: "drop"; e: string } | { t: "earlier"; entries: E[] } | { t: "away"; ids: string[] }

function rng(seed: number) {
  let a = seed
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const T0 = Date.UTC(2026, 10, 2, 9)
const WORDS = ["the", "launch", "page", "builds", "from", "its", "front", "matter", "now", "and", "`build.ts`", "reads", "**the date**", "\n\n- a point\n", "\n\n```ts\nconst x = 1\n```\n"]

/** A session as its socket tells it: turns of words, thinking, tools, a subagent's steps, asks, results, notes. */
function session(seed: number, turns: number): Message[] {
  const r = rng(seed), out: Message[] = [], pick = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)]
  let clock = 0, n = 0
  const at = () => new Date(T0 + (clock += Math.floor(r() * 9000))).toISOString()
  const put = (e: E) => out.push({ t: "put", e: { ...e } })
  const words = (k: number) => Array.from({ length: k }, () => pick(WORDS)).join(" ")
  const stream = (k: "text" | "thinking", id: string, parent?: string) => {
    let text = ""
    const steps = 1 + Math.floor(r() * 5), when = at()
    for (let i = 0; i < steps; i++) { text += `${words(3)} `; put({ k, id, text, at: when, live: true, ...(parent ? { parent } : {}) }) }
    put({ k, id, text: text.trim(), at: when, ...(parent ? { parent } : {}) })
  }
  const tool = (name: string, input: unknown, parent?: string, result = "ok\n", error = false) => {
    const id = `toolu_${seed}_${n++}`, when = at(), base = { k: "tool", id, name, summary: name.toLowerCase(), input, at: when, ...(parent ? { parent } : {}) }
    put({ ...base, live: true })
    return { id, done: (said = result, failed = error) => put({ ...base, result: said, ...(failed ? { error: true } : {}) }) }
  }
  const away: string[] = []
  for (let t = 0; t < turns; t++) {
    const uid = `user_${seed}_${t}`
    put({ k: "user", id: uid, text: words(4), at: at(), ...(r() < 0.1 ? { images: [{ src: `image/${uid}/0` }] } : {}) })
    if (r() < 0.08) { out.push({ t: "away", ids: [...away, uid] }); out.push({ t: "away", ids: away }) }
    const steps = 1 + Math.floor(r() * (r() < 0.1 ? 40 : 8))
    for (let s = 0; s < steps; s++) {
      const x = r(), m = `msg_${seed}_${t}_${s}`
      if (x < 0.15) stream("thinking", `${m}:0`)
      else if (x < 0.35) stream("text", `${m}:1`)
      else if (x < 0.65) { const c = tool(pick(["Read", "Bash", "Grep", "Glob", "Edit", "Write", "TodoWrite", "mcp__vault__notes_read"]), { file_path: "/Users/alice/lighthouse/site/a.ts", command: "npm test", old_string: "a\nb", new_string: "a\nc", content: "x\ny", pattern: "date", todos: [{ content: "one", status: "completed" }, { content: "two", status: "pending" }] }, undefined, r() < 0.2 ? "ℹ pass 4\nℹ fail 1" : "ok\n".repeat(1 + Math.floor(r() * 4)), r() < 0.1); if (r() < 0.9) c.done() }
      else if (x < 0.75) {
        const a = tool(r() < 0.5 ? "Agent" : "Task", { description: "Look around", prompt: "Find the date" })
        for (let k = 0, kk = 1 + Math.floor(r() * 6); k < kk; k++) { const c = tool(pick(["Read", "Grep"]), { pattern: "x" }, a.id); if (r() < 0.3) stream("text", `${m}:k${k}`, a.id); c.done() }
        if (r() < 0.8) a.done()
      } else if (x < 0.83) {
        const name = r() < 0.7 ? "AskUserQuestion" : "ExitPlanMode", c = tool(name, { questions: [{ question: "Where should the date live?", options: [{ label: "Front matter" }] }] })
        const ask = `ask:${c.id}`, told = r() < 0.7
        if (told) { put({ k: "ask", id: ask, kind: name === "ExitPlanMode" ? "plan" : "question", tool: name, title: "Where?", at: at() }); away.push(ask); out.push({ t: "away", ids: [...away] }) }
        if (r() < 0.85) {
          c.done(r() < 0.5 ? '"Where should the date live?"="Front matter"' : "", r() < 0.2)
          if (told) { away.splice(away.indexOf(ask), 1); out.push({ t: "away", ids: [...away] }); if (r() < 0.5) put({ k: "ask", id: ask, kind: "question", tool: name, title: "Where?", answer: "Answered", at: at() }); else out.push({ t: "drop", e: ask }) }
        }
      } else if (x < 0.9) {
        const c = tool("Bash", { command: "npx wrangler deploy" }), ask = `ask:${c.id}`
        put({ k: "ask", id: ask, kind: "permission", tool: "Bash", title: "Run a command?", at: at() })
        away.push(ask); out.push({ t: "away", ids: [...away] })
        away.splice(away.indexOf(ask), 1); out.push({ t: "away", ids: [...away] })
        put({ k: "ask", id: ask, kind: "permission", tool: "Bash", title: "Run a command?", answer: "Allowed", at: at() })
        c.done()
      } else if (x < 0.95) put({ k: "note", id: `note_${seed}_${n++}`, text: words(3), at: at(), ...(r() < 0.5 ? { tone: "error" } : {}) })
      else if (out.length > 3) { const was = out[out.length - 1 - Math.floor(r() * 3)]; if (was.t === "put") out.push({ t: "drop", e: was.e.id }) }
    }
    if (r() < 0.9) put({ k: "result", id: `result_${seed}_${t}`, ok: r() < 0.9, ms: Math.floor(r() * 90000), ...(r() < 0.1 ? { error: "It stopped" } : {}), at: at() })
  }
  if (out.length > 40) {
    const cut = Math.floor(out.length / 3), older = new Map<string, E>()
    for (const m of out.slice(0, cut)) if (m.t === "put") older.set(m.e.id, m.e)
    const all = [...older.values()], mid = Math.floor(all.length / 2)
    out.splice(cut, 0, { t: "hello", entries: all.slice(mid) }, { t: "earlier", entries: all.slice(0, mid) })
  }
  return out
}

const SESSIONS: [string, number, number][] = [["short", 1, 6], ["asks", 7, 40], ["long", 42, 160]]
const shown = (turns: Any[]) => JSON.stringify(turns.map((t) => ({ key: t.key, user: t.user, work: t.work, rest: t.rest, tail: t.tail, ms: t.ms, last: t.last, ended: t.ended, kids: [...t.kids] })))
const hash = (s: string) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 8)
const FILE = path.join(import.meta.dirname, "chat-turns.json")

await section("chat turns", async () => {
  const turns: Any = await plugin("claude-code/turns.ts")
  const want: Record<string, string[]> = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : {}
  const got: Record<string, string[]> = {}
  for (const [name, seed, count] of SESSIONS) {
    let map = new Map<string, E>(), away = new Set<string>(), steps = 0
    const kidsOf = (t: Any, kids: Map<string, unknown>) => [...t.work, ...t.rest, ...t.tail].flatMap((r: Any) => (r.kind === "tools" ? r.tools : [])).flatMap((x: Any) => (kids.has(x.id) ? [[x.id, kids.get(x.id)]] : []))
    const group = (es: Any, aw: Any) => { const x = turns.layout(es, aw); return x.turns.map((t: Any) => ({ ...t, kids: new Map(kidsOf(t, x.kids)) })) }
    const hashes: string[] = []
    let chain = ""
    for (const m of session(seed, count)) {
      if (m.t === "hello") map = new Map(m.entries.map((e) => [e.id, e]))
      else if (m.t === "earlier") map = new Map([...m.entries.map((e) => [e.id, e] as const), ...map])
      else if (m.t === "put") map.set(m.e.id, m.e)
      else if (m.t === "drop") map.delete(m.e)
      else away = new Set(m.ids)
      chain = hash(chain + shown(group([...map.values()], away)))
      if (++steps % 8 === 0) hashes.push(chain)
    }
    hashes.push(chain)
    got[name] = hashes
    const at = (want[name] ?? []).findIndex((h, i) => h !== hashes[i])
    check(`chat turns: the ${name} session (${steps} messages) groups as it did, message by message`, !!want[name] && want[name].length === hashes.length && at < 0,
      { firstChangeBefore: at * 8 + 8, of: steps })
  }
  if (process.env.CHAT_TURNS_WRITE) fs.writeFileSync(FILE, `${JSON.stringify(got)}\n`)
})
