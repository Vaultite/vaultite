// Web cards on a canvas as live pages of the Browser (canvas Board.tsx, WebNode.tsx, webboard.ts, beside.ts; web-viewer WebCard.tsx, CardBar.tsx, useguest.ts, useseat.ts; electron/webcard.ts).
// WRITES: the throwaway vault only. SHOTS=<dir> keeps pictures.   node web/qa/canvaspages.mjs <vault copy>
import { _electron } from "playwright-core"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { ROOT, qa, until, keepAwake, uiAt } from "./lib/qa.mjs"
import { app as appOf } from "./lib/app.mjs"

const { args: [VAULT], check, watch, done } = await qa(import.meta.url, { chrome: false })
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "vau-canvaspages-")), SHOTS = process.env.SHOTS
keepAwake(300)

const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x"), who = /(?:^|; )who=([^;]+)/.exec(req.headers.cookie ?? "")?.[1] ?? "nobody"
  if (u.pathname === "/moved") { res.writeHead(302, { Location: "/landed" }); return res.end() }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "X-Frame-Options": "DENY", "Set-Cookie": `seen=${u.pathname.slice(1)}; Path=/` })
  res.end(`<!doctype html><title>Page ${u.pathname}</title><body style="margin:0;font:18px/1.6 Georgia;background:#f6d7a8"><div style="padding:24px"><p id="who">${who}</p>
<button id="press" style="position:absolute;left:24px;top:80px;width:160px;height:40px" onclick="window.presses=(window.presses||0)+1">Press</button>
<input id="field" style="position:absolute;left:24px;top:140px;width:200px;height:30px">
<a id="next" href="/next" style="position:absolute;left:24px;top:200px">Next page</a><a id="blank" href="/blank" target="_blank" style="position:absolute;left:24px;top:240px">New tab</a></div><div style="height:3000px"></div>`)
})
await new Promise((ok, fail) => { server.once("error", fail); server.listen(0, "127.0.0.1", ok) })
const SITE = `http://127.0.0.1:${server.address().port}`
const DIR = "Qa canvas pages", BOARD = `${DIR}/Pages.canvas`, MANY = `${DIR}/Many.canvas`
fs.mkdirSync(path.join(VAULT, DIR), { recursive: true })
const link = (id, url, x, y, more = {}) => ({ id, type: "link", url: `${SITE}${url}`, x, y, width: 480, height: 400, ...more })
const write = (file, doc) => fs.writeFileSync(path.join(VAULT, file), JSON.stringify(doc, null, "\t"))
write(BOARD, { nodes: [link("one", "/one", 0, 0), link("work", "/login", 0, 480, { container: "Work", mine: "kept" }), { id: "t", type: "text", text: `Read [the notes](${SITE}/from-note).`, x: -400, y: 0, width: 300, height: 120 },
  link("small", "/small", -400, 480, { width: 300, height: 100 })], edges: [] })
write(MANY, { nodes: Array.from({ length: 7 }, (_, i) => link(`m${i}`, `/many${i}`, (i % 4) * 520, Math.floor(i / 4) * 440)), edges: [] })
const read = (file = BOARD) => JSON.parse(fs.readFileSync(path.join(VAULT, file), "utf8"))
const nodeIn = (id, file) => read(file).nodes.find((n) => n.id === id)

const app = await _electron.launch({
  executablePath: path.join(ROOT, "node_modules/.bin/electron"), args: [ROOT, "--vault", VAULT],
  env: { ...process.env, VAULTITE_QUIET: process.env.SHOW ? "" : "1", VAULTITE_USER_DATA: path.join(TMP, "userData"), VAULTITE_LOCAL: path.join(TMP, "local") },
})
const win = await app.firstWindow()
if (process.env.DEBUG) { app.process().stderr.on("data", (d) => console.log("main:", String(d).slice(0, 3000))); win.on("console", (m) => console.log("page:", m.type(), m.text().slice(0, 300))) }
watch(win, { console: true, fail: false })
await win.waitForSelector("[role=tree]", { timeout: 60000 })
const origin = new URL(win.url()).origin, page = appOf(win)
await app.evaluate(({ BaseWindow }) => { const w = BaseWindow.getAllWindows()[0]; w.setBounds({ x: 40, y: 40, width: 1400, height: 900 }); w.focus() })
const setting = (o) => fetch(`${origin}/api/config/plugin/web-viewer`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(o) })
await setting({ containers: [{ id: "work", name: "Work", color: "orange", agents: "act" }, { id: "shop", name: "Shop", color: "green" }] })
const open = (file) => uiAt(origin)({ action: "open", path: file, newTab: true })
const shot = async (name) => { if (SHOTS) await win.screenshot({ path: path.join(SHOTS, `${name}.png`) }) }

