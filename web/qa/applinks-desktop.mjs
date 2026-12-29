// oxlint-disable-next-line vaultite/comment-lines -- lib/qa.mjs reads the usage from here
//   node web/qa/applinks-desktop.mjs <vault copy> (writes App links.md in it)
import { _electron } from "playwright-core"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { app as appOf } from "./lib/app.mjs"
import { ROOT, qa, until } from "./lib/qa.mjs"

const { args: [VAULT], check, watch, done } = await qa(import.meta.url, { chrome: false })
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "vau-applinks-"))
fs.writeFileSync(path.join(VAULT, "App links.md"), "# App links\n\nBelow are links.\n\n[Example one](exampleapp://session/1)\n\n[Example two](exampleapp://session/2)\n\n[Other app](otherapp://x)\n")

let app, win, uis
async function launch() {
  app = await _electron.launch({ executablePath: path.join(ROOT, "node_modules/.bin/electron"), args: [ROOT, "--vault", VAULT],
    env: { ...process.env, VAULTITE_QUIET: process.env.SHOW ? "" : "1", VAULTITE_USER_DATA: path.join(TMP, "userData"), VAULTITE_LOCAL: path.join(TMP, "local") } })
  win = await app.firstWindow()
  uis = appOf(win)
  watch(win, { console: true })
  await win.waitForSelector("[role=tree]", { timeout: 60000 })
  await app.evaluate(({ BaseWindow, dialog, shell }) => {
    BaseWindow.getAllWindows()[0].setSize(1400, 900)
    globalThis.__asked = []; globalThis.__opened = []; globalThis.__say = { response: 1, checkboxChecked: false }
    dialog.showMessageBox = async (...a) => { globalThis.__asked.push(a.at(-1)); return globalThis.__say }
    shell.openExternal = async (url) => { globalThis.__opened.push(url) }
  })
  await note()
}
const note = async () => {
  await win.evaluate(() => { location.hash = "#file/App%20links.md" })
  await win.locator("[data-url]:visible", { hasText: "Example one" }).first().waitFor({ timeout: 20000 })
  await win.locator(".cm-line:visible", { hasText: "Below are links." }).first().click()
  await uis.idle()
}
async function click(text, response = 1, checkboxChecked = false) {
  await app.evaluate((_e, say) => { globalThis.__asked = []; globalThis.__opened = []; globalThis.__say = say }, { response, checkboxChecked })
  await win.locator("[data-url]:visible", { hasText: text }).first().click()
  const got = () => app.evaluate(() => ({ asked: globalThis.__asked, opened: globalThis.__opened }))
  await until(async () => { const g = await got(); return g.asked.length + g.opened.length > 0 }, 3000)
  return got()
}

await launch()
let r = await click("Example one", 1, true)
check("asked first, with the box unticked; Cancel opens nothing", r.asked.length === 1 && r.opened.length === 0 &&
  r.asked[0].checkboxLabel === "Always open exampleapp: links" && r.asked[0].checkboxChecked === false && r.asked[0].defaultId === 1, r)
r = await click("Example one", 0)
check("Cancel with the box ticked kept nothing: asked again, and Open opens it", r.asked.length === 1 && r.opened[0] === "exampleapp://session/1", r)
r = await click("Example one", 0, true)
check("Open without the box kept nothing either", r.asked.length === 1 && r.opened.length === 1, r)
r = await click("Example two")
check("ticked with Open: that app's other links open unasked", r.asked.length === 0 && r.opened[0] === "exampleapp://session/2", r)
r = await click("Other app")
check("another app's link still asks", r.asked.length === 1 && r.opened.length === 0, r)

await app.close()
await launch()
r = await click("Example one")
check("kept over a relaunch", r.asked.length === 0 && r.opened.length === 1, r)

const list = () => win.evaluate(() => window.vaultite.web.engine("permissions:list"))
const rows = await list()
check("listed with the sites' permissions", rows.length === 1 && rows[0].kind === "openExternal:exampleapp" && rows[0].choice === "allow", rows)
await win.evaluate(() => { location.hash = "#settings/plugin-settings/web-viewer" })
const row = win.locator('[data-web-permission=". openExternal:exampleapp"]')
const shown = await row.waitFor({ timeout: 15000 }).then(() => true, () => false)
check("Settings names it", shown && (await row.innerText()).includes("Links in your notes"), shown ? await row.innerText() : await win.locator("body").innerText())
if (shown) {
  await row.scrollIntoViewIfNeeded()
  await win.screenshot({ path: process.env.SHOT || path.join(TMP, "settings.png") })
  await row.getByText("Ask", { exact: true }).click()
  await until(async () => !(await list()).length, 3000)
  await note()
  r = await click("Example one")
  check("set back to Ask there: asked again", r.asked.length === 1 && r.opened.length === 0, r)
}
await app.close()
if (!process.env.KEEP) fs.rmSync(TMP, { recursive: true, force: true })
await done()
