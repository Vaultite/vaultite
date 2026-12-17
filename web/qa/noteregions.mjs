// node web/qa/noteregions.mjs <base url> <vault path> [shots dir], WRITES Qa people/ and the made-up Portraits plugin (tools/fixtures/portraits): it adds to and wraps a note's regions, a portrait is its file's icon (FileView.tsx, regions.tsx, FileTitle.tsx, filepicture.tsx, FileTree.tsx, backlinks Links.tsx, livePreview.ts)
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { qa, until } from "./lib/qa.mjs"
import { app } from "./lib/app.mjs"
const { args: [B, VAULT, OUT], browser, check, watch, done } = await qa(import.meta.url)
const FIXTURE = fileURLToPath(new URL("../../tools/fixtures/portraits/", import.meta.url))
const DIR = "Qa people", enc = encodeURIComponent
const inVault = (p) => path.join(VAULT, p)
cpSync(path.join(FIXTURE, "notes"), VAULT, { recursive: true })
cpSync(path.join(FIXTURE, "plugin"), inVault(".vaultite/plugins/portraits"), { recursive: true })
mkdirSync(inVault(".vaultite/plugins/backlinks"), { recursive: true })
writeFileSync(inVault(".vaultite/plugins/backlinks/data.json"), JSON.stringify({ inDocument: true }))
const vau = (...a) => execFileSync(process.execPath, [path.resolve(import.meta.dirname, "../../bin/vau"), "--url", B, ...a], { encoding: "utf8" })
vau("plugin", "on", "portraits")
vau("plugin", "allow", "portraits")

const page = watch(await browser.newPage({ viewport: { width: 1280, height: 800 } }))
const { idle, sees } = app(page)
const article = page.locator("[data-pane-frame][data-focused] article.file-view")
const open = async (p) => {
  await page.goto("about:blank"); await page.goto(`${B}#file/${enc(p)}`)
  await page.waitForSelector(`[data-pane-frame][data-focused] article.file-view[data-path="${p}"] .cm-content`, { timeout: 20000 })
  await idle()
}
const shot = async (name) => { if (OUT) await page.screenshot({ path: path.join(OUT, `noteregions-${name}.png`) }) }
try {
  await open(`${DIR}/Alice Park.md`)
  check("the plugin's wrapper draws around the title", await until(async () => (await article.locator("[data-qa-portrait]").count()) === 1, 15000))
  check("the note says its type for CSS (data-type)", (await article.getAttribute("data-type")) === "person")
  check("two wrappers nest by sort, the core's title row (and what's added to the title) inside both, once",
    (await article.locator("[data-qa-portrait] [data-qa-frame] [data-title-row]").count()) === 1 && (await article.locator("[data-title-row]").count()) === 1 &&
    (await article.locator("[data-qa-frame] [data-qa-subtitle]").count()) === 1)
  check("…and the title row leaves the picture to the wrapper", (await article.locator("[data-title-row] img").count()) === 0)
  const order = await article.evaluate((a) => [...a.querySelectorAll("[data-qa-banner], [data-title-row], [data-region='note.properties'], [data-qa-earlier], [data-qa-met], .cm-editor, [data-qa-end]")]
    .map((e) => e.matches("[data-qa-banner]") ? "banner" : e.matches("[data-title-row]") ? "title" : e.matches("[data-qa-earlier]") ? "noteTop" : e.matches("[data-qa-met]") ? "added"
      : e.matches(".cm-editor") ? "text" : e.matches("[data-qa-end]") ? "noteEnd" : "properties"))
  check("added by sort: a banner at 0 above the title, one with no sort after the properties", order.join().replace(",noteTop", "").replace(",noteEnd", "") === "banner,title,properties,added,text", order)
  check("the earlier names: noteTop (sort 0) right after the properties, noteEnd under the text", order.join() === "banner,title,properties,noteTop,added,text,noteEnd", order)
  check("its file's icon in the tree is its portrait", await until(async () => (await page.locator(`[data-tree-path="${DIR}/Alice Park.md"] img[data-file-image="round"]`).count()) > 0, 8000))
  check("backlinks draw the linking file's icon (Bob's portrait)", await until(async () =>
    (await article.locator('[data-links-group="linked"] [data-link-item="Bob Lee"] img[data-file-image]').count()) === 1, 10000))
  check("…and a plain note's own icon, not a picture", (await article.locator('[data-links-group="linked"] [data-link-item="Lighthouse log"] svg').count()) === 1)
  await shot("portrait")

  const field = article.locator("[data-qa-portrait] [data-qa-frame] textarea[aria-label='File name']")
  check("the wrapped title can be typed into", (await field.count()) === 1)
  await sees(`${DIR}/Alice Park-Lee.md`, async () => { await field.fill("Alice Park-Lee"); await field.press("Enter") })
  check("renaming by the wrapped title renames the file", existsSync(inVault(`${DIR}/Alice Park-Lee.md`)) && !existsSync(inVault(`${DIR}/Alice Park.md`)))
  check("…and the wrappers hold the renamed note's title", await until(async () => (await article.getAttribute("data-path")) === `${DIR}/Alice Park-Lee.md` &&
    (await article.locator("[data-qa-portrait] [data-qa-frame] [data-title-row]").count()) === 1, 8000))

  await open(`${DIR}/Bob Lee.md`)
  check("a wrapper that leaves the title out is left out, the next one still wraps it",
    (await article.locator("[data-qa-portrait]").count()) === 0 && (await article.locator("[data-qa-frame] [data-title-row] [aria-label='File name']").count()) === 1)
  await open(`${DIR}/Carol Diaz.md`)
  check("a wrapper that throws is left out too", (await article.locator("[data-qa-portrait]").count()) === 0 &&
    (await article.locator("[data-qa-frame] [data-title-row] [aria-label='File name']").count()) === 1)

  await open(`${DIR}/Lighthouse Co.md`)
  check("wrappers that hand the title back as it is leave the title its picture (a logo, square)",
    await until(async () => (await article.locator("[data-title-row] img[data-file-image='square']").count()) === 1, 8000) &&
    (await article.locator("[data-qa-portrait], [data-qa-frame]").count()) === 0)
  await shot("logo")

  await open(`${DIR}/Lighthouse log.md`)
  const link = article.locator(`.cm-wikilink[data-file="${DIR}/Alice Park-Lee.md"]`)
  check("a resolved link says its file and type", await until(async () => (await link.count()) === 1, 8000) && (await link.getAttribute("data-type")) === "person")
  check("…its picture drawn before it", (await article.locator("img.link-glyph[data-round]").count()) === 1)
  check("…its kind's class kept", /\bperson\b/.test((await link.getAttribute("class")) ?? ""))
  await shot("link")
} finally { await done() }
