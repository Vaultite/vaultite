// Common interactions with few and many tabs open: ms of main-thread work each. node manytabs.mjs <base> <vault> [--sizes 5,40,120]
import fs from "node:fs"; import path from "node:path"; import { chromium } from "playwright-core"
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d }
const [B, VAULT] = argv, SIZES = opt("sizes", "5,40,120").split(",").map(Number), wait = (ms) => new Promise((r) => setTimeout(r, ms))
const CLI = { "Content-Type": "application/json", "X-Vaultite-Client": "cli" }
const op = async (id, params = {}) => { const r = await fetch(`${B}api/ops/${id}`, { method: "POST", headers: CLI, body: JSON.stringify(params) }); return r.json() }
const browser = await chromium.launch({ executablePath: process.env.VAULTITE_CHROME, args: ["--mute-audio", "--js-flags=--expose-gc", "--enable-precise-memory-info"] })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" })).newPage()
await page.addInitScript(() => { const P = window.__counts = { commits: 0, rendered: 0 }; const COMP = new Set([0, 1, 11, 14, 15])
  const mount = (f) => { for (let c = f; c; c = c.sibling) { if (COMP.has(c.tag)) P.rendered++; if (c.child) mount(c.child) } }
  const walk = (f) => { for (let c = f.child; c; c = c.sibling) { const a = c.alternate; if (!a) { if (COMP.has(c.tag)) P.rendered++; if (c.child) mount(c.child); continue } if (COMP.has(c.tag) && (c.flags & 1)) P.rendered++; if (c.child !== a.child) walk(c) } }
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, isDisabled: false, renderers: new Map(), inject() { return 1 }, checkDCE() {}, onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
    onCommitFiberRoot(_i, root) { P.commits++; try { const cur = root.current; if (!cur.alternate) mount(cur.child); else if (cur.child !== cur.alternate.child) walk(cur) } catch {} } } })
await page.goto(B); await page.waitForSelector("[role=tree]", { timeout: 60000 }); await wait(3000)
const cdp = await page.context().newCDPSession(page); await cdp.send("Performance.enable")
const notes = fs.readdirSync(path.join(VAULT, "Notes")).filter((f) => f.endsWith(".md")).sort().map((f) => `Notes/${f}`)
const command = (id, w = 300) => op("ui.command", { id }).then(() => wait(w))
const metrics = async () => ({ ...Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value])), ...(await page.evaluate(() => ({ rendered: window.__counts.rendered }))) })
async function timed(n, run) { await run(); await run(); const a = await metrics(); for (let i = 0; i < n; i++) await run(); const b = await metrics(); const d = (k, s = 1000) => +((b[k] - a[k]) * s / n).toFixed(1)
  return `task ${d("TaskDuration")} ms, script ${d("ScriptDuration")}, style ${d("RecalcStyleDuration")}, layout ${d("LayoutDuration")}, rendered ${d("rendered", 1)}` }
let open = 1
for (const size of SIZES) {
  for (; open < size; open++) { await command("tab:new", 150); await page.evaluate((h) => { location.hash = h }, `#file/${encodeURIComponent(notes[(open * 7) % notes.length])}`); await wait(350) }
  await wait(1500)
  for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage")
  const c = await cdp.send("Memory.getDOMCounters")
  console.log(`\n${size} tabs: heap ${((await page.evaluate(() => performance.memory.usedJSHeapSize)) / 1048576).toFixed(1)} MB, nodes ${c.nodes}, listeners ${c.jsEventListeners}, tabs drawn ${await page.evaluate(() => document.querySelectorAll("[data-tab-id]").length)}`)
  console.log("  switch tab     ", await timed(8, () => command("tab:previous", 500)))
  const ed = page.locator("[data-pane] .cm-content:visible").first(); await ed.click({ timeout: 5000 }).catch(() => {})
  console.log("  a key typed    ", await timed(30, async () => { await page.keyboard.type("a"); await wait(60) }))
  await wait(2500)
  console.log("  outside change ", await timed(5, async () => { fs.appendFileSync(path.join(VAULT, notes[3]), `\nline ${Date.now()}\n`); await wait(2500) }))
  console.log("  new tab + close", await timed(5, async () => { await command("tab:new", 500); await command("tab:close", 500) }))
}
await browser.close()
