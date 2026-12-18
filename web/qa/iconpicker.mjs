// The icon picker (components/IconPicker.tsx, GlyphGrid.tsx, core/glyphs.ts, core/imageicon.tsx, glyphgrid.ts): node web/qa/iconpicker.mjs <base url> <vault path>
import { readFileSync, writeFileSync, mkdirSync } from "node:fs"
import path from "node:path"
import { apiAt, qa, until } from "./lib/qa.mjs"
import { app } from "./lib/app.mjs"
import { setAsideWorkspaces, workspaces, wsDir } from "./lib/wsfiles.mjs"
const { args: [B, VAULT], browser, check, watch, done } = await qa(import.meta.url)
const api = apiAt(B, { "X-Vaultite-Client": "app/qa" })

const appearance = await api("GET", "config/appearance")
const PLUGINS = path.join(VAULT, ".vaultite/plugins.json")
const pluginsBefore = readFileSync(PLUGINS, "utf8")
const putBack = setAsideWorkspaces(B)
writeFileSync(PLUGINS, JSON.stringify({ ...JSON.parse(pluginsBefore), enabled: [...(JSON.parse(pluginsBefore).enabled ?? []), "workspaces"] }, null, 2) + "\n")
mkdirSync(wsDir(VAULT), { recursive: true })
writeFileSync(path.join(wsDir(VAULT), "1.json"), JSON.stringify({ name: "Tournament", icon: "🥷" }) + "\n")
const SWITCHER = "aside [data-workspace-switcher]", GRID = "[role=dialog] #glyph-grid"

