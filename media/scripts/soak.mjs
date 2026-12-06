// Web soak: opens and closes tabs of each kind; what each kind leaves behind.
// node soak.mjs <base> <vault> [--n 8] [--kinds notes,pdf,...] [--snap kind] [--out file]
import fs from "node:fs"; import path from "node:path"
import { chromium } from "playwright-core"
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d }
const B = argv[0], VAULT = argv[1], N = Number(opt("n", "8")), OUT = opt("out", ""), SNAP = opt("snap", "")
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const CLI = { "Content-Type": "application/json", "X-Vaultite-Client": "cli" }
const op = async (id, params = {}) => { const r = await fetch(`${B}api/ops/${id}`, { method: "POST", headers: CLI, body: JSON.stringify(params) }); const b = await r.json(); if (!r.ok) throw new Error(`${id}: ${b.error ?? r.status}`); return b }
const browser = await chromium.launch({ executablePath: process.env.VAULTITE_CHROME, args: ["--js-flags=--expose-gc", "--enable-precise-memory-info", "--mute-audio", "--enable-unsafe-swiftshader"] })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" })).newPage()
const errors = []; page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)))
await page.addInitScript(() => {
  const live = new Map(); const [si, ci] = [setInterval, clearInterval]
  window.setInterval = (fn, ms, ...a) => { const id = si(fn, ms, ...a); live.set(id, `${ms}ms ${(new Error().stack ?? "").split("\n").slice(2, 5).map((s) => s.trim().replace(/https?:\/\/[^/]+\/assets\//, "")).join(" < ")}`); return id }
  window.clearInterval = (id) => { live.delete(id); ci(id) }
  const WS = WebSocket; const socks = new Set()
  window.WebSocket = class extends WS { constructor(u, p) { super(u, p); socks.add(this); this.addEventListener("close", () => socks.delete(this)) } }
  window.__soak = () => ({ intervals: live.size, where: [...live.values()], ws: socks.size })
})
await page.goto(B); await page.waitForSelector("[role=tree]", { timeout: 60000 }); await wait(4000)
const cdp = await page.context().newCDPSession(page)
const command = (id) => op("ui.command", { id }).then(() => wait(300), (e) => console.error(`command ${id}: ${e.message}`))
const go = (h) => page.evaluate((h) => { location.hash = h }, h)
async function measure() {
  for (let i = 0; i < 3; i++) { await cdp.send("HeapProfiler.collectGarbage"); await wait(300) }
  const c = await cdp.send("Memory.getDOMCounters")
  const p = await page.evaluate(() => ({ heap: performance.memory.usedJSHeapSize, live: document.getElementsByTagName("*").length, iframes: document.getElementsByTagName("iframe").length, canvases: document.getElementsByTagName("canvas").length, ...window.__soak(), tabs: document.querySelectorAll("[role=tab]").length, editors: document.querySelectorAll(".cm-editor").length }))
  return { heapMB: +(p.heap / 1048576).toFixed(1), nodes: c.nodes, docs: c.documents, listeners: c.jsEventListeners, live: p.live, iframes: p.iframes, canvases: p.canvases, intervals: p.intervals, ws: p.ws, tabs: p.tabs, editors: p.editors, where: p.where }
}
const files = (dir, ext) => fs.readdirSync(path.join(VAULT, dir)).filter((f) => f.endsWith(ext)).sort().map((f) => `${dir}/${f}`)
const fileHash = (f) => `#file/${encodeURIComponent(f)}`
const notes = files("Notes", ".md"), people = files("People", ".md")
const KINDS = {
  notes: (i) => fileHash(notes[(i * 7) % notes.length]),
  people: (i) => fileHash(people[(i * 5) % people.length]),
  pdf: (i) => fileHash(`Media/Paper ${i % 6}.pdf`),
  pictures: (i) => fileHash(`Media/Picture ${i % 6}.png`),
  canvas: () => fileHash("Projects/Lighthouse/Launch plan.canvas"),
  base: () => fileHash("Notes/Books/Reading list.base"),
  csv: () => fileHash("Finance/Transactions.csv"),
  graph: () => "#view/graph",
  terminal: (i) => `#view/terminal%2Fsoak${i}`,
  newtab: () => null,
}
const kinds = opt("kinds", Object.keys(KINDS).join(",")).split(",")
async function cycle(kind, n) {
  for (let i = 0; i < n; i++) {
    await command("tab:new"); const h = KINDS[kind](i); if (h) await go(h)
    await wait(kind === "terminal" || kind === "pdf" || kind === "graph" ? 2500 : 1200)
    if (kind === "terminal") { await fetch(`${B}api/terminals/soak${i}/send`, { method: "POST", headers: CLI, body: JSON.stringify({ text: "seq 1 2000", enter: true }) }).catch(() => {}); await wait(1500) }
    if (i === 0) console.log("  shown", kind, JSON.stringify(await page.evaluate(() => ({ hash: location.hash.slice(0, 40), editors: document.querySelectorAll(".cm-editor").length, canvases: document.querySelectorAll("canvas").length, iframes: document.querySelectorAll("iframe").length, imgs: document.querySelectorAll("[data-pane] img").length, term: document.querySelectorAll("[data-term]").length, tabs: document.querySelectorAll("[role=tab]").length }))))
    await command("tab:close")
    if (kind === "terminal") await fetch(`${B}api/terminals/soak${i}`, { method: "DELETE", headers: CLI }).catch(() => {})
  }
  await wait(1500)
}
const snap = async (file) => { const chunks = []; const on = (m) => chunks.push(m.chunk); cdp.on("HeapProfiler.addHeapSnapshotChunk", on); await cdp.send("HeapProfiler.collectGarbage"); await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false }); cdp.off("HeapProfiler.addHeapSnapshotChunk", on); fs.writeFileSync(file, chunks.join("")) }
const rows = []
const base = await measure(); rows.push({ kind: "start", ...base }); console.log("start", JSON.stringify({ ...base, where: undefined }))
for (const kind of kinds) {
  await cycle(kind, 2) // warm: lazy chunks, caches
  const a = await measure()
  if (SNAP === kind) await snap(`${OUT || "snap"}-a.heapsnapshot`)
  await cycle(kind, N)
  const b = await measure()
  if (SNAP === kind) await snap(`${OUT || "snap"}-b.heapsnapshot`)
  const per = (k) => +((b[k] - a[k]) / N).toFixed(2)
  const row = { kind, heapMB: b.heapMB, perTab: { heapKB: Math.round((b.heapMB - a.heapMB) * 1024 / N), nodes: per("nodes"), listeners: per("listeners"), docs: per("docs"), intervals: per("intervals"), ws: per("ws") }, now: { nodes: b.nodes, live: b.live, listeners: b.listeners, docs: b.docs, iframes: b.iframes, canvases: b.canvases, intervals: b.intervals, ws: b.ws, tabs: b.tabs, editors: b.editors }, newIntervals: b.where.filter((w) => !a.where.includes(w)) }
  rows.push(row); console.log(JSON.stringify(row))
}
if (errors.length) console.log("page errors:", [...new Set(errors)].slice(0, 10))
if (OUT) fs.writeFileSync(`${OUT}.json`, JSON.stringify(rows, null, 1))
await browser.close()
