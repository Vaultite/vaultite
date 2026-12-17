// Block an element in the desktop app's Browser: the picker, the blocked list, an agent's web-viewer.block, site styles.
// Needs the desktop app; serves its own site and filter list locally. WRITES only the throwaway vault.
//   node web/qa/elements.mjs <vault copy>
import { _electron } from "playwright-core"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { ROOT, qa, until, wait, keepAwake, uiAt } from "./lib/qa.mjs"

const { args: [VAULT], check, errs, watch, done } = await qa(import.meta.url, { chrome: false })
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "vau-elements-"))
keepAwake(600)

const server = http.createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
  res.end(`<!doctype html><title>Feed</title>
<style>body { font: 16px sans-serif; margin: 0; } my-card { display: block; margin: 12px; } .inner { padding: 20px; background: #eef; } .x9f3kq2 { height: 40px; }</style>
<div class="promo-banner" id="banner">A banner</div>
<section class="feed">
  <my-card is-sponsored id="s1"><div class="inner x9f3kq2"><span class="label">Sponsored: a boat</span></div></my-card>
  <my-card id="story"><div class="inner x9f3kq2"><span class="label">The story</span></div></my-card>
  <my-card is-sponsored id="s2"><div class="inner x9f3kq2"><span class="label">Sponsored: a car</span></div></my-card>
</section>`)
})
await new Promise((ok, fail) => { server.once("error", fail); server.listen(0, "127.0.0.1", ok) })
const SITE = `http://127.0.0.1:${server.address().port}/`

const LISTS = path.join(TMP, "lists")
fs.mkdirSync(LISTS)
fs.writeFileSync(path.join(LISTS, "filters.txt"), "/nothing-here.js$script\n")

const pluginsFile = path.join(VAULT, ".vaultite/plugins.json")
const plugins = fs.existsSync(pluginsFile) ? JSON.parse(fs.readFileSync(pluginsFile, "utf8")) : {}
fs.mkdirSync(path.dirname(pluginsFile), { recursive: true })
fs.writeFileSync(pluginsFile, JSON.stringify({ ...plugins, enabled: [...(plugins.enabled ?? []).filter((x) => x !== "web-viewer"), "web-viewer"],
  disabled: (plugins.disabled ?? []).filter((x) => x !== "web-viewer") }, null, 2) + "\n")
const NOTE = path.join(VAULT, ".vaultite/plugins/web-viewer/blocked-elements.md")
const STYLE = path.join(VAULT, ".vaultite/plugins/web-viewer/sites/127.0.0.1.css")
const SETTINGS = path.join(VAULT, ".vaultite/plugins/web-viewer/data.json")
const note = () => (fs.existsSync(NOTE) ? fs.readFileSync(NOTE, "utf8") : "")

const app = await _electron.launch({
  executablePath: path.join(ROOT, "node_modules/.bin/electron"), args: [ROOT, "--vault", VAULT],
  env: { ...process.env, VAULTITE_QUIET: process.env.SHOW ? "" : "1", VAULTITE_USER_DATA: path.join(TMP, "userData"), VAULTITE_LOCAL: path.join(TMP, "local"),
    VAULTITE_ADBLOCK_LISTS: LISTS },
})
const win = await app.firstWindow()
watch(win, { console: true, fail: false })
await win.waitForSelector("[role=tree]", { timeout: 60000 })
const origin = new URL(win.url()).origin
await app.evaluate(({ BaseWindow }) => { const w = BaseWindow.getAllWindows()[0]; w.setBounds({ x: 40, y: 40, width: 1280, height: 800 }); w.focus() })
const ui = (body) => uiAt(origin)(body)
const runOp = (id, params) => fetch(`${origin}/api/ops/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) }).then((r) => r.json())

const inPage = (code, world = 0) => app.evaluate(({ BaseWindow }, [code, world]) => {
  const w = BaseWindow.getAllWindows()[0]
  const v = w.contentView.children.find((x) => x.webContents && x.webContents !== w.webContents && x.getVisible())
  if (!v) return null
  return world ? v.webContents.executeJavaScriptInIsolatedWorld(world, [{ code }]) : v.webContents.executeJavaScript(code)
}, [code, world])
const input = (events) => app.evaluate(({ BaseWindow }, events) => {
  const w = BaseWindow.getAllWindows()[0]
  const v = w.contentView.children.find((x) => x.webContents && x.webContents !== w.webContents && x.getVisible())
  for (const e of events) v?.webContents.sendInputEvent(e)
}, events)
const centre = (sel) => inPage(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })()`)
const point = async (sel) => { const { x, y } = await centre(sel); await input([{ type: "mouseMove", x, y }]); return { x, y } }
const click = async (sel) => { const { x, y } = await point(sel); await input([{ type: "mouseDown", x, y, button: "left", clickCount: 1 }, { type: "mouseUp", x, y, button: "left", clickCount: 1 }]) }
const key = (keyCode) => input([{ type: "keyDown", keyCode }, { type: "keyUp", keyCode }])
const picker = () => inPage("globalThis.__vaultitePicker?.state?.() ?? null", 1020)
const seen = () => inPage(`(() => { const shown = (id) => getComputedStyle(document.getElementById(id)).display !== "none"
  return { s1: shown("s1"), s2: shown("s2"), story: shown("story"), banner: shown("banner") } })()`)
