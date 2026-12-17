// The look: Colour scheme…, Monospace font… and Theme… preview as the selection moves (saved on Enter), a setting of a
// few values is one picker in the palette, and newtab.json's page on a new tab.
// WRITES appearance.json and newtab.json: throwaway only.
//   node web/qa/looks.mjs <base url> <vault path> [out dir]
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { qa, until, wait } from "./lib/qa.mjs"
const { args: [B, VAULT, OUT = "/tmp/looks-shots/"], browser, check, watch, done } = await qa(import.meta.url)
mkdirSync(OUT, { recursive: true })

const conf = (name) => path.join(VAULT, `.vaultite/${name}.json`)
const keep = Object.fromEntries(["appearance", "newtab"].map((n) => [n, existsSync(conf(n)) ? readFileSync(conf(n), "utf8") : null]))
const json = (name) => { try { return JSON.parse(readFileSync(conf(name), "utf8")) } catch { return {} } }
const base = B.replace(/\/$/, "")
const MOD = process.platform === "darwin" ? "Meta" : "Control"

try {
  writeFileSync(conf("appearance"), JSON.stringify({ ...json("appearance"), scheme: "gruvbox", theme: "dark" }))
  rmSync(conf("newtab"), { force: true })
  const page = watch(await browser.newPage({ viewport: { width: 1280, height: 800 } }))
  // (a playground asks once whether Activity may write recaps: not now)
  const calm = async () => { const no = page.getByRole("button", { name: "Not now" }); if (await no.count()) await no.first().click() }
  await page.goto(`${base}/`)
  await page.waitForSelector("[aria-label='New tab']", { timeout: 30000 })
  await wait(1500)
  await calm()
  const scheme = () => page.evaluate(() => document.documentElement.dataset.scheme ?? "default")
  const command = async (name) => {
    await page.keyboard.press(`${MOD}+P`)
    await page.waitForSelector("[role=dialog] input, [role=combobox]", { timeout: 5000 })
    await page.keyboard.type(name)
    await wait(300)
    await page.keyboard.press("Enter")
    await wait(400)
  }

  // The scheme picker: moving previews, Esc goes back, Enter saves.
  await page.keyboard.press(`${MOD}+P`)
  const query = page.getByRole("combobox").first()
  for (const text of ["color", "colour", "color scheme"]) {
    await query.fill(text)
    check(`${text} finds the gallery first`, await until(async () => (await page.getByRole("option").first().innerText()).includes("Change color scheme")))
  }
  await query.press("Enter")
  const tiles = page.getByRole("dialog").getByRole("radio")
  check("every scheme in the gallery, the one in use checked", await until(async () => (await tiles.count()) >= 16 && await tiles.first().getAttribute("aria-checked") === "true"))
  await page.getByRole("radio", { name: "Nord", exact: true }).hover()
  check("hover previews without saving", await until(async () => (await scheme()) === "nord") && json("appearance").scheme === "gruvbox")
  await page.mouse.move(1, 1)
  check("leaving the gallery restores the saved scheme", await until(async () => (await scheme()) === "gruvbox"))
  await page.keyboard.press("ArrowDown")
  const shown = await until(async () => { const s = await scheme(); return s !== "gruvbox" ? s : null })
  check("moving shows the app in the next scheme", !!shown && shown !== "gruvbox", shown)
  check("nothing is saved while moving", json("appearance").scheme === "gruvbox", json("appearance"))
  await page.screenshot({ path: `${OUT}scheme-preview.png` })
  await page.keyboard.press("Escape")
  check("Esc goes back to the saved scheme", await until(async () => (await scheme()) === "gruvbox"), await scheme())
  await command("Colour scheme")
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowDown")
  const picked = await until(async () => {
    const id = await page.locator("dialog [role=radio]:focus").getAttribute("value")
    return id && (await scheme()) === id && id
  })
  await page.keyboard.press("Enter")
  check("Enter keeps it", await until(() => json("appearance").scheme === picked) && (await scheme()) === picked, [picked, json("appearance").scheme])

  // A font's picker, the same way (the whole app's --font-code, terminals' too).
  const codeFont = () => page.evaluate(() => document.documentElement.style.getPropertyValue("--font-code"))
  const before = await codeFont()
  await command("Monospace font")
  check("the font picker lists this device's fonts", await until(async () => (await page.locator("[role=option]").count()) >= 2))
  await page.keyboard.press("ArrowDown")
  const font = await until(async () => { const f = await codeFont(); return f !== before ? f : null })
  check("moving shows the app in the next font", !!font, font)
  check("no font is saved while moving", !json("appearance").monoFont, json("appearance"))
  await page.screenshot({ path: `${OUT}font-preview.png` })
  await page.keyboard.press("Escape")
  check("Esc goes back to the saved font", await until(async () => (await codeFont()) === before), await codeFont())
  await command("Monospace font")
  await page.keyboard.press("ArrowDown")
  await wait(300)
  const pickedFont = await codeFont()
  await page.keyboard.press("Enter")
  check("Enter keeps the font", await until(() => !!json("appearance").monoFont && pickedFont.includes(json("appearance").monoFont)) && (await codeFont()) === pickedFont,
    [pickedFont, json("appearance").monoFont])

  // A setting of a few values is one command, "Theme…", saying the one in use; its values aren't commands of their own.
  const dark = () => page.evaluate(() => document.documentElement.classList.contains("dark"))
  await page.keyboard.press(`${MOD}+P`)
  await page.waitForSelector("[role=dialog] input", { timeout: 5000 })
  await page.keyboard.type("theme")
  const row = page.locator("[role=option]", { hasText: "Theme…" }).first()
  check("the palette has Theme…, saying Dark", await until(async () => (await row.locator("[data-choice-value]").innerText().catch(() => "")) === "Dark"))
  check("...and no command for each theme", !(await page.locator("[role=option]", { hasText: "Use light theme" }).count()))
  await page.screenshot({ path: `${OUT}palette-settings.png` })
  await page.keyboard.press("Escape"); await wait(300)
  await command("Theme…")
  const opts = async () => (await page.locator("[role=option]").allInnerTexts()).map((t) => t.trim())
  check("Theme… lists its values, Dark selected", await until(async () => (await opts()).join() === "System,Light,Dark")
    && (await page.locator("[role=option][aria-selected=true]").innerText()).trim() === "Dark", await opts())
  await page.screenshot({ path: `${OUT}theme-picker-dark.png` })
  await page.keyboard.press("ArrowUp")
  check("moving to Light shows the app light", await until(async () => !(await dark())))
  check("...saved nowhere", json("appearance").theme === "dark", json("appearance"))
  await wait(700) // (the colours cross-fade)
  await page.screenshot({ path: `${OUT}theme-picker-light.png` })
  await page.keyboard.press("Escape")
  check("Esc goes back to dark", await until(dark))
  await command("Theme…")
  await page.keyboard.press("ArrowUp"); await wait(200)
  await page.keyboard.press("Enter")
  check("Enter keeps Light, saying so with Undo", await until(() => json("appearance").theme === "light") && !(await dark())
    && await until(() => page.getByText("Theme: Light").count()), json("appearance"))
  await page.getByRole("button", { name: "Undo" }).first().click()
  check("Undo puts dark back", await until(() => json("appearance").theme === "dark") && await until(dark), json("appearance"))
  // One without a preview: Animations, which only changes how things move. Its picker takes the palette's place: a
  // dialog fully shown on every frame from Enter on, never a frame without one nor a fade in.
  await page.keyboard.press(`${MOD}+P`)
  await page.waitForSelector("[role=dialog] input", { timeout: 5000 })
  await page.keyboard.type("Animations…"); await wait(300)
  await page.evaluate(() => {
    const t0 = performance.now(), seen = window.__frames = []
    const tick = () => { const d = document.querySelector("[role=dialog]"); seen.push(d ? getComputedStyle(d).opacity : "none"); if (performance.now() - t0 < 300) requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
  })
  await page.keyboard.press("Enter"); await wait(400)
  const frames = await page.evaluate(() => window.__frames)
  check("the picker swaps in place: a dialog fully shown on every frame", frames.length > 3 && frames.every((o) => o === "1"), frames)
  check("Animations… lists natural, snappy and off, Natural checked", await until(async () => (await opts()).join() === "Natural,Snappy,Off"), await opts())
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter")
  check("...picking Snappy saves it", await until(() => json("appearance").animation === "snappy"), json("appearance"))

  // The new tab's page: a dashboard drawn instead of the sections, live, and back.
  // (one of the vault's dashboards, the first listed; a page that isn't there leaves the sections)
  const dash = await page.evaluate(async () => (await (await fetch("api/state")).json()).files.files.find((f) => f.type === "dashboard"))
  writeFileSync(conf("newtab"), JSON.stringify({ page: dash.path }))
  await wait(1500)
  await calm()
  await page.click("[aria-label='New tab']", { timeout: 5000 })
  const pane = page.locator("[data-pane]:visible").first()
  check("a new tab draws the page", await until(async () => (await pane.locator("[data-newtab-section]").count()) === 0 && (await pane.innerText()).includes(dash.title || path.basename(dash.path, ".md"))), [dash.path, (await pane.innerText()).slice(0, 200)])
  await page.screenshot({ path: `${OUT}newtab-page.png` })
  await command("Show sections on new tabs")
  check("Show sections on new tabs takes the page away", await until(() => !json("newtab").page) && await until(async () => (await pane.locator("[data-newtab-section]").count()) > 0), json("newtab"))
} catch (e) {
  check("ran to the end", false, String(e?.stack ?? e).slice(0, 600))
} finally {
  for (const [n, text] of Object.entries(keep)) { if (text === null) rmSync(conf(n), { force: true }); else writeFileSync(conf(n), text) }
  await done()
}
