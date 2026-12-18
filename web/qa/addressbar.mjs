// AddressBar.tsx, AddressField.tsx, Start.tsx, pagebar.css: the Browser's address bar and ⌘T in the desktop app: drafts kept, the container chip, ⌘L, Switch to tab, completion.
// WRITES: the throwaway vault only.
//   node web/qa/addressbar.mjs <vault copy>
import { _electron } from "playwright-core"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { app as appUI } from "./lib/app.mjs"
import { ROOT, qa, until, wait, keepAwake } from "./lib/qa.mjs"

const { args: [VAULT], check, watch, done } = await qa(import.meta.url, { chrome: false })
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "vau-addressbar-"))
keepAwake(600)

const server = http.createServer((req, res) => {
  const name = (req.url ?? "/").slice(1).split(/[?#]/)[0] || "home"
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
  res.end(`<!doctype html><title>${name[0].toUpperCase()}${name.slice(1)}</title><body style="background:#1e2933;color:white"><h1>${name}</h1>`)
})
await new Promise((ok, fail) => { server.once("error", fail); server.listen(0, "127.0.0.1", ok) })
const PORT = server.address().port
const SITE = `http://127.0.0.1:${PORT}`, LOCAL = `localhost:${PORT}`

// (written before the app starts: a busy Mac can drop file watching's events)
const own = (rel, data) => { fs.mkdirSync(path.dirname(path.join(VAULT, rel)), { recursive: true }); fs.writeFileSync(path.join(VAULT, rel), JSON.stringify(data, null, 2) + "\n") }
own(".vaultite/plugins/web-viewer/data.json", { containers: [{ id: "personal", name: "Personal", color: "blue" }, { id: "work", name: "Work", color: "orange", sites: ["localhost"] }, { id: "agents", name: "Agents", color: "purple" }] })
own(".vaultite/newtab.json", { opens: "switcher" })

const app = await _electron.launch({
  executablePath: path.join(ROOT, "node_modules/.bin/electron"), args: [ROOT, "--vault", VAULT],
  env: { ...process.env, VAULTITE_QUIET: process.env.SHOW ? "" : "1", VAULTITE_USER_DATA: path.join(TMP, "userData"), VAULTITE_LOCAL: path.join(TMP, "local") },
})
const win = await app.firstWindow()
watch(win, { console: true, fail: false })
await win.waitForSelector("[role=tree]", { timeout: 60000 })
const origin = new URL(win.url()).origin
await app.evaluate(({ BaseWindow }) => { const w = BaseWindow.getAllWindows()[0]; w.setBounds({ x: 40, y: 40, width: 1280, height: 800 }); w.focus() })
const post = (url, body, method = "POST") => fetch(`${origin}/api/${url}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
const open = async (to) => { await post("ui", { action: "open", path: to, newTab: true }); await wait(500) }

const visible = () => app.evaluate(({ BaseWindow, session }) => {
  const w = BaseWindow.getAllWindows()[0]
  const v = w.contentView.children.find((x) => x.webContents && x.webContents !== w.webContents && x.getVisible())
  if (!v) return null
  const partition = ["persist:web", "persist:web-c-work", "persist:web-c-personal", "persist:web-c-agents"].find((p) => session.fromPartition(p) === v.webContents.session) ?? "?"
  const h = v.webContents.navigationHistory
  return { url: v.webContents.getURL(), title: v.webContents.getTitle(), partition, back: h.canGoBack(), past: h.getAllEntries().map((e) => e.url) }
})
const field = () => win.locator(":is([data-web-page], [role=dialog]) [data-web-address]:visible")
const value = () => field().inputValue()
const addressLook = () => field().evaluate((el) => {
  const field = el.closest("[data-web-field]"), box = getComputedStyle(field), rect = field.getBoundingClientRect()
  const bar = el.closest("[data-web-bar]").getBoundingClientRect()
  const centered = Math.abs(rect.left + rect.right - bar.left - bar.right) <= 2
  return { fill: box.backgroundColor, radius: parseFloat(box.borderRadius), text: getComputedStyle(el).color, centered }
})
const popup = () => field().evaluate((el) => {
  const panel = el.closest("[data-palette] [role=dialog]")
  if (!panel || document.activeElement !== el || panel.getAnimations().some((a) => a.playState === "running")) return false
  const r = panel.getBoundingClientRect()
  return Math.abs(r.left + r.right - innerWidth) <= 2 && r.top > 0 && r.bottom < innerHeight
})
const startField = () => win.locator("#main-scroll [data-web-start] [data-web-address]:focus")
const toolbar = () => win.locator("#main-scroll [data-web-location] input")
const center = () => win.locator("#main-scroll [data-web-start] [data-web-address]")
const shared = async (text) => (await toolbar().inputValue()) === text && (await center().inputValue()) === text
const inPane = () => startField().evaluate((el) => {
  const page = el.closest("[data-web-start]"), box = page.getBoundingClientRect()
  const r = el.closest("[data-web-search]").getBoundingClientRect()
  return Math.abs(r.left + r.right - box.left - box.right) <= 2 && r.left > box.left && r.right < box.right &&
    !page.querySelector("time") && !el.closest("[role=dialog]") && !!el.closest("[data-web-page]").querySelector("[data-web-bar] [data-web-location] input")
})
const staysPut = async (input, before) => input.evaluate((el, box) => {
  const r = el.getBoundingClientRect()
  return Math.abs(r.top - box.y) <= 1 && Math.abs(r.left - box.x) <= 1
}, before)
// (Playwright's click reaches only the field's DOM, leaving the keyboard in a web page that had it: xvfb)
const clickField = async () => { await field().click(); await app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows()[0].webContents.focus()) }
const chip = () => win.locator(":is([data-web-page], [role=dialog]) [data-web-container]:visible")
const chipIs = async () => ({ id: await chip().getAttribute("data-web-container"), why: await chip().getAttribute("data-web-container-why") })
const typing = () => win.evaluate(() => !!document.activeElement?.matches("[data-web-address]"))
const tabs = () => win.locator("[role=tablist] [role=tab]").count()

await open(`view:web/${SITE}/one`)
check("a page in no container", await until(async () => (await visible())?.url === `${SITE}/one`, 15000), await visible())
check("HTTP shows the host with a security warning", await until(async () => (await value()) === new URL(SITE).host && await win.locator('[data-web-address-bar] [aria-label="Not secure"]:visible').count() === 1, 5000), await value())
check("the site colours the bar", await until(async () => await win.locator("[data-web-page]:visible").getAttribute("data-web-color") === "#1e2933", 5000))
await win.mouse.move(1, 1)
const clear = "rgba(0, 0, 0, 0)"
await until(async () => (await addressLook()).fill === clear, 3000)
const idle = await addressLook()
check("centered resting address without a box", idle.fill === clear && idle.centered, idle)
await field().hover()
check("a rounded highlight appears on hover without moving the address", await until(async () => {
  const f = await addressLook()
  return f.fill !== clear && f.centered && f.radius > 0 && f.text === idle.text
}, 3000), await addressLook())
await clickField()
check("a click selects the full URL", (await value()) === `${SITE}/one` && await field().evaluate((el) => el.selectionStart === 0 && el.selectionEnd === el.value.length), await value())
check("a click opens the shared palette, centered in the window", await until(popup, 3000))
await win.keyboard.press("Escape")
check("Escape dismisses an unedited address", await until(async () => !await typing() && !await win.locator("[role=dialog] [data-web-address]").count(), 3000))
await clickField()
await until(popup, 3000)
const anchor = await field().boundingBox()
await win.keyboard.type("hello draft")
check("typing lists suggestions", await until(() => win.locator("[data-web-suggestions]").count().then((n) => n === 1), 3000), null)
check("suggestions grow down without moving the address", await popup() && await staysPut(field(), anchor) && await win.locator("[role=dialog] [data-web-suggestions]").evaluate((list) => {
  const input = list.closest("[role=dialog]")?.querySelector("input")
  return input && list.getBoundingClientRect().top >= input.getBoundingClientRect().bottom
}))
await win.mouse.click(20, 20)
check("closing returns the address to its site colours", await until(async () => {
  const f = await addressLook()
  return !await popup() && f.fill === idle.fill && f.text === idle.text && f.centered
}, 3000), await addressLook())
check("leaving the field keeps what's typed, the list closed", (await value()) === "hello draft" && (await win.locator("[data-web-suggestions]").count()) === 0, await value())
await open(`view:web/${SITE}/two`)
await until(async () => (await visible())?.url === `${SITE}/two`, 15000)
check("another tab: its own address", (await value()) === new URL(SITE).host && (await visible())?.url === `${SITE}/two`, await value())
await win.locator("[role=tab]", { hasText: "One" }).first().click()
check("back on the tab: the draft is still there", await until(async () => (await value()) === "hello draft", 5000), await value())
await clickField()
check("… focused, it's selected whole", await win.evaluate(() => { const el = document.activeElement; return el?.matches("[data-web-address]") && el.selectionStart === 0 && el.selectionEnd === el.value.length }), null)
await win.keyboard.press("Escape")
await win.keyboard.press("Escape")
check("Esc (twice: the list, then the draft) puts the page's address back", await until(async () => (await value()) === `${SITE}/one`, 3000) && await typing(), await value())

check("not typing: the chip is the tab's (none)", (await chipIs()).id === "", await chipIs())
await win.keyboard.type(`${LOCAL}/who`)
check("typing an address whose site opens in Work: the chip says Work, and why", await until(async () => { const c = await chipIs(); return c.id === "work" && /localhost always opens in Work/.test(c.why ?? "") }, 5000), { chip: await chipIs(), value: await value() })
await chip().click()
check("its menu opens, what's typed kept", await until(() => win.locator("[role=menu]").count().then((n) => n > 0), 3000) && (await value()) === `${LOCAL}/who`, await value())
const noneRow = await win.locator("[role=menu] [role^=menuitem]", { hasText: /^No container/ }).first().innerText()
check("… \"No container\" is plain: one set of logins for every workspace", noneRow.startsWith("No container") && !/workspace/i.test(noneRow), noneRow)
await win.locator("[role^=menuitem]", { hasText: /^Personal/ }).click()
check("choosing Personal: the chip says Personal, what's typed still there", await until(async () => (await chipIs()).id === "personal", 3000) && (await value()) === `${LOCAL}/who`, { chip: await chipIs(), value: await value() })
check("… the keyboard back in the address", await until(typing, 3000), null)
if (!(await typing())) await clickField()
await win.keyboard.press("Alt+ArrowDown")
check("⌥↓: the next container (Work)", await until(async () => (await chipIs()).id === "work", 3000), await chipIs())
await win.keyboard.press("Alt+ArrowUp")
check("⌥↑: back to Personal", await until(async () => (await chipIs()).id === "personal", 3000) && (await value()) === `${LOCAL}/who`, { chip: await chipIs(), value: await value() })
await win.keyboard.press("Enter")
const moved = await until(async () => { const v = await visible(); return v?.url === `http://${LOCAL}/who` && v.partition === "persist:web-c-personal" && v.title === "Who" && v }, 15000)
check("Enter: it opens in Personal, the chosen one", !!moved, await visible())
check("… with its back history from before the move", !!moved && moved.back && moved.past.includes(`${SITE}/one`), moved)
check("… the address shows it, trimmed while not edited", await until(async () => (await value()) === LOCAL, 5000), await value())

await win.locator("[role=tab][aria-selected=true]").click()
await win.keyboard.press(process.platform === "darwin" ? "Meta+L" : "Control+L")
check("⌘L with the keyboard in the app: the address", await until(typing, 3000), null)
check("⌘L opens the same centered field", await until(popup, 3000))
if (!(await typing())) await clickField()
await win.keyboard.type("nas:5000")
check("a name with a port is an address (http), not a search", await until(async () => (await win.locator("[data-suggestion]").first().getAttribute("data-url").catch(() => "")) === "http://nas:5000/", 3000),
  await win.locator("[data-suggestion]").evaluateAll((l) => l.map((e) => e.dataset.url)))
await win.keyboard.press("Escape")
await win.keyboard.press("Escape")
await win.keyboard.press("Escape")

const before = await tabs()
await open("view:web/")
await until(async () => (await tabs()) === before + 1, 5000)
await startField().waitFor()
check("Open web page centers the compact field and offers a toolbar address", await inPane() && (await center().boundingBox()).height < 50)
const more = win.locator("#main-scroll [data-web-more]")
await more.click()
const blankItems = await win.locator("[role=menu] [role^=menuitem]").allInnerTexts()
check("the blank tab offers extensions and bar settings without page actions",
  ["Extensions", "Always show bookmarks bar", "Hide page bar"].every((name) => blankItems.some((s) => s.startsWith(name)))
  && !blankItems.some((s) => /Print|Find in page|player|Picture in picture/.test(s)), blankItems)
await win.keyboard.press("Escape")
const shortcut = win.locator('#main-scroll [data-web-location] [data-rebind="web:address"]')
await shortcut.click()
check("the address keycaps open the shortcut editor", await until(async () => await shortcut.getAttribute("data-rebinding") !== null, 3000))
await win.keyboard.press("Escape")
await center().focus()
const startAnchor = await center().boundingBox(), topAnchor = await toolbar().boundingBox()
const stable = async () => await staysPut(center(), startAnchor) && await staysPut(toolbar(), topAnchor)
await win.keyboard.type("two")
const row = win.locator("[data-suggestion=tab]", { hasText: "Two" })
check("a new tab offers the open one", await until(() => row.count().then((n) => n > 0), 5000), await win.locator("[data-suggestion]").allInnerTexts())
check("typing in the center updates both fields in place", await shared("two") && await stable() && await inPane())
await toolbar().click()
await win.keyboard.press("End")
await win.keyboard.type(" more")
check("editing in the toolbar updates the center with one anchored list", await shared("two more") && await stable() &&
  await win.locator("[data-web-suggestions]:visible").count() === 1 && await win.locator("[data-web-location] [data-web-suggestions]:visible").count() === 1)
await win.keyboard.press("Escape")
check("first Escape closes the list without clearing the shared draft", await shared("two more") && !await win.locator("[data-web-suggestions]:visible").count())
await win.keyboard.press("Escape")
check("second Escape clears both fields without moving them", await shared("") && await stable())
await win.keyboard.type("two")
await row.first().waitFor()
await row.first().click()
check("… Switch to tab: there, and the new tab is gone", await until(async () => (await tabs()) === before && (await visible())?.url === `${SITE}/two`, 5000), { tabs: await tabs(), v: await visible() })

await post("ui", { action: "open", path: "view:web/", split: "right" })
await startField().waitFor()
check("in a split the field centers in its own pane", await inPane() && await startField().evaluate((el) =>
  el.closest("[data-web-start]").getBoundingClientRect().width < innerWidth * 0.6))
const splitAnchor = await center().boundingBox(), splitTop = await toolbar().boundingBox()
await win.keyboard.type("split query")
await win.keyboard.press("ControlOrMeta+l")
check("the address shortcut selects the shared query in this pane's toolbar", await until(async () =>
  await shared("split query") && await toolbar().evaluate((el) => el === document.activeElement && el.selectionStart === 0 && el.selectionEnd === el.value.length), 3000))
check("both fields stay still in a split", await staysPut(center(), splitAnchor) && await staysPut(toolbar(), splitTop))
await win.keyboard.press("ControlOrMeta+w")
await until(async () => !await win.locator("[data-web-start]:visible").count(), 5000)

const SEARCH = '[role="dialog"][aria-label="Search"]'
const options = () => win.$$eval("#palette-results [role=option]", (els) => els.map((e) => e.textContent.trim()))
const newTab = () => app.evaluate(({ Menu, BaseWindow }) => {
  const find = (items) => { for (const i of items) { if (i.label === "New tab") return i; const s = i.submenu && find(i.submenu.items); if (s) return s } }
  find(Menu.getApplicationMenu().items).click(undefined, BaseWindow.getAllWindows()[0])
})
const t1 = await tabs()
await newTab()
await until(() => win.$(SEARCH), 8000)
await win.keyboard.type("loc")
check("⌘T: a site visited before completes inline", await until(async () => (await win.inputValue(`${SEARCH} input`)) === LOCAL, 5000), await win.inputValue(`${SEARCH} input`))
check("… its Open row first, then the search, the container where it opens shown", await until(async () => { const o = await options(); return o[0]?.startsWith(`Open ${LOCAL}`) && o[0].endsWith("Work") && /^Search the web/.test(o[1] ?? "") }, 5000), await options())
await win.keyboard.press("Alt+ArrowDown")
check("… ⌥↓ changes it", await until(async () => (await options())[0]?.endsWith("Agents"), 3000), await options())
await win.keyboard.press("Alt+ArrowUp")
await until(async () => (await options())[0]?.endsWith("Work"), 3000)
await win.keyboard.press("Enter")
check("… Enter goes to the site, in Work", await until(async () => { const v = await visible(); return v?.url === `http://${LOCAL}/` && v.partition === "persist:web-c-work" }, 10000) && (await tabs()) === t1 + 1, { v: await visible(), tabs: await tabs() })
const notes = () => fs.readdirSync(VAULT, { recursive: true }).filter((f) => String(f).includes("shifted"))
await newTab()
await until(() => win.$(SEARCH), 8000)
await win.keyboard.type(`${LOCAL}/shifted`)
await until(async () => (await options())[0]?.startsWith("Open"), 3000)
await win.keyboard.press("Shift+Enter")
check("⇧Enter on an address opens it, no note made of it", await until(async () => (await visible())?.url === `http://${LOCAL}/shifted`, 10000) && !notes().length, { v: await visible(), notes: notes() })

const ui = appUI(win)
await win.reload()
await win.waitForSelector("[role=tree]")
await ui.idle()
const newTabFile = ".vaultite/newtab.json"
await ui.sees(newTabFile, () => own(newTabFile, { opens: "view:web" }))
await newTab()
check("Web page opens the start page with the address ready", await until(async () => await typing() && await win.locator("[data-web-start]:visible").count(), 5000))
const file = ".vaultite/plugins/web-viewer/data.json"
await ui.sees(file, () => own(file, { ...JSON.parse(fs.readFileSync(path.join(VAULT, file), "utf8")), newTabUrl: `${LOCAL}/home` }))
await newTab()
check("a custom new web tab opens the configured site in its container", await until(async () => {
  const page = await visible()
  return page?.url === `http://${LOCAL}/home` && page.partition === "persist:web-c-work"
}, 10000), await visible())

await app.close()
server.close()
fs.rmSync(TMP, { recursive: true, force: true })
await done()
