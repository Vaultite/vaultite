//   node web/qa/agentcontainers.mjs <vault copy>
import { _electron } from "playwright-core"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { ROOT, qa, until, uiAt } from "./lib/qa.mjs"

const { args: [VAULT], check, watch, done } = await qa(import.meta.url, { chrome: false })
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "vau-agentcontainers-")), DATA = path.join(VAULT, ".vaultite/plugins/web-viewer/data.json")
fs.mkdirSync(path.dirname(DATA), { recursive: true })
fs.writeFileSync(DATA, JSON.stringify({ containers: [
  { id: "personal", name: "Personal", color: "blue" },
  { id: "bot", name: "Lighthouse bot", color: "green", sites: ["linear.app"], agents: "act" },
] }))
const FIX = { "c-personal": [{ site: "github.com", account: "alicepark" }], "c-bot": [{ site: "x.com", account: "@lighthousebot" }] }

const app = await _electron.launch({
  executablePath: path.join(ROOT, "node_modules/.bin/electron"), args: [ROOT, "--vault", VAULT],
  env: { ...process.env, VAULTITE_QUIET: process.env.SHOW ? "" : "1", VAULTITE_USER_DATA: path.join(TMP, "userData"), VAULTITE_LOCAL: path.join(TMP, "local") },
})
const win = await app.firstWindow()
watch(win, { console: true, fail: false })
await win.waitForSelector("[role=tree]", { timeout: 60000 })
await app.evaluate(({ BaseWindow, ipcMain }, fix) => {
  BaseWindow.getAllWindows()[0].setBounds({ x: 40, y: 40, width: 1280, height: 860 })
  ipcMain.removeHandler("web:sites")
  ipcMain.handle("web:sites", (_e, prof) => fix[prof] ?? [])
}, FIX)
const ui = uiAt(new URL(win.url()).origin)
const bot = () => JSON.parse(fs.readFileSync(DATA, "utf8")).containers.find((c) => c.id === "bot")
const lane = win.locator("[data-web-logins-list] [data-web-logins-section=bot]"), group = win.locator("[data-web-sites-view] [data-web-agents-only]")
const anyLane = win.locator("[data-web-logins-section=bot]"), item = (name) => win.locator("[role^=menuitem]", { hasText: name })
const options = async (at) => { await at.locator("[data-web-logins-heading]").hover(); await at.locator("[data-web-logins-heading] button").click() }
const items = () => win.locator("[role^=menuitem]").allInnerTexts()

await ui({ action: "command", id: "web:sites-tab" })
await lane.waitFor({ timeout: 15000 })
check("no Agents group while no container is only for agents", (await group.count()) === 0)

await options(win.locator("[data-web-logins-section=personal]"))
await item(/^Agent access/).waitFor()
check("Only for agents is offered only where agents have access", (await item(/^Only for agents/).count()) === 0, await items())
await win.keyboard.press("Escape")
await options(lane)
await item(/^Only for agents/).click()
check("ticked: kept in the vault's settings", await until(async () => bot().agentsOnly === true, 5000), bot())
await win.keyboard.press("Escape")
check("… it leaves the board for a folded Agents group", await until(async () => (await lane.count()) === 0 && (await group.getAttribute("data-web-agents-only")) === "1" && (await anyLane.count()) === 0, 5000))
check("… and the header's count", /1 account in 2 containers/.test(await win.locator("[data-web-sites-view] header").innerText()), await win.locator("[data-web-sites-view] header").innerText())

await win.locator("[data-web-sites-view] input").fill("lighthousebot")
check("a filter finds its sites, folded or not", await until(async () => (await anyLane.locator("[data-web-site='x.com']").count()) === 1, 5000))
await win.locator("[data-web-sites-view] input").fill("github")
check("… and shows no empty Agents group for another's", await until(async () => !(await group.locator("text=Agents").isVisible().catch(() => false)), 5000))
await win.locator("[data-web-sites-view] input").fill("")

await group.locator("button[aria-expanded]").first().click()
check("unfolded: it's there with its sites", await until(async () => (await anyLane.locator("[data-web-site='x.com']").count()) === 1, 5000))
check("… without the site it would open for the user", (await anyLane.locator("[data-web-site='linear.app']").count()) === 0)

await ui({ action: "open", path: "view:web/https://linear.app/" })
const box = win.locator("[data-web-page] [data-web-container]:visible")
await box.waitFor({ timeout: 15000 })
check("its site opens in no container for the user", (await box.getAttribute("data-web-container")) === "", await box.getAttribute("data-web-container"))
await box.click()
await item(/^No container/).waitFor()
check("the address bar's menu offers the user's containers only", (await items()).some((t) => t.startsWith("Personal")) && !(await items()).some((t) => t.startsWith("Lighthouse bot")), await items())
await win.keyboard.press("Escape")

await ui({ action: "command", id: "web:sites-tab" })
await options(anyLane)
await item(/^Only for agents/).click()
check("unticked, it's back on the board and the group goes", await until(async () => !bot().agentsOnly && (await lane.count()) === 1 && (await group.count()) === 0, 5000), bot())
await app.close()
fs.rmSync(TMP, { recursive: true, force: true })
done()