const livePagesByPath = () => app.evaluate(({ webContents, session }) => Object.fromEntries(webContents.getAllWebContents().filter((w) => w.getType() === "webview" && w.getURL()).map((w) =>
  [new URL(w.getURL()).pathname, { id: w.id, session: ["persist:web", "persist:web-c-work", "persist:web-c-shop"].find((p) => session.fromPartition(p) === w.session) }])))
const inPage = (at, code) => app.evaluate(({ webContents }, [at, code]) => webContents.getAllWebContents().find((w) => w.getType() === "webview" && w.getURL().endsWith(at))?.mainFrame.executeJavaScript(code), [at, code])
const keysTo = (at, keys) => app.evaluate(async ({ webContents }, [at, keys]) => {
  const d = webContents.getAllWebContents().find((w) => w.getType() === "webview" && w.getURL().endsWith(at)).debugger
  if (!d.isAttached()) d.attach("1.3")
  for (const key of keys) {
    await d.sendCommand("Input.dispatchKeyEvent", key === "Escape" ? { type: "rawKeyDown", key, code: key, windowsVirtualKeyCode: 27 } : { type: "keyDown", key, text: key })
    await d.sendCommand("Input.dispatchKeyEvent", { type: "keyUp", key })
  }
}, [at, keys])
const card = (id) => win.locator(`[data-canvas-node="${id}"]`)
const live = (id) => until(() => card(id).locator("[data-web-card-live]").count(), 15000)
const at = async (id, x, y) => {
  const r = await card(id).locator("webview").evaluate((el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, k: b.width / el.offsetWidth } })
  return [r.x + x * r.k, r.y + y * r.k]
}
const press = async (id, x, y, o) => win.mouse.click(...await at(id, x, y), o)
const selectCard = async (id) => { await card(id).locator("[data-web-card-bar]").click({ position: { x: 60, y: 10 } }); await card(id).locator("[data-web-card-bar=active]").waitFor() }

await open(BOARD)
const board = win.locator("[data-canvas-board=page]")
await board.waitFor({ timeout: 15000 })
check("a web card shows its page, though its site refuses frames", await live("one") && (await livePagesByPath())["/one"]?.session === "persist:web", await livePagesByPath())
check("a card's container is its logins, by name", await live("work") && (await livePagesByPath())["/login"]?.session === "persist:web-c-work", await livePagesByPath())
check("a small card stays a preview", await card("small").locator("webview").count() === 0)
await shot("board")

await card("one").click({ position: { x: 100, y: 150 } })
await card("one").locator("[data-web-card-bar=active]").waitFor()
check("a click on a card only selects it", !await inPage("/one", "window.presses"))
await press("one", 60, 100)
check("in the selected card a click is the page's", await until(() => inPage("/one", "window.presses"), 3000))
await press("one", 60, 155)
// (Playwright, attached, keeps the window's keys from reaching a page in it: they're sent to the page)
await keysTo("/one", ["t", "y", "p", "e", "d"])
check("… and so is typing", await until(async () => await inPage("/one", "field.value") === "typed", 3000), await inPage("/one", "field.value"))
const camera = () => win.evaluate(() => document.querySelector("[data-canvas-stage]").style.transform)
const still = await camera()
await win.mouse.move(...await at("one", 300, 300))
await win.mouse.wheel(0, 200)
check("… and scrolling, the board still", await until(() => inPage("/one", "scrollY > 0"), 3000) && await camera() === still, await inPage("/one", "scrollY"))
await win.mouse.move(...await at("work", 300, 200))
await win.mouse.wheel(0, 60)
check("over another card the wheel moves the board", await until(async () => await camera() !== still, 3000) && await inPage("/login", "scrollY") === 0)
await keysTo("/one", ["Escape"])
check("Esc gives the keyboard back to the board", await until(() => win.evaluate(() => document.activeElement?.hasAttribute("data-canvas-board")), 3000), await win.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)))

await inPage("/one", "scrollTo(0, 0)")
await press("one", 50, 210)
check("a link followed stays in the card", await until(async () => (await livePagesByPath())["/next"], 5000))
check("… and its address is the card's, the other keys kept", await until(() => nodeIn("one").url === `${SITE}/next`, 6000) && nodeIn("work").mine === "kept", nodeIn("one"))
await card("one").getByLabel("Back", { exact: true }).click()
check("Back goes back in the card", await until(async () => (await livePagesByPath())["/one"], 5000) && await until(() => nodeIn("one").url === `${SITE}/one`, 6000), nodeIn("one"))
await press("one", 60, 250)
const beside = await until(() => read().nodes.find((n) => n.url === `${SITE}/blank`), 6000)
check("a link for a new tab is a card beside it, joined by an arrow", beside && beside.x > 480 && read().edges.some((e) => e.fromNode === "one" && e.toNode === beside.id), read())
check("… live, and picked", beside && await live(beside.id) && await card(beside.id).locator("[data-web-card-bar=active]").count() === 1)
await shot("beside")
await card("t").locator("[data-url], a[href]").first().click({ modifiers: [process.platform === "darwin" ? "Meta" : "Control"] })
check("⌘-click on a link in a card's text: a card beside too", await until(() => read().nodes.find((n) => n.url === `${SITE}/from-note` && n.x > -100), 6000), read().nodes)

