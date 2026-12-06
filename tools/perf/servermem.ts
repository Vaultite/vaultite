// The server's memory and stalls on a made-up vault, read through its inspector: RSS and heap at its start, once indexed and through a busy stretch, what the heap holds (a snapshot's groups), every main-thread stall and what ran in it.
// node tools/perf/servermem.ts [--scale 10 (~3000 notes) | --vault <dir>] [--minutes 2] [--rate 10 (acts a second)] [--settle 40 (s idle at the end)] [--snapshot <dir>] [--profile <dir>] [--out r.json] [--root <checkout>]
import "../test/isolate.ts" // (first: a run of its own, kept off the user's vaults)
import { spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { performance } from "node:perf_hooks"
import { z } from "zod"
import { freePort, isolated, makeVault } from "./vault.ts"
import { heapGroups, inspect, type Inspector, stallsIn } from "./inspector.ts"

const arg = (name: string, dflt = "") => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt }
const ROOT = path.resolve(arg("root", path.join(import.meta.dirname, "..", "..")))
const SCALE = Number(arg("scale", "10")), MINUTES = Number(arg("minutes", "2")), RATE = Number(arg("rate", "10"))
const OUT = arg("out"), SNAP = arg("snapshot"), PROFILE = arg("profile")
const STALL = 50, SETTLE = Number(arg("settle", "40"))

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vaultite-servermem-"))
const VAULT = path.join(tmp, "vault"), PORT = await freePort(), DEBUG = await freePort(), BASE = `http://127.0.0.1:${PORT}/`
if (arg("vault")) fs.cpSync(path.resolve(arg("vault")), VAULT, { recursive: true })
else makeVault(VAULT, SCALE)
for (const p of [".vaultite/plugins/workspaces", ".vaultite/plugins/machines"]) fs.rmSync(path.join(VAULT, p), { recursive: true, force: true })
const APP = { "X-Vaultite-Client": "app/web", "Content-Type": "application/json" }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const log = (s: string) => console.error(`${new Date().toISOString().slice(11, 19)} ${s}`)
const notes = fs.readdirSync(VAULT, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".md") && !f.startsWith(".")).map((f) => f.split(path.sep).join("/"))

const child = spawn(process.execPath, [`--inspect=127.0.0.1:${DEBUG}`, "--max-semi-space-size=8", "server.ts"], { cwd: ROOT, stdio: ["ignore", "ignore", "pipe"],
  env: { ...process.env, ...isolated(path.join(tmp, "home")), VAULTITE_VAULT: VAULT, VAULTITE_LOCAL: path.join(tmp, "local"), PORT: String(PORT), HOST: "127.0.0.1", VAULTITE_QUIET: "1" } })
let said = ""
child.stderr.on("data", (b: Buffer) => { said = (said + b.toString()).slice(-20000) })

const Memory = z.object({ rss: z.number(), heapUsed: z.number(), heapTotal: z.number(), external: z.number(), arrayBuffers: z.number() })
const Lag = z.array(z.object({ at: z.number(), hr: z.number(), ms: z.number() }))
const mb = (n: number) => Math.round(n / 1048576 * 10) / 10
// (in the server: a 10 ms timer's lateness is a stall of the main thread, kept when past the limit with its time on the wall and on the profiler's clock)
const WATCH = `(() => { const s = globalThis.__stalls = [], hr = () => Number(process.hrtime.bigint() / 1000n); let last = performance.now(), at = hr(); setInterval(() => { const now = performance.now(); if (now - last - 10 > ${STALL}) s.push({ at: performance.timeOrigin + last, hr: at, ms: Math.round(now - last - 10) }); last = now; at = hr() }, 10).unref() })()`

/** When the run's own collections stopped the server: not its stalls. */
const own: [number, number][] = []
type Sample = { phase: string; rss: number; heap: number; heapTotal: number; external: number; children: number; parts?: NonNullable<ReturnType<typeof rssParts>> }
const samples: Sample[] = []
function childrenRss() {
  if (process.platform !== "linux") return 0
  let kb = 0
  for (const pid of fs.readdirSync("/proc").filter((d) => /^\d+$/.test(d))) {
    try {
      if (fs.readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1].split(" ")[1] !== String(child.pid)) continue
      kb += Number(/^VmRSS:\s+(\d+)/m.exec(fs.readFileSync(`/proc/${pid}/status`, "utf8"))?.[1] ?? 0)
    } catch { /* gone */ }
  }
  return mb(kb * 1024)
}

