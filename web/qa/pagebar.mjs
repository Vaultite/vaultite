// The Browser's page bar hidden (setting `pageBar`), in the desktop app (Electron), against a made-up page this script
// serves on 127.0.0.1: the page fills its tab; the bar slides over it once the pointer rests at the page's top, and
// goes once the pointer has left it; a quick move up and a click at the top bring it; with the tab bar off, the strip
// above the pane brings it (resting, clicked) and its right-click has the bar's switch; the address focused
// keeps it out; a new tab keeps it hidden; the bar's right-click shows it again.
// WRITES: the throwaway vault only.
//   node web/qa/pagebar.mjs <vault copy>
import { _electron } from "playwright-core"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { ROOT, qa, until, wait, keepAwake, uiAt } from "./lib/qa.mjs"

const { args: [VAULT], check, errs, watch, done } = await qa(import.meta.url, { chrome: false })
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "vau-pagebar-"))
keepAwake(300)

const server = http.createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
  res.end(`<!doctype html><title>Long read</title><body style="margin:0;background:#202020;color:#ddd"><div style="position:fixed;inset:0 0 auto;height:2px;opacity:0;background:#007aff"></div><p style="margin:0;padding:8px;background:var(--header,transparent)">Top line</p><div style="height:2000px"></div>`)
})
await new Promise((ok, fail) => { server.once("error", fail); server.listen(0, "127.0.0.1", ok) })
const SITE = `http://127.0.0.1:${server.address().port}`

const app = await _electron.launch({
  executablePath: path.join(ROOT, "node_modules/.bin/electron"), args: [ROOT, "--vault", VAULT],
  env: { ...process.env, VAULTITE_QUIET: process.env.SHOW ? "" : "1", VAULTITE_USER_DATA: path.join(TMP, "userData"), VAULTITE_LOCAL: path.join(TMP, "local") },
})
const win = await app.firstWindow()
watch(win, { console: true, fail: false })
await win.waitForSelector("[role=tree]", { timeout: 60000 })
const origin = new URL(win.url()).origin
await app.evaluate(({ BaseWindow }) => { const w = BaseWindow.getAllWindows()[0]; w.setBounds({ x: 40, y: 40, width: 1280, height: 800 }); w.focus() })
const ui = (body) => uiAt(origin)(body)
const appearance = (o) => fetch(`${origin}/api/config/appearance`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(o) })
const setting = (o) => fetch(`${origin}/api/config/plugin/web-viewer`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(o) })
const open = async (to) => { await ui({ action: "open", path: to, newTab: true }); await wait(500) }

/** The visible page's bounds (window CSS px) and its bar's state. */
const look = () => app.evaluate(({ BaseWindow }) => {
  const w = BaseWindow.getAllWindows()[0], z = w.webContents.getZoomFactor()
  const v = w.contentView.children.find((x) => x.webContents && x.webContents !== w.webContents && x.getVisible())
  if (!v) return null
  const b = v.getBounds()
  return { top: b.y / z, left: b.x / z, width: b.width / z }
}).then(async (page) => ({ page, ...(await win.evaluate(() => {
  const view = [...document.querySelectorAll("[data-web-page]")].find((e) => e.getBoundingClientRect().width > 0)
  const bar = view?.querySelector("[data-web-bar]")
  return { viewTop: view?.getBoundingClientRect().top, bar: bar?.getAttribute("data-web-bar-hidden") ?? "shown", barBottom: bar?.getBoundingClientRect().bottom }
})) }))
/** The pointer moved (or `type`: clicked) in the visible page, at (x, y) in its own CSS px. */
const moveInPage = (x, y, type = "mouseMove") => app.evaluate(({ BaseWindow }, [x, y, type]) => {
  const w = BaseWindow.getAllWindows()[0]
  const v = w.contentView.children.find((c) => c.webContents && c.webContents !== w.webContents && c.getVisible())
  v?.webContents.sendInputEvent({ type, x, y, ...(type === "mouseMove" ? {} : { button: "left", clickCount: 1 }) })
}, [x, y, type])
/** The pointer off the bar, over the page's middle, till the bar's gone. */
const away = async () => {
  const b = await win.locator("[data-web-box]:visible").boundingBox()
  await win.mouse.move(b.x + 300, b.y + 400)
  await win.mouse.move(b.x + 320, b.y + 420)
  return until(async () => (await look()).bar === "in", 4000)
}

