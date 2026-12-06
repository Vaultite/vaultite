import fs from "node:fs"; import path from "node:path"; import { chromium } from "playwright-core"
const [B, VAULT] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await chromium.launch({ executablePath: process.env.VAULTITE_CHROME, args: ["--mute-audio"] })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" })).newPage()
await page.goto(B); await page.waitForSelector("[role=tree]", { timeout: 60000 }); await wait(3000)
const notes = fs.readdirSync(path.join(VAULT, "Notes")).filter((f) => f.endsWith(".md")).sort().map((f) => `Notes/${f}`)
const count = () => page.evaluate(() => { const sheets = [...document.adoptedStyleSheets, ...document.styleSheets]; const per = sheets.map((s) => { try { return s.cssRules.length } catch { return 0 } }); return { adopted: document.adoptedStyleSheets.length, sheets: document.styleSheets.length, rules: per.reduce((a, b) => a + b, 0), adoptedRules: document.adoptedStyleSheets.map((s) => s.cssRules.length), styleTags: document.querySelectorAll("style").length } })
console.log("start", JSON.stringify(await count()))
for (let i = 0; i < 40; i++) { await page.evaluate((h) => { location.hash = h }, `#file/${encodeURIComponent(notes[i % 2 ? (i * 3) % notes.length : 0])}`); await wait(450); if (i % 10 === 9) console.log(i + 1, JSON.stringify(await count())) }
const last = await page.evaluate(() => { const s = document.adoptedStyleSheets[0]; return s ? [...s.cssRules].slice(0, 6).map((r) => r.cssText.slice(0, 110)) : [] })
console.log(last.join("\n"))
await browser.close()
