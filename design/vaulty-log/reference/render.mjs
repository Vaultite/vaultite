// Renders the mocks to ../mocks/*.png at 2x with the repo's Playwright Chromium, headless, muted, from file:// (no server).
// node design/vaulty-log/reference/render.mjs [name...]
import { createRequire } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"
import path from "node:path"
const here = path.dirname(fileURLToPath(import.meta.url))
const { chromium } = createRequire(path.join(here, "../../../package.json"))("playwright-core")
const out = (n) => path.join(here, "../mocks", `${n}.png`)
const url = (f, q = "") => `${pathToFileURL(path.join(here, f)).href}${q ? `?${q}` : ""}`

const SHOTS = [
  ["1-panel-busy-gruvbox-dark", "panel.html", "day=busy", 1180, 1060],
  ["1-panel-busy-light", "panel.html", "day=busy&scheme=default&theme=light", 1180, 1060],
  ["2-panel-quiet-gruvbox-dark", "panel.html", "day=quiet", 1180, 800],
  ["2-panel-empty-gruvbox-dark", "panel.html", "day=empty", 1180, 800],
  ["3-hover-states-gruvbox-dark", "hover.html", "", 1240, 820],
  ["4-page-gruvbox-dark", "page.html", "", 1280, 900],
  ["4-page-light", "page.html", "scheme=default&theme=light&menu=1", 1280, 900],
  ["5-phone-gruvbox-dark", "phone.html", "", 860, 900],
  ["0-before-after-gruvbox-dark", "before-after.html", "", 760, 1000],
]

const only = process.argv.slice(2)
const browser = await chromium.launch({ headless: true, args: ["--mute-audio", "--hide-scrollbars"] })
try {
  for (const [name, file, q, w, h] of SHOTS) {
    if (only.length && !only.some((o) => name.includes(o))) continue
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 })
    await page.goto(url(file, q))
    await page.waitForTimeout(150)
    await page.screenshot({ path: out(name) })
    await page.close()
    console.log(name)
  }
} finally {
  await browser.close()
}
