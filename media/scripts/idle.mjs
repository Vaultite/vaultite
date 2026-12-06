// Many tabs left open, then idle: memory per open tab and what the page does while nothing happens.
// node idle.mjs <base> <vault> [--plan notes:10,pdf:3,...] [--secs 30] [--agent] [--out f]
import fs from "node:fs"; import path from "node:path"
import { chromium } from "playwright-core"
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d }
const B = argv[0], VAULT = argv[1], SECS = Number(opt("secs", "30")), AGENT = argv.includes("--agent"), OUT = opt("out", "")
const PLAN = opt("plan", "notes:10,people:5,pdf:3,pictures:3,canvas:1,base:1,csv:1,graph:1,terminal:3").split(",").map((s) => s.split(":")).map(([k, n]) => [k, Number(n)])
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const CLI = { "Content-Type": "application/json", "X-Vaultite-Client": "cli" }
const op = async (id, params = {}) => { const r = await fetch(`${B}api/ops/${id}`, { method: "POST", headers: CLI, body: JSON.stringify(params) }); const b = await r.json(); if (!r.ok) throw new Error(`${id}: ${b.error ?? r.status}`); return b }
const browser = await chromium.launch({ executablePath: process.env.VAULTITE_CHROME, args: ["--js-flags=--expose-gc", "--enable-precise-memory-info", "--mute-audio", "--enable-unsafe-swiftshader"] })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: argv.includes("--motion") ? "no-preference" : "reduce" })).newPage()
await page.addInitScript(() => {
  const sites = new Map(); let counting = false
  const site = (kind) => { if (!counting) return; const s = `${kind} ${(new Error().stack ?? "").split("\n").slice(3, 6).map((x) => x.trim().replace(/https?:\/\/[^/]+\/assets\//, "")).join(" < ")}`; sites.set(s, (sites.get(s) ?? 0) + 1) }
  const [st, raf, si] = [setTimeout, requestAnimationFrame, setInterval]; const live = new Map()
  window.setTimeout = (fn, ms, ...a) => { site(`timeout ${ms}`); return st(fn, ms, ...a) }
  window.requestAnimationFrame = (cb) => { site("frame"); return raf(cb) }
  window.setInterval = (fn, ms, ...a) => { const w = `${ms}ms ${(new Error().stack ?? "").split("\n").slice(2, 5).map((x) => x.trim().replace(/https?:\/\/[^/]+\/assets\//, "")).join(" < ")}`; const id = si(() => { site(`interval ${ms}`); fn() }, ms, ...a); live.set(id, w); return id }
  const ci = clearInterval; window.clearInterval = (id) => { live.delete(id); ci(id) }
  const f = fetch; window.fetch = (u, o) => { if (counting) { const k = `fetch ${String(u?.url ?? u).replace(/\?.*/, "").slice(0, 60)}`; sites.set(k, (sites.get(k) ?? 0) + 1) } return f(u, o) }
  window.__count = (on) => { const r = { sites: [...sites].sort((a, b) => b[1] - a[1]).slice(0, 25), intervals: [...live.values()] }; sites.clear(); counting = on; return r }
})
await page.goto(B); await page.waitForSelector("[role=tree]", { timeout: 60000 }); await wait(4000)
const cdp = await page.context().newCDPSession(page); await cdp.send("Performance.enable")
const command = (id) => op("ui.command", { id }).then(() => wait(300), (e) => console.error(`command ${id}: ${e.message}`))
const go = (h) => page.evaluate((h) => { location.hash = h }, h)
const files = (dir, ext) => fs.readdirSync(path.join(VAULT, dir)).filter((f) => f.endsWith(ext)).sort().map((f) => `${dir}/${f}`)
const fh = (f) => `#file/${encodeURIComponent(f)}`; const notes = files("Notes", ".md"), people = files("People", ".md")
const KINDS = { notes: (i) => fh(notes[(i * 7) % notes.length]), people: (i) => fh(people[(i * 5) % people.length]), pdf: (i) => fh(`Media/Paper ${i % 6}.pdf`), pictures: (i) => fh(`Media/Picture ${i % 6}.png`),
  canvas: () => fh("Projects/Lighthouse/Launch plan.canvas"), base: () => fh("Notes/Books/Reading list.base"), csv: () => fh("Finance/Transactions.csv"), graph: () => "#view/graph", terminal: (i) => `#view/terminal%2Fidle${i}`, newtab: () => null }
async function mem() {
  for (let i = 0; i < 3; i++) { await cdp.send("HeapProfiler.collectGarbage"); await wait(300) }
  const c = await cdp.send("Memory.getDOMCounters"); const heap = await page.evaluate(() => performance.memory.usedJSHeapSize)
  return { heapMB: +(heap / 1048576).toFixed(1), nodes: c.nodes, listeners: c.jsEventListeners, docs: c.documents }
}
const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]))
async function idle(label) {
  await page.evaluate(() => window.__count(true)); const a = await metrics(); await wait(SECS * 1000); const b = await metrics(); const c = await page.evaluate(() => window.__count(false))
  const per = (k) => +((b[k] - a[k]) * 60 / SECS).toFixed(k.endsWith("Duration") ? 3 : 0)
  const r = { label, perMin: { taskS: per("TaskDuration"), scriptS: per("ScriptDuration"), layoutS: per("LayoutDuration"), styleS: per("RecalcStyleDuration"), layouts: per("LayoutCount"), recalcs: per("RecalcStyleCount") }, sites: c.sites.slice(0, 14), intervals: c.intervals }
  console.log(JSON.stringify(r, null, 1)); return r
}
const out = []
const m0 = await mem(); console.log("start", JSON.stringify(m0)); out.push(await idle("one tab"))
let prev = m0, total = 0
for (const [kind, n] of PLAN) {
  for (let i = 0; i < n; i++) { await command("tab:new"); const h = KINDS[kind](i); if (h) await go(h); await wait(kind === "terminal" || kind === "pdf" || kind === "graph" ? 2500 : 1200) }
  total += n; const m = await mem()
  const row = { kind, n, perTab: { heapKB: Math.round((m.heapMB - prev.heapMB) * 1024 / n), nodes: Math.round((m.nodes - prev.nodes) / n), listeners: Math.round((m.listeners - prev.listeners) / n) }, now: m }
  console.log(JSON.stringify(row)); out.push(row); prev = m
}
out.push(await idle(`${total + 1} tabs`))
if (AGENT) {
  const dir = path.join(VAULT, "Agent"); fs.mkdirSync(dir, { recursive: true }); let i = 0
  const id = setInterval(() => { i++; fs.writeFileSync(path.join(dir, `Run ${i}.md`), `---\ntype: note\n---\n\nAgent run ${i}: ${"words ".repeat(40)}\n`); if (i > 20) fs.rmSync(path.join(dir, `Run ${i - 20}.md`), { force: true }); fs.appendFileSync(path.join(VAULT, notes[i % notes.length]), `\nAgent line ${i}.\n`) }, 3000)
  out.push(await idle(`${total + 1} tabs, an agent writing`)); clearInterval(id)
}
if (argv.includes("--hidden")) { await page.evaluate(() => { Object.defineProperty(document, "hidden", { get: () => true, configurable: true }); Object.defineProperty(document, "visibilityState", { get: () => "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")) }); out.push(await idle(`${total + 1} tabs, page hidden`)) }
for (let i = 0; i < 10; i++) await fetch(`${B}api/terminals/idle${i}`, { method: "DELETE", headers: CLI }).catch(() => {})
if (OUT) fs.writeFileSync(OUT, JSON.stringify(out, null, 1))
await browser.close()
