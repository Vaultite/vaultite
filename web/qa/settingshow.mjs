// settings.show opens Settings at a setting, companion.see reads it and its sheets, AI shows the companion's rows and the page behind them. Throwaway server only.
//   node web/qa/settingshow.mjs <base url> [out dir] (core/settingsfind.ts, core/pluginSettings.ts, components/AiSettings.tsx, components/SettingsPage.tsx, pages/Settings.tsx, plugins/core/companion/AiRows.tsx, plugins/core/companion/panes.ts)
import { mkdirSync } from "node:fs"
import { app as appOf } from "./lib/app.mjs"
import { SHOTS, apiAt, qa, until } from "./lib/qa.mjs"

const { args: [B, OUT = SHOTS], browser, check, watch, done } = await qa(import.meta.url)
mkdirSync(OUT, { recursive: true })
const api = apiAt(B)
const op = (id, params) => api("POST", `ops/${id}`, params)
const was = await api("GET", "config/plugin/companion")
await op("settings.set", { name: "plugins", values: { ai: null } })

async function open(w, h, mobile = false) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile })
  const page = watch(await ctx.newPage(), { label: `${w}` })
  await page.goto(B)
  await page.waitForSelector("main", { timeout: 30000 })
  await until(async () => ((await api("GET", "ui"))?.windows ?? 0) > 0, 10000)
  await appOf(page).idle()
  return { ctx, page }
}
const PART = '[data-ai-part="companion:ai"]'
const flashed = (page, sel) => until(() => page.locator(`${sel}.reveal-flash`).count(), 5000)

try {
  const { ctx, page } = await open(1280, 800)
  const r = await op("settings.show", { setting: "summoned_model" })
  check("settings.show summoned_model: found, in AI", r.found && r.where === "AI", r)
  check("...the AI section, its row flashed in the companion's part", !!(await flashed(page, `${PART} [data-setting="summoned_model"]`)))
  check("...the part comes from the plugin, after the coding agents", await page.evaluate(() => { const a = document.querySelector("[data-ai-agents]"), c = document.querySelector('[data-ai-part="companion:ai"]'); return !!a && !!c && !a.contains(c) && !!(a.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) }))
  check("...with its page and its other settings behind rows", (await page.locator(`${PART} [data-settings-open]`).count()) === 2)
  check("...and no page of its own in Settings' list", !(await page.locator('[data-settings-nav^="companion:"]').count()))
  await page.screenshot({ path: `${OUT}settingshow-ai.png` })

  const seen = await op("companion.see", {})
  check("companion.see reads Settings: its words", /Talk key model/.test(seen.text ?? "") && /Coding agents/.test(seen.text ?? ""), seen.text?.slice(0, 300))
  check("...and its controls' states", /switch "Use AI": on/.test(seen.text ?? ""), seen.text?.slice(-400))

  for (const [said, where] of [["dark mode", "Appearance"], ["Model for summoned asks", "AI"], ["companion.agent", "AI"], ["companion.voice", "Companion"], ["density", "Appearance"]]) {
    const s = await op("settings.show", { setting: said })
    check(`settings.show "${said}": ${where}`, s.found && s.where === where, s)
  }
  const none = await op("settings.show", { setting: "no-such-setting-here" })
  check("a name nothing matches: an error", !!none.error, none)

  await op("settings.show", { setting: "summoned_model" })
  await flashed(page, `${PART} [data-setting="summoned_model"]`)
  const a = await op("companion.act", { action: "click", find: "Talk key model" })
  check("act opens the row's menu: its models and effort", a.ok && (await page.locator("[role=menu] [role=menuitemradio]", { hasText: "Haiku" }).count()) === 1 &&
    (await page.locator("[role=menu] [role=radiogroup]").count()) === 1, a)
  const b = await op("companion.act", { action: "click", find: "Haiku" })
  check("act picks Haiku: the row says it", b.ok && /Haiku/.test(await page.locator(`${PART} [data-setting="summoned_model"]`).innerText()), b)
  check("...and it's saved", await until(async () => (await api("GET", "config/plugin/companion"))?.summoned_model === "haiku", 4000))

  const c = await op("settings.show", { setting: "companion.celebrate" })
  check("settings.show a setting its page draws: the page behind AI, its row flashed", c.found && c.where === "AI" && !!(await flashed(page, '[data-settings-page="companion:character"] [data-setting="celebrate"]')), c)
  check("...AI stays lit in the list", (await page.locator('[data-settings-nav="ai"]').getAttribute("aria-current")) === "page")
  await page.locator('[data-settings-crumb="ai"]').click()
  check("...and its way back is AI", !!(await until(() => page.locator('[data-settings-section="ai"]').count(), 3000)))
  await page.locator(`${PART} [data-settings-open="character"]`).click()
  check("the Character and cursor row opens that page", !!(await until(() => page.locator('[data-settings-section="companion:character"] [data-companion-look]').count(), 5000)))
  await page.locator('[data-settings-crumb="ai"]').click()
  await page.locator(`${PART} [data-settings-open=""]`).click()
  const sheetSel = '[data-settings-section="plugin:companion"] [data-plugin-settings-sheet="companion"]'
  check("More settings opens the companion's settings, back to AI", !!(await until(() => page.locator(sheetSel).count(), 5000)) && (await page.locator('[data-settings-crumb="ai"]').count()) === 1)
  const kept = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} [data-setting]`)].map((el) => el.getAttribute("data-setting")), sheetSel)
  check("...each setting in one place: the form leaves out what AI and the page draw", kept.includes("mode") && !["agent", "summoned_model", "summoned_effort", "character", "cursor", "celebrate", "mood", "turn"].some((k) => kept.includes(k)), kept)

  for (const [said, where, member] of [["terminal.shell", "terminal", "terminal"], ["history.keep_days", "files", "history"]]) {
    const h = await op("settings.show", { setting: said })
    check(`an always-on plugin's settings are in its section: ${said} in ${where}`, h.found && !!(await until(() => page.locator(`[data-settings-section="${where}"] [data-settings-member="${member}"]`).count(), 4000)), h)
  }
  const pr = await op("settings.show", { setting: "Organize tabs prompt" })
  check("settings.show a prompt: its row on the Prompts page behind AI", pr.found && pr.where === "AI" && !!(await flashed(page, '[data-settings-section="prompts"] [data-settings-row="prompt-tabs.organize"]')), pr)
  await page.locator('[data-settings-crumb="ai"]').click()
  check("...which AI's Prompts row opens", (await page.locator('[data-settings-section="ai"] [data-settings-row="prompts"]').count()) === 1)
  await ctx.close()

  const phone = await open(390, 844, true)
  const p = await op("settings.show", { setting: "companion.voice" })
  check("phone: settings.show opens the Companion sheet at Voice", p.found && !!(await flashed(phone.page, '[data-plugin-settings-sheet="companion"] [data-setting="voice"]')), p)
  let sheet = null
  check("...companion.see reads the sheet over the window", !!(await until(async () => { sheet = await op("companion.see", {}); return sheet.kind === "sheet" && /Talk keys/.test(sheet.text ?? "") }, 5000)), sheet)
  await phone.page.screenshot({ path: `${OUT}settingshow-phone.png` })
  const k = await op("settings.show", { setting: "companion.celebrate" })
  check("phone: a setting its page draws opens that page's sheet", k.found && !!(await flashed(phone.page, '[data-settings-page="companion:character"] [data-setting="celebrate"]')), k)
  await phone.ctx.close()
} finally {
  await op("settings.set", { name: "plugin/companion", values: { summoned_model: was?.summoned_model ?? null } })
}
await done()