const button = win.locator("[data-web-shields]")
const menuItem = (text) => win.locator("[role^=menuitem]", { hasText: text })
const startPicker = async () => {
  await button.click()
  await menuItem(/^Block an element/).click()
  return until(async () => (await picker()) !== null, 5000)
}

await ui({ action: "open", path: `view:web/${SITE}` })
check("a page opens", await until(async () => (await inPage("location.href")) === SITE, 20000), await inPage("location.href"))
await until(() => button.count(), 10000)

check("Block an element… starts the picker in the page", await startPicker(), await picker())
await key("Escape")
check("Esc: the picker's gone, nothing hidden, nothing kept", await until(async () => (await picker()) === null, 5000)
  && JSON.stringify(await seen()) === JSON.stringify({ s1: true, s2: true, story: true, banner: true }) && !note(), [await picker(), await seen(), note()])

// (a native menu Playwright can't click: what its item tells the window, sent instead)
const pageId = Number(await win.locator("[data-web-page]").first().getAttribute("data-web-page"))
const at = await centre("#s1 .label")
await app.evaluate(({ BaseWindow }, msg) => BaseWindow.getAllWindows()[0].webContents.send("vaultite:web", msg), { type: "block", id: pageId, ...at })
check("right-click, Block element…: the picker starts with that element picked", await until(async () => (await picker())?.selector === "span.label", 5000), await picker())
await key("Escape")
await until(async () => (await picker()) === null, 5000)

await startPicker()
await point("#s1 .label")
check("pointing outlines it", await until(async () => (await picker())?.hovered, 5000), await picker())
await click("#s1 .label")
check("a click picks it by a selector that lasts (its class, not the generated one)", await until(async () => (await picker())?.selector === "span.label", 5000), await picker())
await key("Up")
check("↑ widens it to the custom element around it, by its name and kind", await until(async () => (await picker())?.selector === "my-card[is-sponsored]", 5000), await picker())
check("… what it matches still shows, marked to hide", await until(async () => /Will hide 2 elements on 127\.0\.0\.1/.test((await picker())?.status ?? ""), 5000)
  && JSON.stringify(await seen()) === JSON.stringify({ s1: true, s2: true, story: true, banner: true }), [await seen(), await picker()])
await key("P")
check("P previews: what it matches hidden, not the rest", await until(async () => JSON.stringify(await seen()) === JSON.stringify({ s1: false, s2: false, story: true, banner: true }), 5000)
  && /Previewing without 2 elements/.test((await picker())?.status ?? ""), [await seen(), await picker()])
await key("P")
check("… P again shows them", await until(async () => (await seen())?.s1 === true, 5000), await seen())
await key("Down")
check("↓ narrows back", await until(async () => (await picker())?.selector === "span.label", 5000), await picker())
await key("Up")
await until(async () => (await picker())?.selector === "my-card[is-sponsored]", 5000)
await key("Return")
const RULE = "127.0.0.1##my-card[is-sponsored]"
check("Enter keeps the rule in the blocked elements list, under its site", await until(() => note().includes(`## 127.0.0.1\n\n- \`${RULE}\``), 10000), note())
check("… the picker's gone", (await picker()) === null)
await wait(2600) // (past the picker's own preview: the rule hides them now)
check("… and they stay hidden by the rule", JSON.stringify(await seen()) === JSON.stringify({ s1: false, s2: false, story: true, banner: true }), await seen())
await inPage("location.reload()")
await wait(1500)
check("a reload: still hidden", await until(async () => JSON.stringify(await seen()) === JSON.stringify({ s1: false, s2: false, story: true, banner: true }), 10000), await seen())