/** Where the resident memory is (Linux): the program's and libraries' files, V8's pages (256 KB each), malloc's (the heap and its 64 MB arenas), the rest. */
function rssParts() {
  if (process.platform !== "linux") return null
  const parts = { files: 0, v8: 0, malloc: 0, other: 0 }
  let kind: keyof typeof parts = "other"
  for (const line of fs.readFileSync(`/proc/${child.pid}/smaps`, "utf8").split("\n")) {
    const m = /^([0-9a-f]+)-([0-9a-f]+) \S+ \S+ \S+ \S+\s*(.*)$/.exec(line)
    if (m) {
      const kb = (parseInt(m[2], 16) - parseInt(m[1], 16)) / 1024
      kind = m[3] === "[heap]" || (!m[3] && kb > 60000 && kb <= 65536) ? "malloc" : m[3] ? "files" : kb === 256 ? "v8" : "other"
    } else if (line.startsWith("Rss:")) parts[kind] += Number(/\d+/.exec(line)?.[0] ?? 0)
  }
  return { files: mb(parts.files * 1024), v8: mb(parts.v8 * 1024), malloc: mb(parts.malloc * 1024), other: mb(parts.other * 1024) }
}

async function get(url: string) { return (await fetch(BASE + url, { headers: APP })).arrayBuffer() }
async function upAt(url: string) {
  for (;;) {
    try { if ((await fetch(BASE + url, { headers: APP })).ok) return } catch { /* not up */ }
    if (child.exitCode !== null) throw new Error(`the server exited:\n${said}`)
    await wait(20)
  }
}

let n = 0
const mine: string[] = []
const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]
async function act() {
  const r = Math.random()
  if (r < 0.3 || mine.length < 5) {
    const rel = `Soak/Note ${n++}.md`
    fs.mkdirSync(path.join(VAULT, "Soak"), { recursive: true })
    fs.writeFileSync(path.join(VAULT, rel), `---\ntype: note\n---\n\nWritten by the run, linking [[${mine.length ? pick(mine).slice(5, -3) : "Start here"}]].\n`)
    mine.push(rel)
    if (mine.length > 60) fs.rmSync(path.join(VAULT, mine.splice(Math.floor(Math.random() * (mine.length - 1)), 1)[0]), { force: true })
  } else if (r < 0.55) fs.appendFileSync(path.join(VAULT, pick(mine)), `\nOne more line at ${new Date().toISOString()}.\n`)
  else if (r < 0.6) {
    const from = pick(mine), to = `Soak/Moved ${n++}.md`
    await fetch(`${BASE}api/file/move`, { method: "POST", headers: APP, body: JSON.stringify({ from, to }) }).then((x) => x.arrayBuffer())
    mine[mine.indexOf(from)] = to
  } else if (r < 0.9) await get(`api/render?path=${encodeURIComponent(pick(notes))}`)
  else {
    const at = pick(mine)
    for (const u of ["api/graph", `api/graph?path=${encodeURIComponent(at)}&depth=1`, "api/search?q=soak", `api/search?q=${pick(["light", "garden", "river", "plan"])}`, `api/backlinks/unlinked?path=${encodeURIComponent(at)}`, "api/files", "api/tags"]) await get(u).catch(() => {})
  }
}

type Win = { ws: WebSocket; v: string; busy: boolean; again: boolean }
const State = z.object({ v: z.string() }), Event = z.object({ type: z.string().optional() })
async function refresh(w: Win) {
  if (w.busy) { w.again = true; return }
  w.busy = true
  try {
    do {
      w.again = false
      w.v = State.parse(await (await fetch(`${BASE}api/state?since=${encodeURIComponent(w.v)}`, { headers: APP })).json()).v
    } while (w.again)
  } catch { /* the server's gone: the run says so */ } finally { w.busy = false }
}
function open() {
  const w: Win = { ws: new WebSocket(`ws://127.0.0.1:${PORT}/api/events`), v: "0", busy: false, again: false }
  w.ws.onmessage = (m) => { if (Event.safeParse(JSON.parse(String(m.data))).data?.type === "change") void refresh(w) }
  w.ws.onopen = () => void refresh(w)
  return w
}

