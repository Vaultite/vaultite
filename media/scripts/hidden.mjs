// Renderer and GPU memory of hidden terminals, and the time to show one again. node hidden.mjs <base> [--n 6] [--lines 30000]
import fs from "node:fs"; import { execFileSync } from "node:child_process"
import { chromium } from "playwright-core"
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d }
const B = argv[0], N = Number(opt("n", "6")), LINES = opt("lines", "30000"), wait = (ms) => new Promise((r) => setTimeout(r, ms))
const CLI = { "Content-Type": "application/json", "X-Vaultite-Client": "cli" }
const op = async (id, params = {}) => (await fetch(`${B}api/ops/${id}`, { method: "POST", headers: CLI, body: JSON.stringify(params) })).json()
const dir = fs.mkdtempSync("/tmp/claude-0/s/670837211200/scratchpad/prof-")
const ctx = await chromium.launchPersistentContext(dir, { executablePath: process.env.VAULTITE_CHROME, viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", args: ["--js-flags=--expose-gc", "--enable-precise-memory-info", "--mute-audio", "--enable-unsafe-swiftshader", "--no-sandbox"] }).catch(() => chromium.launchPersistentContext(dir, { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", args: ["--js-flags=--expose-gc", "--enable-precise-memory-info", "--mute-audio", "--enable-unsafe-swiftshader"] }))
const page = ctx.pages()[0] ?? await ctx.newPage()
await page.goto(B); await page.waitForSelector("[role=tree]", { timeout: 60000 }); await wait(3000)
const cdp = await ctx.newCDPSession(page)
function procs() {
  const out = { renderer: 0, gpu: 0 }
  for (const l of execFileSync("ps", ["-Aww", "-o", "rss=,command="], { encoding: "utf8" }).split("\n")) {
    if (!l.includes(dir)) continue; const rss = Number(l.trim().split(/\s+/)[0]) / 1024; const t = /--type=([\w-]+)/.exec(l)?.[1]
    if (t === "renderer") out.renderer += rss; else if (t === "gpu-process") out.gpu += rss }
  return out
}
const result = {}
async function m(label) {
  for (let i = 0; i < 3; i++) { await cdp.send("HeapProfiler.collectGarbage"); await wait(400) }
  const p = procs(), r = await page.evaluate(() => ({ gl: document.querySelectorAll("[data-term-renderer=webgl]").length, c2d: document.querySelectorAll("[data-term-renderer=canvas]").length, none: document.querySelectorAll("[data-term-renderer=none]").length, heap: performance.memory.usedJSHeapSize / 1048576 }))
  result[label] = { renderer: Math.round(p.renderer), gpu: Math.round(p.gpu), ...r, heap: Math.round(r.heap * 10) / 10 }
  console.log(label.padEnd(30), JSON.stringify(result[label]))
}
const command = (id) => op("ui.command", { id }).then(() => wait(300))
await m("start")
const ids = []
for (let i = 0; i < N; i++) {
  const id = `hid${Date.now() % 100000}x${i}`; ids.push(id)
  await command("tab:new"); await page.evaluate((h) => { location.hash = h }, `#view/terminal%2F${id}`); await wait(2500)
  if (i === 0) await m("1 terminal, empty")
  await fetch(`${B}api/terminals/${id}/send`, { method: "POST", headers: CLI, body: JSON.stringify({ text: `for i in $(seq 1 ${LINES}); do echo "line $i of the soak output, long enough to fill most of a wide terminal row with text and colours"; done`, enter: true }) })
  await wait(Number(opt("settle", "9000")))
  if (i === 0) await m("1 terminal, shown")
}
await m(`${N} terminals, ${N - 1} hidden`)
await wait(10000); await m("10 s later")
const times = []
for (let i = 0; i < 24; i++) {
  const tabs = page.locator("[data-tab-bar] [data-tab-id]"), count = await tabs.count()
  const done = page.evaluate(() => new Promise((resolve) => {
    const shownNow = () => [...document.querySelectorAll("[data-terminal]")].find((e) => e.offsetParent)?.getAttribute("data-terminal")
    const was = shownNow()
    addEventListener("pointerdown", () => {
      const t0 = performance.now()
      const step = () => { const now = shownNow(); if (now && now !== was) return requestAnimationFrame(() => resolve(performance.now() - t0)); requestAnimationFrame(step) }
      step()
    }, { capture: true, once: true })
  }))
  await tabs.nth(count - 1 - ((i + 1) % N)).click()
  const ms = await done
  if (i >= 4) times.push(ms)
  await wait(400)
}
times.sort((a, b) => a - b)
result.show = { median: +times[times.length >> 1].toFixed(1), p90: +times[Math.floor(times.length * 0.9)].toFixed(1), max: +times.at(-1).toFixed(1), n: times.length }
console.log("time to show a hidden one", JSON.stringify(result.show))
await m("after 24 switches")
for (const id of ids) { await command("tab:close"); await op("terminal.end", { id }).catch(() => {}) }
await wait(3000); await m("all closed")
if (opt("out")) fs.writeFileSync(opt("out"), JSON.stringify(result, null, 1))
await ctx.close(); fs.rmSync(dir, { recursive: true, force: true })
