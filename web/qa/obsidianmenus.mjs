// oxlint-disable-next-line vaultite/comment-lines -- qa() reads its arguments from this usage line
//   node web/qa/obsidianmenus.mjs <base url> (Obsidian plugins' menu items: web/src/components/FileActions.ts, FileTree.tsx)
import fs from "node:fs"
import path from "node:path"
import { officialPlugins } from "../../tools/qa_plugins.ts"
import { apiAt, qa, until } from "./lib/qa.mjs"
import { app } from "./lib/app.mjs"
const { args: [B], browser, check, watch, done } = await qa(import.meta.url)
const api = apiAt(B, { "X-Vaultite-Client": "app/qa" })
const VAULT = (await api("GET", "vault")).path
const at = (rel) => path.join(VAULT, rel)
const D = "Qa menus", ID = "menu-probe"

const MAIN = `const { Plugin, TFolder } = require("obsidian")
module.exports = class extends Plugin {
  onload() {
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => {
      if (file instanceof TFolder) menu.addItem((i) => i.setTitle("Create a story here").setIcon("book-open").setSection("action")
        .onClick(() => this.app.vault.create(file.path + "/Story.md", "# Story\\n")))
      else menu.addItem((i) => i.setTitle("Stamp this note").setIcon("stamp").onClick(() => this.app.vault.append(file, "stamped\\n")))
    }))
    this.registerEvent(this.app.workspace.on("files-menu", (menu, files) => menu.addItem((i) => i.setTitle("Stamp " + files.length + " items")
      .onClick(() => this.app.vault.create("${D}/Stamped.md", files.map((f) => f.path).join("\\n"))))))
    this.registerEvent(this.app.workspace.on("editor-menu", (menu) => menu.addItem((i) => i.setTitle("Probe the editor"))))
  }
}
`
fs.rmSync(at(D), { recursive: true, force: true })
fs.mkdirSync(at(`${D}/Book`), { recursive: true })
fs.writeFileSync(at(`${D}/One.md`), "One.\n")
fs.writeFileSync(at(`${D}/Two.md`), "Two.\n")
fs.mkdirSync(at(`.obsidian/plugins/${ID}`), { recursive: true })
fs.writeFileSync(at(`.obsidian/plugins/${ID}/manifest.json`), JSON.stringify({ id: ID, name: "Menu probe", version: "1.0.0", minAppVersion: "1.0.0", description: "A made-up plugin.", author: "Alice Park" }))
fs.writeFileSync(at(`.obsidian/plugins/${ID}/main.js`), MAIN)
fs.writeFileSync(at(".obsidian/community-plugins.json"), JSON.stringify([ID]))
await api("POST", "ops/plugin.install", { source: path.join(officialPlugins(), "plugin-compat") })
await api("POST", "ops/plugin.enable", { id: "plugin-compat" })
const on = await api("POST", "plugin-compat/enable", { id: ID, on: true })
check("the plugin is on and allowed", on?.allowed, on)

const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = watch(await ctx.newPage(), { console: true })
const { idle, menu } = app(page)
const row = (p) => page.locator(`aside [role=tree] div[data-tree-path="${p}"]`).first()
const labels = (fn, arg) => page.evaluate(([fn, arg]) => window.__vaultite.modules["@vaultite"][fn](arg).flatMap(function all(i) { return [i.label, ...(i.items ?? []).flatMap(all)] }), [fn, arg])
await page.goto(B)
check("the plugin loads", await until(() => page.evaluate((id) => !!window.app?.plugins?.plugins?.[id], ID), 60_000, 300))
await idle()
await row(D).locator("button").first().click()
await idle()

await menu.context(row(`${D}/Book`))
check("a folder's right-click in the tree: the plugin's item", (await menu.items()).includes("Create a story here"), await menu.items())
await menu.pick("Create a story here")
check("it runs: the folder's story written", await until(() => fs.existsSync(at(`${D}/Book/Story.md`)), 8000))

await menu.context(row(`${D}/One.md`))
check("a file's right-click in the tree: the plugin's item", (await menu.items()).includes("Stamp this note"), await menu.items())
await menu.pick("Stamp this note")
check("it runs on that file", await until(() => fs.readFileSync(at(`${D}/One.md`), "utf8").includes("stamped"), 8000))

check("a file's menu elsewhere (a tab, an embed): the plugin's item", (await labels("fileMenu", `${D}/Two.md`)).includes("Stamp this note"))
check("a folder's menu elsewhere (its page, a pin): the plugin's item", (await labels("folderMenu", `${D}/Book`)).includes("Create a story here"))
check("a file's item isn't on a folder's menu", !(await labels("folderMenu", `${D}/Book`)).includes("Stamp this note"))

await row(`${D}/One.md`).click()
await row(`${D}/Two.md`).click({ modifiers: ["Shift"] })
await idle()
await menu.context(row(`${D}/Two.md`))
check("a selection's right-click: the plugin's files-menu item", (await menu.items()).includes("Stamp 2 items"), await menu.items())
await menu.pick("Stamp 2 items")
const stamped = () => { try { return fs.readFileSync(at(`${D}/Stamped.md`), "utf8") } catch { return "" } }
check("it runs on both", await until(() => stamped().includes(`${D}/One.md\n${D}/Two.md`), 8000), stamped())

await menu.close()
await row(`${D}/One.md`).click()
await page.locator(".cm-content").first().waitFor()
await idle()
await menu.context(page.locator(".cm-content").first())
check("an editor's right-click: the plugin's editor-menu item", (await menu.items()).includes("Probe the editor"), await menu.items())
await menu.close()

fs.rmSync(at(D), { recursive: true, force: true })
fs.rmSync(at(`.obsidian/plugins/${ID}`), { recursive: true, force: true })
await done()