let result: unknown = null, node: Inspector | null = null
try {
  const t0 = performance.now()
  await upAt("api/health")
  const at = node = await inspect(DEBUG)
  const sample = async (phase: string) => {
    const from = Date.now()
    await at.call("HeapProfiler.collectGarbage")
    own.push([from, Date.now()])
    const m = Memory.parse(await at.evaluate("process.memoryUsage()"))
    const parts = rssParts()
    const s = { phase, rss: mb(m.rss), heap: mb(m.heapUsed), heapTotal: mb(m.heapTotal), external: mb(m.external), children: childrenRss(), ...(parts ? { parts } : {}) }
    samples.push(s)
    log(`${phase}: rss ${s.rss} MB${parts ? ` (V8's pages ${parts.v8}, malloc ${parts.malloc}, files ${parts.files}, other ${parts.other})` : ""}, heap ${s.heap} of ${s.heapTotal} MB, external ${s.external} MB, children ${s.children} MB`)
  }
  await at.evaluate(WATCH)
  if (PROFILE) { await at.call("Profiler.enable"); await at.call("Profiler.setSamplingInterval", { interval: 1000 }); await at.call("Profiler.start") }
  await sample("start")
  await upAt("api/vault")
  const indexed = Math.round(performance.now() - t0)
  await sample(`indexed (${notes.length} notes, ${indexed} ms)`)
  for (const u of ["api/state", "api/files", "api/graph", "api/tags", "api/search?q=light", "api/plugins"]) await get(u)
  const wins = [open(), open(), open()]
  await wait(2000)
  await sample("first load, 3 windows")
  const end = Date.now() + MINUTES * 60_000
  let acts = 0, next = Date.now() + 30_000
  while (Date.now() < end) {
    if (child.exitCode !== null) throw new Error(`the server exited (${child.exitCode}):\n${said}`)
    await act(); acts++
    if (Date.now() >= next) { await sample(`busy, ${acts} acts`); next = Date.now() + 30_000 }
    await wait(1000 / RATE)
  }
  await wait(3000)
  await sample(`end, ${acts} acts`)
  await wait(SETTLE * 1000)
  await sample(`settled, ${SETTLE} s idle`)
  for (const w of wins) w.ws.close()
  const stalls = Lag.parse(await at.evaluate("globalThis.__stalls")).filter((s) => !own.some(([from, to]) => s.at + s.ms >= from - 20 && s.at <= to + 20))
  let where: ReturnType<typeof stallsIn> = []
  if (PROFILE) {
    const profile = await at.call("Profiler.stop")
    fs.mkdirSync(PROFILE, { recursive: true })
    fs.writeFileSync(path.join(PROFILE, "server.cpuprofile"), JSON.stringify(profile.profile))
    where = stallsIn(profile.profile, stalls, ROOT)
  }
  let groups: ReturnType<typeof heapGroups> = []
  if (SNAP) {
    const text = await at.snapshot()
    fs.mkdirSync(SNAP, { recursive: true })
    fs.writeFileSync(path.join(SNAP, "end.heapsnapshot"), text)
    groups = heapGroups(text).slice(0, 30)
  }
  const busy = samples.filter((s) => s.phase.startsWith("busy") || s.phase.startsWith("end"))
  const grown = busy.length > 2 ? { rss: Math.round((busy.at(-1)!.rss - busy[1].rss) * 10) / 10, heap: Math.round((busy.at(-1)!.heap - busy[1].heap) * 10) / 10, acts: acts } : null
  result = { notes: notes.length, indexed, samples, grown, stalls: { over: STALL, n: stalls.length, worst: Math.max(0, ...stalls.map((s) => s.ms)), total: stalls.reduce((a, s) => a + s.ms, 0), where }, heap: groups }
  log(`${stalls.length} stalls over ${STALL} ms (worst ${Math.max(0, ...stalls.map((s) => s.ms))} ms)`)
  for (const w of where.slice(0, 15)) log(`  ${w.ms} ms x${w.n}: ${w.top}`)
  for (const g of groups.slice(0, 15)) log(`  ${g.kb} KB in ${g.n} ${g.what}`)
} finally {
  node?.close()
  // (a server with a debugger attached may not end on its own)
  await new Promise<void>((r) => { if (child.exitCode !== null) return r(); child.once("exit", () => r()); child.kill(); setTimeout(() => child.kill("SIGKILL"), 5000).unref() })
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
if (OUT) fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n")
console.log(JSON.stringify(result, null, 2))