await button.click()
await menuItem(/^Hidden on 127\.0\.0\.1/).hover()
const row = menuItem("my-card[is-sponsored]")
check("the Shields menu lists the site's rules", await until(() => row.count(), 5000), await win.locator("[role=menu]").allInnerTexts().catch(() => []))
await row.click()
check("a click shows it again, without a reload", await until(async () => (await seen())?.s1 === true && (await seen())?.s2 === true, 10000), await seen())
check("… and takes it out of the list", await until(() => !note().includes(RULE), 10000), note())

await runOp("web-viewer.block", { rule: ".promo-banner", site: "127.0.0.1" })
check("an agent's rule (web-viewer.block) hides at once", await until(async () => (await seen())?.banner === false, 10000) && note().includes("127.0.0.1##.promo-banner"), [await seen(), note()])
await runOp("web-viewer.unblock", { rule: "127.0.0.1##.promo-banner" })
check("… and unblock shows it again", await until(async () => (await seen())?.banner === true, 10000) && !note().includes("promo-banner"), [await seen(), note()])
await runOp("web-viewer.block", { rule: "##.promo-banner" })
check("a rule for every site (a class's, matched by what the page has) hides at once too", await until(async () => (await seen())?.banner === false, 10000) && note().includes("## Every site"), [await seen(), note()])
await runOp("web-viewer.unblock", { rule: "##.promo-banner" })
check("… and is taken back", await until(async () => (await seen())?.banner === true, 10000), await seen())

const looks = () => inPage(`(() => { const css = (sel, p) => getComputedStyle(document.querySelector(sel))[p]
  const v = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()
  return { card: css("#story .inner", "backgroundColor"), banner: css("#banner", "color"), bg: v("--vault-background"), scheme: v("--vault-color-scheme") } })()`)
const EEF = "rgb(238, 238, 255)"
check("no style: the site as it made it", (await looks())?.card === EEF && !(await looks())?.bg, await looks())
fs.mkdirSync(path.dirname(STYLE), { recursive: true })
fs.writeFileSync(STYLE, ".inner { background: var(--vault-background) }\n#banner { color: rgb(1, 2, 3) }\n")
check("a site's style applies at once, over the page's own, with the vault's look", await until(async () => {
  const l = await looks()
  return l?.banner === "rgb(1, 2, 3)" && l.card !== EEF && !!l.bg && /^(light|dark)$/.test(l.scheme)
}, 10000), await looks())
await inPage("location.reload()")
await wait(1500)
check("a reload: still styled, from its first paint", await until(async () => (await looks())?.banner === "rgb(1, 2, 3)", 10000), await looks())
const appearance = path.join(VAULT, ".vaultite/appearance.json")
const look = fs.existsSync(appearance) ? JSON.parse(fs.readFileSync(appearance, "utf8")) : {}
const was = (await looks())?.scheme, other = was === "dark" ? "light" : "dark"
fs.writeFileSync(appearance, JSON.stringify({ ...look, theme: other }, null, 2) + "\n")
check("the vault's look changing (light, dark) reaches the page", await until(async () => (await looks())?.scheme === other, 10000), await looks())
fs.writeFileSync(appearance, JSON.stringify(look, null, 2) + "\n")
await button.click()
check("the Shields menu has the site's style, on", await until(() => menuItem("Style for 127.0.0.1").count(), 5000)
  && (await menuItem("Style for 127.0.0.1").getAttribute("aria-checked")) === "true", await win.locator("[role=menu]").allInnerTexts().catch(() => []))
await menuItem("Style for 127.0.0.1").click()
check("turned off: the site as it made it, without a reload", await until(async () => (await looks())?.banner !== "rgb(1, 2, 3)" && (await looks())?.card === EEF, 10000), await looks())
await button.click()
await menuItem("Style for 127.0.0.1").click()
check("… and on again", await until(async () => (await looks())?.banner === "rgb(1, 2, 3)", 10000), await looks())
fs.rmSync(STYLE)
check("its file gone: the site as it made it", await until(async () => (await looks())?.card === EEF, 10000), await looks())
await button.click()
await menuItem("Style this site…").click()
const editor = win.locator("[data-site-style]:visible")
const styleButton = (name) => editor.getByRole("button", { name, exact: true })
const source = editor.getByLabel("Site CSS")
const bodyColor = () => inPage("getComputedStyle(document.body).color")
const paper = "rgb(65, 51, 39)"
check("Style this site opens the visual controls without creating a file", await until(() => styleButton("Paper").isVisible(), 5000)
  && !fs.existsSync(STYLE) && !(await source.count()))