// ---------- shown: the bar above the page ----------
await open(`view:web/${SITE}/read`)
check("a web page under its bar", await until(async () => { const l = await look(); return l.page && l.bar === "shown" && l.page.top >= l.barBottom - 1 }, 15000), await look())

const bar = win.locator("[data-web-bar]:visible")
const color = () => bar.evaluate((el) => getComputedStyle(el).backgroundColor)
const addressInk = () => bar.locator("[data-web-address]").evaluate((el) => getComputedStyle(el).color)
check("a dark page flows into the bar, with a light address", await until(async () => await color() === "rgb(32, 32, 32)", 5000)
  && await bar.evaluate((el) => getComputedStyle(el).borderBottomWidth === "0px") && await addressInk() === "rgb(255, 255, 255)", [await color(), await addressInk()])
const changeHeader = (background) => app.evaluate(({ BaseWindow }, bg) => {
  const w = BaseWindow.getAllWindows()[0]
  const v = w.contentView.children.find((c) => c.webContents && c.webContents !== w.webContents && c.getVisible())
  return v.webContents.executeJavaScript(`document.body.style.setProperty("--header", ${JSON.stringify(bg)})`)
}, background)
await changeHeader("#000000")
check("an invisible blue progress strip leaves the bar the colour of the header below it", await until(async () => await color() === "rgb(0, 0, 0)", 5000), await color())
await changeHeader("#fae8ce")
check("a light header takes precedence over the dark body, with a dark address", await until(async () => await color() === "rgb(250, 232, 206)", 5000)
  && await addressInk() === "rgb(0, 0, 0)", [await color(), await addressInk()])
const inks = () => bar.locator("[data-web-address], [data-web-shields], [data-web-star], [data-web-clip], [data-web-more]")
  .evaluateAll((els) => els.map((el) => getComputedStyle(el).color))
for (const [name, hex] of [["mid-grey", "#737373"], ["teal", "#007d9c"], ["blue", "#3178c6"]]) {
  await changeHeader(hex)
  check(`the address and controls inside and outside it stay white on ${name}`, await until(async () => {
    const colors = await inks()
    return await win.locator("[data-web-page]:visible").getAttribute("data-web-color") === hex
      && colors.length === 5 && colors.every((c) => c === "rgb(255, 255, 255)")
  }, 5000), [await color(), await inks()])
}
await changeHeader("transparent")
check("the page colour comes back when the header clears", await until(async () => await color() === "rgb(32, 32, 32)", 5000), await color())

// ---------- hidden: the page fills its tab ----------
await setting({ pageBar: "hidden" })
check("hidden: the page fills its tab, the bar slid out", await until(async () => { const l = await look(); return l.bar === "in" && l.page && Math.abs(l.page.top - l.viewTop) <= 1 && l.barBottom <= l.viewTop + 1 }, 8000), await look())

// ---------- the pointer at the page's top brings it ----------
await moveInPage(400, 200)
await moveInPage(400, 1)
check("the pointer resting at the page's top slides the bar in", await until(async () => (await look()).bar === "out", 4000), await look())
if (process.env.SHOTS) await win.screenshot({ path: path.join(process.env.SHOTS, "pagebar-out.png") })
check("… over the page, which stays where it is", await until(async () => { const l = await look(); return Math.abs(l.page.top - l.viewTop) <= 1 && l.barBottom > l.viewTop + 20 }, 3000), await look())
await win.locator("[data-web-bar]:visible").hover()
await wait(600)
check("… stays while the pointer is on it", (await look()).bar === "out", await look())
const box = await win.locator("[data-web-box]:visible").boundingBox()
await win.mouse.move(box.x + 300, box.y + 400)
await win.mouse.move(box.x + 320, box.y + 420)
check("… and goes once it's left", await until(async () => (await look()).bar === "in", 4000), await look())

// ---------- brushing past the top doesn't ----------
await moveInPage(400, 1)
await moveInPage(400, 200)
await wait(500)
check("the pointer passing the top: the bar stays away", (await look()).bar === "in", await look())