await selectCard("work")
await card("work").locator("[data-web-container]").click()
await shot("container-menu")
check("its container menu is a tab's", (await page.menu.items?.().catch(() => null) ?? await win.locator("[role=menu] [role^=menuitem]").allInnerTexts()).some((t) => String(t.label ?? t).startsWith("Shop")))
await win.locator("[role=menu] [role^=menuitem]", { hasText: /^Shop$/ }).click()
check("another container: other logins, kept on the card", await until(async () => (await livePagesByPath())["/login"]?.session === "persist:web-c-shop", 15000) && await until(() => nodeIn("work").container === "shop", 5000), [await livePagesByPath(), nodeIn("work")])
await board.focus()
await win.keyboard.press(process.platform === "darwin" ? "Meta+z" : "Control+z")
check("… one step to undo", await until(() => nodeIn("work").container === "Work", 5000), nodeIn("work"))

const api = await card("one").locator("webview").evaluate(async (el) => {
  const tried = {}
  for (const [k, run] of Object.entries({ script: () => el.executeJavaScript("document.title"), css: () => el.insertCSS("*{}"), type: () => el.insertText("x"), file: () => el.loadURL("file:///etc/hosts"), js: () => el.loadURL("javascript:document.title='x'") })) {
    tried[k] = await Promise.resolve().then(run).then(() => "done", () => "refused")
  }
  const own = document.createElement("webview")
  own.setAttribute("src", "https://example.com")
  document.body.append(own)
  await new Promise((r) => setTimeout(r, 500))
  tried.own = await Promise.resolve().then(() => own.getWebContentsId()).then(() => "in", () => "kept out")
  own.remove()
  return tried
})
check("the window's page can't reach into a card's page, nor make one of its own", Object.values(api).every((v) => v === "refused" || v === "kept out"), api)
const prefs = await app.evaluate(({ webContents }) => webContents.getAllWebContents().filter((w) => w.getType() === "webview").map((w) => w.getLastWebPreferences()).map((p) => [p.sandbox, p.contextIsolation, p.nodeIntegration, p.webSecurity, p.preload ?? null]))
check("cards' pages are sandboxed as tabs' are", prefs.length && prefs.every((p) => JSON.stringify(p) === "[true,true,false,true,null]"), prefs)
const op = (name, body) => fetch(`${origin}/api/ops/web-viewer.${name}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json())
const told = await op("tabs", {}), asked = await op("snapshot", { tab: Number(await card("work").locator("[data-web-card]").getAttribute("data-web-card")) })
check("agents neither see them nor reach them, in a container they may act in too", Array.isArray(told) && !JSON.stringify(told).includes(SITE) && /no tab/.test(asked.error ?? ""), [told, asked])

const tool = (name) => win.locator(`[data-canvas-tool="${name}"]`)
await page.menu.context(card("work").locator("[data-web-card-bar]"), { position: { x: 8, y: 10 } })
await page.menu.pick("Back to preview")
check("the card menu saves a large preview and releases its page", await until(async () =>
  nodeIn("work").vaultitePreview && !await card("work").locator("webview").count() && !(await livePagesByPath())["/login"], 6000))
await tool("Browse here").click()
check("browse in the same space and container", await live("work") && await until(() => {
  const n = nodeIn("work")
  return !n.vaultitePreview && n.width === 480 && n.height === 400 && n.container === "Work" && n.mine === "kept"
}, 6000))
await tool("Back to preview").click()
await card("work").locator("webview").waitFor({ state: "detached" })
await win.keyboard.press("ControlOrMeta+z")
check("undoing the toolbar switch brings the page back", await live("work"))
await card("small").click({ position: { x: 22, y: 15 } })
await tool("Browse here").click()
check("a compact preview opens its page", await live("small"))
await tool("Back to preview").click()
check("back to preview restores the compact card", await until(() => {
  const n = nodeIn("small")
  return n.vaultitePreview && n.width === 300 && n.height === 100 && n.url === SITE + "/small"
}, 6000))

await open(MANY)
const pictured = () => win.locator("[data-canvas-board=page]:visible [data-web-card-picture]").count()
check("seven pages in sight: each shown, only four live", await until(async () => await pictured() === 3 && Object.keys(await livePagesByPath()).filter((u) => u.startsWith("/many")).length === 4, 40000), [await pictured(), await livePagesByPath()])
await shot("many")
await selectCard("m0")
await live("m0")
let nudge = 0
await until(async () => { await win.mouse.move(...await at("m0", 50 + (nudge++ % 2), 210)); return inPage("/many0", "document.getElementById('next').matches(':hover')") }, 5000)
await press("m0", 50, 210)
await until(async () => (await livePagesByPath())["/next"], 5000)
await until(() => nodeIn("m0", MANY).url === `${SITE}/next`, 6000)
const stateOf = () => app.evaluate(({ webContents }) => { const h = webContents.getAllWebContents().find((w) => w.getType() === "webview" && w.getURL().endsWith("/next")).navigationHistory; return h.getAllEntries()[h.getActiveIndex()].pageState })
const unscrolled = await stateOf()
await inPage("/next", "scrollTo(0, 700)")
await until(async () => await stateOf() !== unscrolled, 8000)
const taken = (await livePagesByPath())["/next"]?.id
for (const id of ["m1", "m2", "m3", "m4"]) { await selectCard(id); await live(id) }
check("a page not used lately gives its place up, its picture left", await until(async () => !(await livePagesByPath())["/next"] && await card("m0").locator("[data-web-card-picture]").count() === 1, 15000), await livePagesByPath())
await selectCard("m0")
await live("m0")
check("… and comes back as it was: another page, its place and its history", await until(async () => (await livePagesByPath())["/next"], 8000) && (await livePagesByPath())["/next"].id !== taken
  && await until(() => inPage("/next", "scrollY === 700"), 5000) && !await card("m0").getByLabel("Back", { exact: true }).isDisabled(), [await livePagesByPath(), await inPage("/next", "scrollY")])

const inGuest = (at, what, o) => app.evaluate(async ({ webContents, BaseWindow }, [at, what]) => {
  const g = webContents.getAllWebContents().find((w) => w.getType() === "webview" && w.getURL().endsWith(at)), wins = BaseWindow.getAllWindows().length
  await Promise.race([g.mainFrame.executeJavaScript(what, true).catch(() => {}), new Promise((r) => setTimeout(r, 1500))])
  await new Promise((r) => setTimeout(r, 700))
  return { full: BaseWindow.getAllWindows()[0].isFullScreen(), width: await g.mainFrame.executeJavaScript("innerWidth"), opened: BaseWindow.getAllWindows().length - wins }
}, [at, what], o)
const before = await inGuest("/next", "0"), full = await inGuest("/next", "document.documentElement.requestFullscreen()")
check("a page's full screen fills the window", full.full && full.width > 1000, [before, full])
const after = await inGuest("/next", "document.exitFullscreen()")
check("… and leaves it as it was", !after.full && after.width === before.width, after)
await press("m0", 300, 300)
const popup = await inGuest("/next", `void window.open("/popup", "p", "width=400,height=300")`)
check("a sized popup is a window of its own, as a tab's", popup.opened === 1, popup)
await app.evaluate(({ BaseWindow }) => { for (const w of BaseWindow.getAllWindows()) if (w.getContentSize()[0] <= 500) w.close() })

const kept = (await livePagesByPath())["/next"]?.id
await uiAt(origin)({ action: "open", path: "Start here.md", newTab: true })
await uiAt(origin)({ action: "open", path: MANY })
check("another tab and back: the same live page", kept && await until(async () => (await livePagesByPath())["/next"]?.id === kept && await card("m0").isVisible(), 5000), [kept, await livePagesByPath()])
await win.evaluate(() => document.querySelector("[role=tab][aria-selected=true]")?.closest("[data-tab-id]")?.querySelector("[aria-label^=Close]")?.click())
check("closing the canvas ends its pages", await until(async () => !Object.keys(await livePagesByPath()).some((u) => u.startsWith("/many")), 10000), await livePagesByPath())

await setting({ containers: [{ id: "work", name: "Work", color: "orange", lock: true }, { id: "shop", name: "Shop", color: "green" }] })
await uiAt(origin)({ action: "open", path: BOARD })
check("a container that locks: its card locks, its page ends", await card("work").locator("[data-web-locked]").waitFor({ timeout: 10000 }).then(() => true, () => false) && !(await livePagesByPath())["/login"], await livePagesByPath())
check("… and no picture of it is shown", await card("work").locator("[data-web-card-picture]").count() === 0)
await shot("locked")

await app.close().catch(() => {})
server.close()
fs.rmSync(TMP, { recursive: true, force: true })
await done()
