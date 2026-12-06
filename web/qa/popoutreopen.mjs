// Pop-outs keep their tabs over a reload and a relaunch (web core/workspace.ts): node web/qa/popoutreopen.mjs <vault copy>
import { _electron } from "playwright-core"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { command, desktopApp, qa, until } from "./lib/qa.mjs"

const { args: [VAULT], check, done } = await qa(import.meta.url, { chrome: false })
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "vau-popout-"))
const DESKTOP = await desktopApp()
const launch = () => _electron.launch({
  executablePath: DESKTOP.executablePath, args: [...DESKTOP.args, "--vault", VAULT],
  env: { ...process.env, ...DESKTOP.env, VAULTITE_QUIET: process.env.SHOW ? "" : "1", VAULTITE_USER_DATA: path.join(TMP, "userData"), VAULTITE_LOCAL: path.join(TMP, "local") },
})
const popouts = (app) => app.windows().filter((w) => w.url().includes("?popout="))
const mainOf = (app) => app.windows().find((w) => w.url().startsWith("http") && !w.url().includes("?popout="))
const saved = (w) => w.evaluate(() => JSON.parse(localStorage.getItem("vaultite.tabs") ?? "null"))
const note = fs.readdirSync(path.join(VAULT, "Notes")).find((f) => f.endsWith(".md"))
const showNote = async (w) => {
  await w.evaluate((f) => { location.hash = `#file/${encodeURIComponent(f)}` }, `Notes/${note}`)
  return until(() => w.locator("[role=tablist] [role=tab][aria-selected=true]", { hasText: note.replace(/\.md$/, "") }).count(), 10000)
}
const trackedByMain = (w) => w.evaluate(() => window.vaultiteWindows?.().length ?? 0)

let app = await launch()
let win = await app.firstWindow()
await win.waitForSelector("[role=tree]", { timeout: 60000 })
await showNote(win)
await command(win, "Move current tab to new window")
check("the tab moves to a pop-out", await until(() => popouts(app).length === 1, 10000), app.windows().map((w) => w.url()))
const id = new URL(popouts(app)[0].url()).searchParams.get("popout")
check("the workspace keeps the pop-out's tabs", await until(async () => (await saved(win))?.windows?.some((x) => x.id === id), 5000))

await win.reload()
await win.waitForSelector("[role=tree]", { timeout: 30000 })
check("after the main window reloads, it finds its pop-out again, still open once", await until(async () => (await trackedByMain(win)) === 1, 10000) &&
  popouts(app).length === 1, app.windows().map((w) => w.url()))
await popouts(app)[0].close()
check("closing that pop-out after the reload gives its tab back to the closed tabs, out of the workspace",
  await until(async () => !(await saved(win))?.windows?.some((x) => x.id === id), 5000), (await saved(win))?.windows)

await showNote(win)
await command(win, "Move current tab to new window")
check("the tab moves to a pop-out again", await until(() => popouts(app).length === 1, 10000))
await app.close()
app = await launch()
win = await app.firstWindow()
await until(() => mainOf(app), 30000)
win = mainOf(app)
await win.waitForSelector("[role=tree]", { timeout: 60000 })
check("after a relaunch, the pop-out opens again with its tab", await until(async () => popouts(app).length === 1 && (await trackedByMain(win)) === 1, 15000),
  { windows: app.windows().map((w) => w.url()), saved: (await saved(win))?.windows })
await app.close()
fs.rmSync(TMP, { recursive: true, force: true })
done()
