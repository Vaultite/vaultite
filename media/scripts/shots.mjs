// Before/after pictures. node shots.mjs <base> <vault> <before|after> <outdir>
import fs from "node:fs"; import path from "node:path"; import { chromium, devices } from "playwright-core"
const [B, VAULT, LABEL, OUT] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms))
const CLI = { "Content-Type": "application/json", "X-Vaultite-Client": "cli" }
const op = async (id, params = {}) => (await fetch(`${B}api/ops/${id}`, { method: "POST", headers: CLI, body: JSON.stringify(params) })).json()
const command = (id, w = 250) => op("ui.command", { id }).then(() => wait(w))
fs.writeFileSync(path.join(VAULT, "Notes", "Launch tasks.md"), "---\ntype: note\n---\n\n# Launch tasks\n\n- [ ] Write the launch page for Lighthouse\n- [ ] Ask Alice Park to review the copy\n- [x] Pick the date\n\nSome words after the tasks, and a formula $e^{i\\pi} + 1 = 0$.\n")
const browser = await chromium.launch({ executablePath: process.env.VAULTITE_CHROME, args: ["--mute-audio"] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" })
const page = await ctx.newPage()
await page.goto(B); await page.waitForSelector("[role=tree]", { timeout: 60000 }); await wait(3000)
const notes = fs.readdirSync(path.join(VAULT, "Notes")).filter((f) => f.endsWith(".md")).sort().map((f) => `Notes/${f}`)
const go = (f) => page.evaluate((h) => { location.hash = h }, `#file/${encodeURIComponent(f)}`)
const shot = (name, o = {}) => page.screenshot({ path: path.join(OUT, `${name}-${LABEL}.png`), ...o })
// 40 notes opened one after another in one tab, then the tasks note: the editor's own styles and a plugin's (the Do it line)
for (let i = 0; i < 40; i++) { await go(notes[(i * 7) % notes.length]); await wait(250) }
await go("Notes/Launch tasks.md"); await wait(1500)
const line = page.locator("[data-pane] .cm-line", { hasText: "Write the launch page" }).first()
await line.hover().catch(() => {}); await wait(400)
await shot("note-after-40-opens-hovering-a-task-wide")
// 24 tabs, one of them split, a vault change arriving
for (let i = 1; i < 24; i++) { await command("tab:new", 120); await go(i === 5 ? "Media/Picture 1.png" : i === 9 ? "Finance/Transactions.csv" : notes[(i * 11) % notes.length]); await wait(300) }
await command("split:right", 600); await wait(500)
fs.appendFileSync(path.join(VAULT, notes[3]), "\nA line an agent wrote.\n"); await wait(2500)
await page.mouse.move(700, 500); await wait(300)
await shot("tab-bar-24-tabs-one-split-wide")
await shot("tab-bar-24-tabs-one-split-wide-bar-only", { clip: { x: 0, y: 0, width: 1440, height: 48 } })
const chip = page.locator("[data-tab-bar] [data-tab-id]").nth(3); await chip.hover(); await wait(1200)
await shot("tab-bar-hover-card-on-a-tab-wide", { clip: { x: 0, y: 0, width: 1440, height: 420 } })
await ctx.close()
const phone = await browser.newContext({ ...devices["iPhone 14"], reducedMotion: "reduce" })
const p2 = await phone.newPage(); await p2.goto(`${B}#file/${encodeURIComponent("Notes/Launch tasks.md")}`); await wait(4000)
await p2.screenshot({ path: path.join(OUT, `note-with-tasks-phone-${LABEL}.png`) })
await browser.close()
