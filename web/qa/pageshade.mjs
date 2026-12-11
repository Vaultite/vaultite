//   node web/qa/pageshade.mjs <vault copy>
import { _electron } from "playwright-core"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { ROOT, qa, until, uiAt } from "./lib/qa.mjs"

const { args: [VAULT], check, watch, done } = await qa(import.meta.url, { chrome: false })
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "vau-pageshade-"))

const server = http.createServer((_q, r) => {
  r.writeHead(200, { "Content-Type": "text/html" })
  r.end(`<!doctype html><title>White</title><body style="margin:0;background:#fff;height:100vh">`)
})
await new Promise((ok) => server.listen(0, "127.0.0.1", ok))
const SITE = `http://127.0.0.1:${server.address().port}`

fs.writeFileSync(path.join(VAULT, "Shade note.md"), "# Shade note\n\nBeside the page.\n")
const app = await _electron.launch({
  executablePath: path.join(ROOT, "node_modules/.bin/electron"), args: [ROOT, "--vault", VAULT, "--mute-audio"],
  env: { ...process.env, VAULTITE_QUIET: process.env.SHOW ? "" : "1", VAULTITE_USER_DATA: path.join(TMP, "userData"), VAULTITE_LOCAL: path.join(TMP, "local") },
})
const win = await app.firstWindow()
watch(win, { console: true, fail: false })
await win.waitForSelector("[role=tree]", { timeout: 60000 })
const origin = new URL(win.url()).origin
await app.evaluate(({ BaseWindow }) => { BaseWindow.getAllWindows()[0].setBounds({ x: 40, y: 40, width: 1280, height: 800 }) })
const patch = (what, o) => fetch(`${origin}/api/config/${what}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(o) })
const ui = (body) => uiAt(origin)(body)

const middleRed = () => app.evaluate(async ({ BaseWindow }) => {
  const w = BaseWindow.getAllWindows()[0]
  const v = w.contentView.children.find((x) => x.webContents && x.webContents !== w.webContents && x.getVisible() && x.getBounds().x >= 0)
  if (!v) return null
  const img = await v.webContents.capturePage(), s = img.getSize(), b = img.toBitmap()
  return b[(Math.floor(s.height / 2) * s.width + Math.floor(s.width / 2)) * 4 + 2]
})
const clear = (px) => px !== null && px >= 253
const shaded = (px) => px !== null && px < 251
const pictureRed = () => win.evaluate(async () => {
  const web = window.vaultite.web, p = (await web.list()).find((x) => x.shown)
  const jpeg = p && await web.shot(p.id)
  if (!jpeg) return null
  const bmp = await createImageBitmap(new Blob([jpeg], { type: "image/jpeg" })), c = new OffscreenCanvas(bmp.width, bmp.height), ctx = c.getContext("2d")
  ctx.drawImage(bmp, 0, 0)
  return ctx.getImageData(Math.floor(bmp.width / 2), Math.floor(bmp.height / 2), 1, 1).data[0]
})
const focusNote = () => win.locator("section[data-pane-frame]", { hasText: "Beside the page" }).first().click({ position: { x: 200, y: 300 } })
const focusPageByItsAddress = () => win.locator("section[data-pane-frame]:has([data-web-box]) input").first().click()

await patch("appearance", { dimPanes: true })
await ui({ action: "open", path: "Shade note.md", newTab: true })
await win.waitForSelector("text=Beside the page", { timeout: 15000 })
await ui({ action: "open", path: `view:web/${SITE}/`, split: "right" })
check("the page is shown, split beside the note", await until(async () => (await middleRed()) !== null, 15000))
check("… its pane focused, it's clear", await until(async () => clear(await middleRed()), 5000), await middleRed())

await focusNote()
check("the note's pane takes the focus: the page is shaded as the pane fades", await until(async () => shaded(await middleRed()), 5000), await middleRed())
const css = await win.evaluate(() => getComputedStyle(document.querySelector("section[data-pane-frame]:has([data-web-box])")).getPropertyValue("--pane-fade"))
check("… the pane's own fade says so (--pane-fade)", Number(css) > 0, css)
check("… a picture of it is taken clear (the app's fade goes over it)", clear(await pictureRed()), await pictureRed())
check("… and the page is shaded again after", await until(async () => shaded(await middleRed()), 3000), await middleRed())

await app.evaluate(({ BaseWindow }) => {
  const w = BaseWindow.getAllWindows()[0]
  w.contentView.children.find((x) => x.webContents && x.webContents !== w.webContents && x.getVisible() && x.getBounds().x >= 0)?.webContents.reload()
})
await until(async () => clear(await middleRed()), 2000)
check("a load in the shaded page: shaded again once it commits", await until(async () => shaded(await middleRed()), 5000), await middleRed())

await focusPageByItsAddress()
check("the page's pane takes the focus back: clear", await until(async () => clear(await middleRed()), 5000), await middleRed())

await patch("appearance", { dimPanes: false })
await until(() => win.evaluate(() => !document.documentElement.hasAttribute("data-dim-panes")), 5000)
await focusNote()
check("Dim inactive panes off: the page stays clear beside the focused note", await until(async () => clear(await middleRed()), 3000) && !(await until(async () => shaded(await middleRed()), 1500)), await middleRed())
await patch("appearance", { dimPanes: true })
check("… on again: shaded", await until(async () => shaded(await middleRed()), 5000), await middleRed())

await app.close()
server.close()
fs.rmSync(TMP, { recursive: true, force: true })
await done()
