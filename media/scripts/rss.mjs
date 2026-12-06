// Renderer and GPU process memory as tabs of a kind open, stay and close. node rss.mjs <base> <vault> <kind> [--n 6]
import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process"
import { chromium } from "playwright-core"
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d }
const [B, VAULT, KIND] = argv, N = Number(opt("n", "6")), wait = (ms) => new Promise((r) => setTimeout(r, ms))
const CLI = { "Content-Type": "application/json", "X-Vaultite-Client": "cli" }
const op = async (id, params = {}) => { const r = await fetch(`${B}api/ops/${id}`, { method: "POST", headers: CLI, body: JSON.stringify(params) }); return r.json() }
const dir = fs.mkdtempSync("/tmp/claude-0/s/240498174292/scratchpad/prof-")
const ctx = await chromium.launchPersistentContext(dir, { executablePath: process.env.VAULTITE_CHROME, viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", args: ["--js-flags=--expose-gc", "--enable-precise-memory-info", "--mute-audio", "--enable-unsafe-swiftshader"] })
const page = ctx.pages()[0] ?? await ctx.newPage()
await page.goto(B); await page.waitForSelector("[role=tree]", { timeout: 60000 }); await wait(3000)
const cdp = await ctx.newCDPSession(page)
function procs() {
  const out = { renderer: 0, gpu: 0, other: 0 }
  for (const l of execFileSync("ps", ["-Aww", "-o", "rss=,command="], { encoding: "utf8" }).split("\n")) {
    if (!l.includes(dir)) continue; const rss = Number(l.trim().split(/\s+/)[0]) / 1024; const t = /--type=([\w-]+)/.exec(l)?.[1]
    out[t === "renderer" ? "renderer" : t === "gpu-process" ? "gpu" : "other"] += rss }
  return out
}
async function m(label) {
  for (let i = 0; i < 3; i++) { await cdp.send("HeapProfiler.collectGarbage"); await wait(400) }
  const p = procs(), c = await cdp.send("Memory.getDOMCounters"), h = await page.evaluate(() => performance.memory.usedJSHeapSize)
  console.log(label.padEnd(28), `renderer ${p.renderer.toFixed(0)} MB  gpu ${p.gpu.toFixed(0)} MB  others ${p.other.toFixed(0)} MB  heap ${(h / 1048576).toFixed(1)} MB  nodes ${c.nodes}  docs ${c.documents}`)
}
const command = (id) => op("ui.command", { id }).then(() => wait(300))
const go = (h) => page.evaluate((h) => { location.hash = h }, h)
const fh = (f) => `#file/${encodeURIComponent(f)}`
const KINDS = { pictures: (i) => fh(`Media/Picture ${i % 6}.png`), pdf: (i) => fh(`Media/Paper ${i % 6}.pdf`), terminal: (i) => `#view/terminal%2Frss${i}`, graph: () => "#view/graph", canvas: () => fh("Projects/Lighthouse/Launch plan.canvas"), csv: () => fh("Finance/Transactions.csv"),
  notes: (i) => fh(`Notes/${fs.readdirSync(path.join(VAULT, "Notes")).filter((f) => f.endsWith(".md")).sort()[i * 7]}`) }
await m("start")
for (let i = 0; i < N; i++) {
  await command("tab:new"); await go(KINDS[KIND](i)); await wait(2500)
  if (KIND === "terminal") { await fetch(`${B}api/terminals/rss${i}/send`, { method: "POST", headers: CLI, body: JSON.stringify({ text: `for i in $(seq 1 ${opt("lines", "30000")}); do echo "line $i of the soak output, long enough to fill most of a wide terminal row with text and colours"; done`, enter: true }) }); await wait(Number(opt("settle", "9000"))) }
}
await m(`${N} ${KIND} tabs open`)
await wait(20000); await m("20 s later")
for (let i = 0; i < N; i++) { await command("tab:close"); if (KIND === "terminal") await fetch(`${B}api/terminals/rss${i}`, { method: "DELETE", headers: CLI }).catch(() => {}) }
await wait(3000); await m("all closed")
await ctx.close(); fs.rmSync(dir, { recursive: true, force: true })