await styleButton("Paper").click()
check("a palette previews in the live page", await until(async () => await bodyColor() === paper) && !fs.existsSync(STYLE), await bodyColor())
await editor.getByRole("switch").click()
check("Preview off shows the original", await until(async () => await bodyColor() !== paper), await bodyColor())
await styleButton("Cancel").click()
check("Cancel leaves no file or preview", !fs.existsSync(STYLE) && (await bodyColor()) !== paper)
await ui({ action: "command", id: "web:edit-style" })
await styleButton("Paper").click()
await editor.getByRole("radio", { name: "CSS" }).click()
const manual = "#banner { color: rgb(7, 8, 9) }"
await source.fill((await source.inputValue()) + manual)
check("manual CSS previews too", await until(async () => (await looks())?.banner === "rgb(7, 8, 9)"), await looks())
await editor.getByRole("radio", { name: "Visual" }).click()
await styleButton("Serif").click()
await styleButton("Save").click()
check("saving a visual edit keeps manual CSS", await until(() => fs.existsSync(STYLE) && fs.readFileSync(STYLE, "utf8").includes(manual)
  && fs.readFileSync(STYLE, "utf8").includes("Georgia")), await looks())
await until(async () => await bodyColor() === paper && !(await editor.count()))
await button.click()
await menuItem("Edit style…").click()
check("reopening starts in Visual with the saved font", await styleButton("Serif").getAttribute("aria-pressed") === "true")
await styleButton("Reset visual edits").click()
check("reset keeps manual CSS", await until(async () => (await looks())?.banner === "rgb(7, 8, 9)" && (await bodyColor()) !== paper), await looks())
await styleButton("Cancel").click()
check("Cancel restores the saved style", await until(async () => await bodyColor() === paper), await bodyColor())

const SUB = `http://docs.localhost:${server.address().port}/`
const SUBSTYLE = path.join(VAULT, ".vaultite/plugins/web-viewer/sites/docs.localhost.css")
const unstyled = () => JSON.parse(fs.existsSync(SETTINGS) ? fs.readFileSync(SETTINGS, "utf8") : "{}").unstyled ?? []
fs.writeFileSync(SUBSTYLE, "#banner { color: rgb(4, 5, 6) }\n")
await inPage(`location.href = ${JSON.stringify(SUB)}`)
check("a subdomain with a style of its own opens, styled", await until(async () => (await inPage("location.href")) === SUB && (await looks())?.banner === "rgb(4, 5, 6)", 20000), await looks())
await button.click()
check("… the Shields menu has its style, by its host, on", await until(() => menuItem("Style for docs.localhost").count(), 5000)
  && (await menuItem("Style for docs.localhost").getAttribute("aria-checked")) === "true", await win.locator("[role=menu]").allInnerTexts().catch(() => []))
await menuItem("Style for docs.localhost").click()
check("… turned off there: kept by its host", await until(async () => (await looks())?.banner !== "rgb(4, 5, 6)", 10000) && unstyled().includes("docs.localhost"), unstyled())
fs.rmSync(SUBSTYLE)
await until(async () => {
  await button.click()
  if (await until(() => menuItem("Style this site…").count(), 1000)) return true
  await win.keyboard.press("Escape")
}, 10000)
await menuItem("Style this site…").click()
await styleButton("Vault").click()
await styleButton("Save").click()
check("Style this site… on a subdomain makes its host's file, not its parent site's", await until(() => fs.existsSync(SUBSTYLE) && !unstyled().includes("docs.localhost"), 10000)
  && !fs.existsSync(path.join(VAULT, ".vaultite/plugins/web-viewer/sites/localhost.css")), [fs.existsSync(SUBSTYLE), unstyled()])

console.log(errs.length ? `page errors:\n${errs.slice(0, 5).join("\n")}` : "no page errors")
await app.close()
server.close()
fs.rmSync(TMP, { recursive: true, force: true })
await done()