// ---------- a quick move up lands in its band; a click there brings it at once ----------
await moveInPage(400, 300)
await moveInPage(400, 6)
check("a quick move up to the page's top (not its very edge) brings the bar", await until(async () => (await look()).bar === "out", 3000), await look())
check("… and it goes again", await away(), await look())
await moveInPage(400, 300)
await moveInPage(400, 2, "mouseDown")
await moveInPage(400, 2, "mouseUp")
check("a click at the page's top brings it", await until(async () => (await look()).bar === "out", 1000), await look())
check("… and it goes again", await away(), await look())

// ---------- the tab bar off: the strip above the pane brings it ----------
await appearance({ tabBar: false, paneTabBars: false })
const strip = win.locator("[data-pane-bar][data-bare]:visible").first()
check("the tab bar off: a strip above the pane", await until(() => strip.isVisible(), 5000))
check("the strip continues the page bar colour", await until(async () =>
  await strip.evaluate((el) => getComputedStyle(el).backgroundColor) === await color(), 3000), await color())
let sb = await strip.boundingBox()
await win.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2)
check("the pointer resting on the strip brings the bar", await until(async () => (await look()).bar === "out", 2000), await look())
await win.mouse.move(sb.x + sb.width / 2 + 40, sb.y + sb.height / 2)
await wait(600)
check("… which stays while the pointer is on the strip", (await look()).bar === "out", await look())
check("… and goes once it's left", await away(), await look())
sb = await strip.boundingBox()
await win.mouse.click(sb.x + sb.width / 3, sb.y + sb.height / 2)
check("a click on the strip brings it", await until(async () => (await look()).bar === "out", 1000), await look())
await win.mouse.click(sb.x + sb.width / 3, sb.y + sb.height / 2, { button: "right" })
const stripItems = await until(async () => { const t = await win.locator("[role=menu] [role^=menuitem]").allInnerTexts(); return t.length ? t : null }, 3000) ?? []
// (the tab's menu, then how things show, the page bar's switch with them: 805d5def)
check("the strip's right-click has Always show page bar, with how things show", stripItems.at(-1)?.startsWith("Always show page bar") && stripItems.some((t) => t.startsWith("Show tab bar")), stripItems)
await win.keyboard.press("Escape")
await away()
await appearance({ tabBar: true })
await until(async () => !(await strip.isVisible()), 5000)

// ---------- the address focused keeps it out ----------
await win.locator("[data-web-address]").first().focus()
check("the address focused (⌘L): the bar is out", await until(async () => (await look()).bar === "out", 3000), await look())
await win.evaluate(() => document.activeElement?.blur())
check("… and goes when the keyboard leaves it", await until(async () => (await look()).bar === "in", 3000), await look())

// ---------- a new tab: its address to type ----------
await open("view:web")
check("a new tab has no site colour", await win.locator("[data-web-page][data-web-color]:visible").count() === 0)
const center = win.locator("#main-scroll [data-web-start] [data-web-address]")
check("a new tab keeps the bar hidden and focuses the center", await until(async () =>
  !await bar.count() && await center.evaluate((e) => e === document.activeElement), 5000), await look())
await center.fill("a draft")
await win.keyboard.press("ControlOrMeta+l")
check("the address shortcut selects the center draft with no toolbar", await until(async () => !await bar.count()
  && await center.evaluate((e) => document.activeElement === e && e.selectionStart === 0 && e.selectionEnd === 7), 3000))
await win.keyboard.press(process.platform === "darwin" ? "Meta+W" : "Control+W")
await wait(500)

// ---------- its right-click shows it again ----------
await moveInPage(400, 1)
await until(async () => (await look()).bar === "out", 4000)
await win.locator("[data-web-address]:visible").click({ button: "right" })
// (the field's menu opens once the clipboard's read)
const items = await until(async () => { const t = await win.locator("[role=menu] [role^=menuitem]").allInnerTexts(); return t.length ? t : null }, 3000) ?? []
check("the bar's right-click (its address, most of it): Always show page bar", items.some((t) => t.startsWith("Always show page bar")), items)
await win.locator("[role=menu] [role^=menuitem]", { hasText: "Always show page bar" }).click()
check("… the bar's back above the page", await until(async () => { const l = await look(); return l.bar === "shown" && l.page.top >= l.barBottom - 1 }, 8000), await look())

console.log(errs.length ? `page errors:\n${errs.slice(0, 5).join("\n")}` : "no page errors")
await app.close()
server.close()
fs.rmSync(TMP, { recursive: true, force: true })
await done()
