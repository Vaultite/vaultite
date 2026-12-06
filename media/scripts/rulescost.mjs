// What a note open costs at the start and after many opens. node rulescost.mjs <base> <vault> [opens]
import fs from "node:fs"; import path from "node:path"; import { chromium } from "playwright-core"
const [B, VAULT, OPENS = "600"] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await chromium.launch({ executablePath: process.env.VAULTITE_CHROME, args: ["--mute-audio", "--js-flags=--expose-gc", "--enable-precise-memory-info"] })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" })).newPage()
await page.goto(B); await page.waitForSelector("[role=tree]", { timeout: 60000 }); await wait(3000)
const cdp = await page.context().newCDPSession(page); await cdp.send("Performance.enable")
const notes = fs.readdirSync(path.join(VAULT, "Notes")).filter((f) => f.endsWith(".md")).sort().map((f) => `Notes/${f}`)
const go = (i) => page.evaluate((h) => { location.hash = h }, `#file/${encodeURIComponent(notes[i % notes.length])}`)
const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]))
const rules = () => page.evaluate(() => [...document.styleSheets].reduce((n, s) => { try { return n + s.cssRules.length } catch { return n } }, 0))
async function cost(label) {
  for (let i = 0; i < 6; i++) { await go(i); await wait(500) } // warm
  const a = await metrics(); for (let i = 0; i < 20; i++) { await go(i + 6); await wait(500) } const b = await metrics()
  const d = (k) => +((b[k] - a[k]) * 1000 / 20).toFixed(2)
  await cdp.send("HeapProfiler.collectGarbage"); const c = await cdp.send("Memory.getDOMCounters")
  console.log(label.padEnd(22), JSON.stringify({ rules: await rules(), perOpenMs: { task: d("TaskDuration"), script: d("ScriptDuration"), style: d("RecalcStyleDuration"), layout: d("LayoutDuration") }, heapMB: +((await page.evaluate(() => performance.memory.usedJSHeapSize)) / 1048576).toFixed(1), nodes: c.nodes, listeners: c.jsEventListeners }))
}
await cost("at the start")
for (let i = 0; i < Number(OPENS); i++) { await go(i * 7); await wait(220) }
await cost(`after ${OPENS} more opens`)
await browser.close()
