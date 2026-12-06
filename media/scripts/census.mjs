// Which components render, by name, per key / outside change / tab switch with N tabs open (an unminified build). node census.mjs <base> <vault> [tabs]
import fs from "node:fs"; import path from "node:path"; import { chromium } from "playwright-core"
const [B, VAULT, TABS = "40"] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms))
const CLI = { "Content-Type": "application/json", "X-Vaultite-Client": "cli" }
const op = async (id, params = {}) => (await fetch(`${B}api/ops/${id}`, { method: "POST", headers: CLI, body: JSON.stringify(params) })).json()
const browser = await chromium.launch({ executablePath: process.env.VAULTITE_CHROME, args: ["--mute-audio"] })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" })).newPage()
await page.addInitScript(() => { const P = window.__counts = { commits: 0, rendered: 0, byName: {} }; const COMP = new Set([0, 1, 11, 14, 15])
  const nameOf = (f) => { const t = f.type; return (t && (t.displayName || t.name || t.type?.displayName || t.type?.name || t.render?.name)) || "anonymous" }
  const count = (f) => { P.rendered++; const n = nameOf(f); P.byName[n] = (P.byName[n] || 0) + 1 }
  const mount = (f) => { for (let c = f; c; c = c.sibling) { if (COMP.has(c.tag)) count(c); if (c.child) mount(c.child) } }
  const walk = (f) => { for (let c = f.child; c; c = c.sibling) { const a = c.alternate; if (!a) { if (COMP.has(c.tag)) count(c); if (c.child) mount(c.child); continue } if (COMP.has(c.tag) && (c.flags & 1)) count(c); if (c.child !== a.child) walk(c) } }
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, isDisabled: false, renderers: new Map(), inject() { return 1 }, checkDCE() {}, onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
    onCommitFiberRoot(_i, root) { P.commits++; try { const cur = root.current; if (!cur.alternate) mount(cur.child); else if (cur.child !== cur.alternate.child) walk(cur) } catch {} } } })
await page.goto(B); await page.waitForSelector("[role=tree]", { timeout: 60000 }); await wait(3000)
const notes = fs.readdirSync(path.join(VAULT, "Notes")).filter((f) => f.endsWith(".md")).sort().map((f) => `Notes/${f}`)
const command = (id, w = 300) => op("ui.command", { id }).then(() => wait(w))
for (let i = 1; i < Number(TABS); i++) { await command("tab:new", 150); await page.evaluate((h) => { location.hash = h }, `#file/${encodeURIComponent(notes[(i * 7) % notes.length])}`); await wait(350) }
await wait(2000)
const reset = () => page.evaluate(() => Object.assign(window.__counts, { commits: 0, rendered: 0, byName: {} }))
const read = async (label, n) => { const c = await page.evaluate(() => window.__counts); console.log(`\n${label}: ${(c.rendered / n).toFixed(1)} rendered, ${(c.commits / n).toFixed(1)} commits each\n  ` + Object.entries(c.byName).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${(v / n).toFixed(1)}`).join(", ")) }
await page.locator("[data-pane] .cm-content:visible").first().click(); await wait(500)
await page.keyboard.type("warm up"); await wait(2500)
await reset(); await page.keyboard.type("abcdefghij", { delay: 150 }); await wait(300); await read("a key typed", 10)
await wait(2500); await reset(); for (let i = 0; i < 3; i++) { fs.appendFileSync(path.join(VAULT, notes[3]), `\nline ${Date.now()}\n`); await wait(2500) } await read("outside change", 3)
await reset(); for (let i = 0; i < 4; i++) await command("tab:previous", 600); await read("switch tab", 4)
await reset(); for (let i = 0; i < 3; i++) { await command("tab:new", 600); await command("tab:close", 600) } await read("new tab + close", 3)
await browser.close()
