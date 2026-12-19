// Workspaces dragged: one by its heading on the Workspaces page, to another's place; the switcher's Workspaces row, as its button, beside a page and among the tabs.
//   node web/qa/workspacedrag.mjs <base url> <vault path>
import { apiAt, qa, until, workspaceKey } from "./lib/qa.mjs"
import { app } from "./lib/app.mjs"
import { clearWorkspaces, workspaces } from "./lib/wsfiles.mjs"
// Paths: plugins/core/workspaces/AllTabs.tsx, plugins/core/workspaces/List.tsx, plugins/core/workspaces/shownorder.ts, web/src/components/Board.tsx, web/src/core/laneorder.ts, web/src/core/slide.ts
const { args: [B], browser, check, watch, noErrors, done } = await qa(import.meta.url)
const api = apiAt(B)
const DIR = "Qa lanes"
const T = (id, name) => ({ id, root: { id: `p${id}`, to: `file:${DIR}/${name}.md` }, focus: `p${id}` })
const page = watch(await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage(), { console: true, ignore: /favicon|Failed to load resource|WebSocket/ }), ui = app(page)
const SWITCHER = "aside [data-workspace-switcher]"
const lit = () => page.$eval(SWITCHER, (e) => e.getAttribute("data-workspace-switcher")).catch(() => null)
const strip = () => page.$$eval("[data-tab-strip] [role=tab]", (els) => els.map((t) => t.innerText.trim()))
const active = () => page.$eval("[data-tab-strip] [role=tab][aria-selected=true]", (e) => e.innerText.trim()).catch(() => null)
const card = (n) => page.locator(`[data-all-tabs-workspace='${n}']`)
const pagesOpen = () => page.locator("[data-all-tabs]:visible").count()

try {
  await api("POST", "ops/plugin.enable", { id: "workspaces" })
  clearWorkspaces(B)
  for (const n of ["Trip ideas", "Standup", "Budget 2027"]) await api("POST", "file", { path: `${DIR}/${n}.md`, text: `# ${n}\n` })
  for (const [i, name, tabs] of [[1, "Personal", ["Trip ideas"]], [2, "Work", ["Standup", "Budget 2027"]], [3, "Vaultite app", []]])
    await api("PUT", `workspaces/${i}`, { name, layout: { active: `t${i}0`, tabs: tabs.map((t, k) => T(`t${i}${k}`, t)) } })
  await page.goto(B); await page.waitForSelector(SWITCHER); await ui.idle()
  await page.keyboard.press(workspaceKey(2)); await until(async () => (await lit()) === "2", 6000); await ui.idle()
  await page.keyboard.press(workspaceKey(0)); await page.waitForSelector("[data-all-tabs]"); await ui.idle()

  const laneNames = () => page.locator("[data-all-tabs-workspace] [data-all-tabs-name]").allInnerTexts().then((t) => t.map((x) => x.trim()).join())
  const savedNames = () => workspaces(B).flatMap((w) => (w?.name ? [w.name] : [])).join()
  const dragLane = async (from, to) => {
    const a = await card(from).locator("[data-all-tabs-name]").boundingBox(), b = await card(to).boundingBox()
    await page.mouse.move(a.x + 10, a.y + a.height / 2); await page.mouse.down()
    await page.mouse.move(a.x + 18, a.y + a.height / 2 + 6, { steps: 3 })
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 }); await ui.idle()
    const shown = (await page.locator("[data-all-tabs-board][data-drop-preview]").count()) && (await page.locator("[data-drag-ghost]").innerText()).replace(/\s+/g, " ").trim()
    await page.mouse.up(); await ui.idle()
    return shown
  }
  let laneSaid
  const onScreen = (await active()) ?? ""
  check("a workspace dragged by its name over the first: the others make way, its name and new number at the pointer", (laneSaid = await dragLane(3, 1)) === "Vaultite app Make it 1", laneSaid)
  check("...dropped: it takes that place, saved, and no name opens to type", !!(await until(async () => (await laneNames()) === "Vaultite app,Personal,Work" && savedNames() === "Vaultite app,Personal,Work", 6000))
    && !(await page.locator("[data-all-tabs-head] input").count()), [await laneNames(), savedNames()])
  check("...this workspace goes with its new number, its tab still on screen", (await lit()) === "3" && (await active()) === onScreen, [await lit(), await active()])
  await page.setViewportSize({ width: 900, height: 800 }); await ui.idle()
  const tops = await page.$$eval("[data-all-tabs-workspace]", (els) => new Set(els.map((e) => e.getBoundingClientRect().top)).size)
  await dragLane(1, 3)
  check("...and from one row of lanes to another, back to the end", tops > 1 && !!(await until(async () => (await laneNames()) === "Personal,Work,Vaultite app" && savedNames() === "Personal,Work,Vaultite app", 6000)), [tops, await laneNames(), savedNames()])
  await page.setViewportSize({ width: 1280, height: 800 }); await ui.idle()
  await page.locator("[data-all-tabs] input").fill("trip"); await ui.idle()
  check("while filtering, no workspace drags", !(await dragLane(1, 1)) && savedNames() === "Personal,Work,Vaultite app", savedNames())
  await page.keyboard.press("Escape"); await page.locator("[data-all-tabs] input").fill(""); await ui.idle()

  const dragRow = async (x, y) => {
    await page.click(SWITCHER); await page.waitForSelector("[data-workspace-list] [data-workspace-all]")
    const r = await page.locator("[data-workspace-list] [data-workspace-all]").boundingBox()
    await page.mouse.move(r.x + 40, r.y + r.height / 2); await page.mouse.down()
    await page.mouse.move(r.x + 50, r.y + r.height / 2 + 8, { steps: 4 }); await page.mouse.move(x, y, { steps: 12 }); await ui.idle()
  }
  await page.keyboard.press(workspaceKey(2)); await page.waitForSelector("[data-tab-strip]"); await ui.idle()
  await page.locator("[data-tab-strip] [role=tab]", { hasText: "Standup" }).click(); await ui.idle()
  const single = (await pagesOpen()) === 0, pane = await page.locator("[data-pane-body]:visible").first().boundingBox()
  await dragRow(pane.x + pane.width - 30, pane.y + pane.height / 2)
  check("the switcher's Workspaces row drags as its button does: the list gone, the half it would take shown", !(await page.locator("[data-workspace-list]").count()) && !!(await until(() => page.locator("[data-drag-shape=page]").count(), 3000)))
  await page.mouse.up(); await ui.idle()
  check("...dropped on a pane's edge: the Workspaces page beside it", single && !!(await until(async () => (await pagesOpen()) === 1 && (await page.locator("[data-pane-body]:visible").count()) === 2, 6000)), [single, await pagesOpen()])
  const tabsBefore = await strip(), end = await page.locator("[data-tab-strip] [role=tab]").last().boundingBox()
  await dragRow(end.x + end.width - 4, end.y + end.height / 2); await page.mouse.up(); await ui.idle()
  check("...dropped among the tabs: its tab is there, on this workspace", !!(await until(async () => (await strip()).at(-1) === "Workspaces" && (await active()) === "Workspaces", 6000)) && (await lit()) === "2", [tabsBefore, await strip()])

  noErrors()
} catch (e) {
  check(String(e), false)
} finally {
  await browser.close()
  await api("DELETE", `file?path=${encodeURIComponent(DIR)}`).catch(() => {})
  clearWorkspaces(B)
}
await done()
