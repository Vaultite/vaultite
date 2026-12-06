// Repeated interactions: what each cycle leaves (heap, DOM nodes, listeners). node flows.mjs <base> <vault> [--n 15] [--only a,b] [--snap flow]
import fs from "node:fs"; import path from "node:path"
import { chromium } from "playwright-core"
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d }
const B = argv[0], VAULT = argv[1], N = Number(opt("n", "15")), ONLY = opt("only", ""), SNAP = opt("snap", ""), wait = (ms) => new Promise((r) => setTimeout(r, ms))
const CLI = { "Content-Type": "application/json", "X-Vaultite-Client": "cli" }
const op = async (id, params = {}) => { const r = await fetch(`${B}api/ops/${id}`, { method: "POST", headers: CLI, body: JSON.stringify(params) }); const b = await r.json(); if (!r.ok) throw new Error(`${id}: ${b.error ?? r.status}`); return b }
const browser = await chromium.launch({ executablePath: process.env.VAULTITE_CHROME, args: ["--js-flags=--expose-gc", "--enable-precise-memory-info", "--mute-audio", "--enable-unsafe-swiftshader"] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" })
const page = await ctx.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)))
await page.addInitScript(() => { const live = new Map(); const [si, ci] = [setInterval, clearInterval]
  window.setInterval = (fn, ms, ...a) => { const id = si(fn, ms, ...a); live.set(id, `${ms}ms ${(new Error().stack ?? "").split("\n").slice(2, 4).map((s) => s.trim().replace(/https?:\/\/[^/]+\/assets\//, "")).join(" < ")}`); return id }
  window.clearInterval = (id) => { live.delete(id); ci(id) }; window.__iv = () => [...live.values()] })
await page.goto(B); await page.waitForSelector("[role=tree]", { timeout: 60000 }); await wait(4000)
const cdp = await ctx.newCDPSession(page)
const command = (id, w = 350) => op("ui.command", { id }).then(() => wait(w), (e) => console.error(`command ${id}: ${e.message}`))
const go = (h) => page.evaluate((h) => { location.hash = h }, h)
const fh = (f) => `#file/${encodeURIComponent(f)}`
const notes = fs.readdirSync(path.join(VAULT, "Notes")).filter((f) => f.endsWith(".md")).sort().map((f) => `Notes/${f}`)
async function measure() { for (let i = 0; i < 3; i++) { await cdp.send("HeapProfiler.collectGarbage"); await wait(300) }
  const c = await cdp.send("Memory.getDOMCounters"); return { heap: await page.evaluate(() => performance.memory.usedJSHeapSize), nodes: c.nodes, listeners: c.jsEventListeners, iv: await page.evaluate(() => window.__iv()) } }
const snap = async (file) => { const chunks = []; const on = (m) => chunks.push(m.chunk); cdp.on("HeapProfiler.addHeapSnapshotChunk", on); await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false }); cdp.off("HeapProfiler.addHeapSnapshotChunk", on); fs.writeFileSync(file, chunks.join("")) }
const esc = () => page.keyboard.press("Escape")
const FLOWS = {
  "switch between 2 notes in one tab": async (i) => { await go(fh(notes[i % 2])); await wait(500) },
  "open a new note in the same tab": async (i) => { await go(fh(notes[(i * 3) % notes.length])); await wait(600) },
  "type 40 keys in a note": async () => { const ed = page.locator("[data-pane] .cm-content:visible").first(); if (!(await ed.count())) return; await ed.click({ timeout: 3000 }).catch(() => {}); for (let k = 0; k < 40; k++) await page.keyboard.type("a"); await wait(1200) },
  "palette open, type, close": async () => { await command("palette:open"); await page.keyboard.type("spl"); await wait(200); await esc(); await wait(200) },
  "switcher open, type, close": async () => { await command("switcher:open"); await page.keyboard.type("light"); await wait(250); await esc(); await wait(200) },
  "settings sheet open, close": async () => { await command("settings", 600); await esc(); await wait(300) },
  "sidebar hide, show": async () => { await command("sidebar:toggle"); await command("sidebar:toggle") },
  "split right, close split": async () => { await command("split:right", 500); await command("split:close", 400) },
  "zoom in, reset": async () => { await command("zoom:in"); await command("zoom:reset") },
  "view toggle (read/edit)": async () => { await command("view:toggle"); await command("view:toggle") },
  "picture: open viewer, close": async (i) => { if (i === 0) { await go(fh("Media/Picture 1.png")); await wait(1500) } await command("viewer:zoom-in"); await command("viewer:fit") },
  "an agent writes 5 notes (live update)": async (i) => { for (let k = 0; k < 5; k++) fs.appendFileSync(path.join(VAULT, notes[(i * 5 + k) % notes.length]), `\nAgent line ${i}.${k}\n`); fs.writeFileSync(path.join(VAULT, "Agent", `Run ${i % 20}.md`), `---\ntype: note\n---\n\nrun ${i} ${Date.now()}\n`); await wait(2500) },
  "socket drops, comes back": async () => { await ctx.setOffline(true); await wait(1500); await ctx.setOffline(false); await wait(4000) },
  "hover 6 links (hover cards)": async () => { const links = page.locator("[data-pane] .cm-content a, [data-pane] .cm-content [data-link]"); const n = Math.min(6, await links.count()); for (let k = 0; k < n; k++) { await links.nth(k).hover({ timeout: 2000 }).catch(() => {}); await wait(450) } await page.mouse.move(5, 5); await wait(300) },
}
fs.mkdirSync(path.join(VAULT, "Agent"), { recursive: true })
await go(fh(notes[0])); await wait(1500)
for (const [name, run] of Object.entries(FLOWS)) {
  if (ONLY && !ONLY.split(",").some((o) => name.includes(o))) continue
  if (name.startsWith("hover") || name.startsWith("type") || name.startsWith("view")) { await go(fh(notes[5])); await wait(1200) }
  for (let i = 0; i < 3; i++) await run(i)
  const a = await measure(); if (SNAP && name.includes(SNAP)) await snap("flow-a.heapsnapshot")
  for (let i = 0; i < N; i++) await run(i + 3)
  await wait(1500); const b = await measure(); if (SNAP && name.includes(SNAP)) await snap("flow-b.heapsnapshot")
  const fresh = b.iv.filter((w) => !a.iv.includes(w))
  console.log(`${name.padEnd(40)} per cycle: heap ${String(Math.round((b.heap - a.heap) / 1024 / N)).padStart(5)} KB  nodes ${((b.nodes - a.nodes) / N).toFixed(1).padStart(6)}  listeners ${((b.listeners - a.listeners) / N).toFixed(1).padStart(6)}  intervals ${b.iv.length - a.iv.length}${fresh.length ? "  " + fresh[0].slice(0, 120) : ""}`)
}
if (errors.length) console.log("page errors:", [...new Set(errors)].slice(0, 8))
await browser.close()