try {
  const page = watch(await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage(), { console: true, ignore: /favicon|Failed to load resource|WebSocket/ }), ui = app(page)
  await page.goto(B)
  await page.waitForSelector(SWITCHER, { timeout: 30000 })
  const open = async () => {
    await page.click(SWITCHER, { button: "right" })
    await page.locator("[role=menu] [role^=menuitem]", { hasText: /^Change icon/ }).last().click()
    await page.waitForSelector(`${GRID} [data-glyph]`, { timeout: 8000 }); await ui.idle()
  }
  const name = () => page.$eval("[data-glyph-name]", (e) => e.textContent)
  const selected = () => page.$eval(`${GRID} [aria-selected=true]`, (e) => e.dataset.glyph).catch(() => null)
  const glyphs = () => page.$$eval(`${GRID} [data-glyph]`, (els) => els.map((e) => e.dataset.glyph))
  const type = async (q) => { await page.fill("[role=dialog] input[role=combobox]", q); await ui.idle() }

  await open()
  check("opens on the current one, named, not drawn twice", await selected() === "🥷" && await name() === "Ninja"
    && (await page.innerText("[data-glyph-about]")).includes(":ninja:"), [await selected(), await page.innerText("[data-glyph-about]")])
  const library = (name) => page.getByRole("dialog").getByRole("button", { name, exact: true })
  check("all three libraries and upload", await library("Icons").isVisible() && await library("Emoji").isVisible()
    && await library("Images").isVisible() && await library("Upload image…").isVisible())
  const cells = await glyphs()
  check("a workspace's picker starts with its own number, the current icon after it", cells[0] === "\u0000none" && cells[1] === "🥷", cells.slice(0, 3))
  await page.keyboard.press("ArrowDown"); await ui.idle()
  check("Down: the icons' first row, under it", await selected() === "apple", await selected())
  await page.keyboard.press("ArrowLeft"); await ui.idle()
  await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowDown"); await ui.idle()
  const second = await selected()
  await page.keyboard.press("ArrowUp"); await ui.idle()
  check("Right and Down move along the grid, Up back", second !== "apple" && second !== null && await selected() === "apple", [second, await selected()])
  await page.keyboard.press("Tab"); await ui.idle()
  check("Tab: the next group's first", await selected() === "😀" && await name() === "Grinning face", [await selected(), await name()])
  await library("Emoji").click()
  const categories = page.getByRole("combobox", { name: "Filter by category" })
  const groups = await categories.locator("option").allTextContents()
  check("emoji grouped from Smileys to Flags", groups[1] === "Smileys & Emotion" && groups.includes("Flags"), groups)
  const drawn = (await glyphs()).length
  check("only the rows near the screen drawn, of thousands", drawn > 60 && drawn < 900, drawn)
  await categories.selectOption({ label: "Flags" })
  check("filtering to flags finds the checkered flag", await until(async () => (await glyphs()).includes("🏁"), 2000))
  await library("Icons").click()
  check("icons grouped by theme", (await categories.locator("option").allTextContents()).includes("Work & study"))
  await library("All").click()

  await type("ninja")
  check("an emoji found by its name", (await glyphs())[0] === "🥷", await glyphs())
  await type("heart")
  const hearts = await glyphs()
  check("icons and emoji found together", hearts[0] === "heart" && hearts.includes("❤️"), hearts.slice(0, 8))
  await type(":heart")
  check("a colon: emoji only", (await glyphs()).every((g) => !/^[a-z]/.test(g)) && (await glyphs())[0] === "❤️", (await glyphs()).slice(0, 5))
  await type("book-open")
  await page.keyboard.press("Enter")
  check("Enter picks it, kept in its file", await until(() => workspaces(B)[0]?.icon === "book-open", 5000), workspaces(B)[0])

  await open()
  const upload = async () => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Upload image…" }).click()])
    await chooser.setFiles({ name: "Qa ws sunset.svg", mimeType: "image/svg+xml",
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="red"/><rect x="30" width="10" height="20" fill="blue"/></svg>') })
  }
  const confirmIcon = page.getByRole("button", { name: "Set icon", exact: true })
  let uploads = 0
  page.on("request", (r) => { if (r.url().includes("/api/upload?")) uploads++ })
  await upload()
  await page.getByRole("button", { name: "Zoom in" }).click()
  await page.getByRole("button", { name: "Cancel", exact: true }).click()
  await page.waitForSelector(GRID)
  check("icon: cancel saves nothing", !uploads && workspaces(B)[0]?.icon === "book-open")
  await upload()
  const zoomIn = page.getByRole("button", { name: "Zoom in" })
  for (let i = 0; i < 4; i++) await zoomIn.click()
  const frame = await page.locator('canvas[aria-label="Crop preview"]').boundingBox()
  await page.mouse.move(frame.x + frame.width * 0.9, frame.y + frame.height / 2)
  await page.mouse.down()
  await page.mouse.move(frame.x - frame.width, frame.y + frame.height / 2, { steps: 6 })
  await page.mouse.up()
  await confirmIcon.click()
  const icon = await until(() => {
    const value = workspaces(B)[0]?.icon
    return value?.startsWith("image:") && value
  }, 5000)
  check("a PNG attachment and only its path in the workspace", icon && icon.endsWith(".png"), icon)
  await page.reload()
  await page.waitForSelector(`${SWITCHER} image`)
  const pixels = await page.locator(SWITCHER + " image").evaluate(async (el) => {
    const img = new Image()
    img.src = el.getAttribute("href")
    await img.decode()
    const canvas = document.createElement("canvas")
    const ctx = canvas.getContext("2d")
    ctx.drawImage(img, 0, 0)
    return [img.width, img.height, ...ctx.getImageData(5, 48, 1, 1).data]
  })
  check("icon: zoom and pan saved only the blue end of the wide image", pixels.join() === "96,96,0,0,255,255", pixels)
  await open()
  await type("sun")
  const image = page.locator(GRID).getByRole("option", { name: icon.slice(6), exact: true })
  check("search shows icons, emoji and vault images together", (await glyphs()).includes("sun") && (await glyphs()).includes("☀️") && await image.isVisible())
  check("vault images have a visible thumbnail", await until(() => image.locator("img").evaluate((img) => img.naturalWidth > 0)))
  await image.click()
  await page.getByRole("button", { name: "Cancel", exact: true }).click()
  await library("Images").click()
  check("cancel and switching libraries keep the search", (await page.getByPlaceholder("Search vault images…").inputValue()) === "sun")
  await image.click()
  await confirmIcon.click()
  await page.locator(GRID).waitFor({ state: "detached" })
  check("reuse the square vault image with no additional upload", uploads === 1 && workspaces(B)[0]?.icon === icon)

  const onDark = await page.evaluate(() => document.documentElement.classList.contains("dark"))
  const shade = onDark ? "black" : "white"
  const mark = "Qa ws mark.svg"
  writeFileSync(path.join(VAULT, mark), `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="${shade}"/></svg>`)
  const changed = await apiAt(B)("POST", "ops/workspace.look", { n: 1, icon: "image:" + mark, tint: "teal" })
  check("agent gets a contrast warning for a mark matching the sidebar", changed.warnings?.[0]?.includes("Low contrast"), changed)
  await page.waitForSelector(`${SWITCHER} [data-workspace-icon="image:${mark}"]`)
  const restored = await api("POST", "ops/workspace.look", { n: 1, icon: "book-open", clear: ["tint"] })
  check("named icon follows the theme", restored.warnings?.length === 0, restored)

  const dark = "Qa night mark.svg"
  const writeMark = (body) => writeFileSync(path.join(VAULT, dark), body)
  const circle = (color) => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="11" fill="${color}"/></svg>`
  const shown = page.locator(`${SWITCHER} image[visibility=visible]`)
  const visible = (file) => until(async () => (await shown.getAttribute("href"))?.includes(encodeURIComponent(file)), 5000)
  const light = icon.slice(6)
  const pair = `${icon} | ${dark}`
  await api("POST", "ops/settings.set", { name: "appearance", values: { theme: "system", scheme: "default" } })
  await page.emulateMedia({ colorScheme: "dark" })
  await api("PUT", "workspaces/1", { icon: pair })
  check("icon: missing dark mark uses light", await until(async () =>
    await page.locator(SWITCHER + " [data-workspace-icon]").getAttribute("data-workspace-icon") === pair && await visible(light), 5000))
  const gate = Promise.withResolvers()
  await page.route("**/api/raw/*mark.svg*", async (route) => { await gate.promise; await route.continue() })
  try {
    writeMark(circle("white"))
    await page.locator(SWITCHER + " image[visibility=hidden]").waitFor({ state: "attached", timeout: 8000 })
    check("icon: the loaded image stays visible while its replacement is pending", await visible(light))
  } finally { gate.resolve() }
  await page.unrouteAll({ behavior: "wait" })
  check("icon: late arrival paints without another settings change", await visible(dark))
  const paired = await apiAt(B)("POST", "ops/workspace.look", { n: 1, icon: pair })
  check("agent accepts a pair and checks the white mark on the dark sidebar", paired.icon === pair && paired.warnings?.length === 0, paired)
  const broken = page.waitForResponse((r) => r.url().includes("mark.svg"))
  writeMark("broken")
  await broken
  check("icon: unreadable variant falls back to the other", await visible(light))
  writeMark(circle("yellow"))
  check("icon: repaired in place", await visible(dark))
  await page.emulateMedia({ colorScheme: "light" })
  check("icon: system theme change", await visible(light))

  const slow = "Qa delayed.svg"
  const writeSlow = (body) => writeFileSync(path.join(VAULT, slow), body)
  writeSlow(circle("blue"))
  await api("PUT", "workspaces/2", { name: "Training", icon: "image:" + slow })
  const release = Promise.withResolvers()
  await page.route("**/api/raw/*delayed.svg*", async (route) => { await release.promise; await route.continue() })
  const list = page.locator("[data-workspace-list]")
  const row = list.locator('[data-workspace="2"] [data-workspace-icon]')
  const both = () => until(async () => await list.locator("image[visibility=visible]").count() === 2)
  try {
    await page.click(SWITCHER)
    await row.locator("image").waitFor({ state: "attached", timeout: 8000 })
    check("switcher: the current picture is ready on first open", await until(() => list.locator('[aria-pressed=true] image[visibility=visible]').isVisible()))
    check("switcher: a slow picture shimmers without flashing its number", await row.locator(".skeleton").isVisible() && !await row.locator("text").count())
  } finally { release.resolve() }
  await page.unrouteAll({ behavior: "wait" })
  check("switcher: both icons appear without reopening", await both())
  await page.keyboard.press("Escape")
  await page.click(SWITCHER)
  check("switcher: cached pictures reappear", await both())
  writeSlow("broken")
  check("switcher: a broken picture settles on its number", await until(async () => await row.locator("text").textContent({ timeout: 500 }) === "2"))
  writeSlow(circle("red"))
  check("switcher: repairing the picture replaces its number", await both())
  await page.keyboard.press("Escape")

  await open()
  await library("Images").click()
  check("icon: both variants open for editing", await page.getByLabel("Light and dark images").isChecked())
  await library("Dark").click()
  const tile = page.locator(GRID).getByRole("option", { name: dark, exact: true })
  await tile.scrollIntoViewIfNeeded()
  const before = await tile.locator("img").getAttribute("src")
  writeMark(circle("green"))
  check("icon: the picker follows edits", await until(async () => await tile.locator("img").getAttribute("src") !== before, 5000))
  await tile.click()
  await library("Use for dark").click()
  await confirmIcon.click()
  await page.locator(GRID).waitFor({ state: "detached" })
  check("icon: both paths round trip without an upload", uploads === 1 && workspaces(B)[0]?.icon === pair)
  await api("POST", "ops/settings.set", { name: "appearance", values: { iconPickerEmoji: false } })
  await until(() => page.evaluate(() => JSON.parse(localStorage.getItem("vaultite.prefs") ?? "{}").iconPickerEmoji === false), 5000)
  await open()
  const off = await library("Emoji").isHidden()
  check("emoji off: none to jump to, but a colon finds them", off && (await type(":ninja"), (await glyphs())[0] === "🥷"), off)
  await type("ninja")
  check("… and without it, none", (await glyphs()).length === 0 && /No icon matches/.test(await page.innerText("[role=dialog]")))
  await page.keyboard.press("Escape")
} finally {
  await api("PUT", "config/appearance", appearance).catch(() => {})
  writeFileSync(PLUGINS, pluginsBefore)
  putBack()
}
await done()
