// A plugin adding to and wrapping a note's regions (a portrait around the title, a banner), and a portrait as a file's icon and before links (FileView.tsx, regions.tsx, RegionParts.tsx, FileGlyph.tsx, FileTree.tsx, backlinks Links.tsx, livePreview.ts). WRITES Qa people/ and a plugin: throwaway server only.
//   node web/qa/noteregions.mjs <base url> <vault path> [shots dir]
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import path from "node:path"
import { qa, until } from "./lib/qa.mjs"
import { app } from "./lib/app.mjs"
const { args: [B, VAULT, OUT], browser, check, watch, done } = await qa(import.meta.url)
const DIR = "Qa people", enc = encodeURIComponent
const write = (p, t) => { mkdirSync(path.dirname(`${VAULT}/${p}`), { recursive: true }); writeFileSync(`${VAULT}/${p}`, t) }
const face = (bg, skin, hair) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="${bg}"/>` +
  `<circle cx="60" cy="50" r="24" fill="${skin}"/><path d="M34 46a26 26 0 0 1 52 0c-6-10-16-14-26-14s-20 4-26 14z" fill="${hair}"/>` +
  `<path d="M18 120c4-26 22-38 42-38s38 12 42 38z" fill="${hair}" opacity=".85"/></svg>`
write(`${DIR}/Portraits/Alice Park.svg`, face("#cfe3f5", "#f1c7a3", "#3b2a20"))
write(`${DIR}/Portraits/Bob Lee.svg`, face("#e5dcf3", "#d9a37c", "#1f1f24"))
write(`${DIR}/Alice Park.md`, "---\ntype: person\nrole: Keeper\n---\nRuns the [[Lighthouse log]].\n")
write(`${DIR}/Bob Lee.md`, "---\ntype: person\n---\nWorks with [[Alice Park]] on the beam.\n")
write(`${DIR}/Carol Diaz.md`, "---\ntype: person\n---\nNew this year.\n")
write(`${DIR}/Lighthouse log.md`, "Met [[Alice Park]] about the beam.\n")
const api = Number((await (await fetch(new URL("/api/ops/app.version", B), { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).json().catch(() => ({}))).api) || 8
write(".vaultite/plugins/qa-portraits/manifest.json", JSON.stringify({ id: "qa-portraits", name: "Qa portraits", category: "other", icon: "user",
  description: "A made-up vault plugin: a person's portrait as their note's head and their file's icon.", version: "1.0.0", author: "Alice Park", disclosures: {}, apiVersion: api }, null, 2))
write(".vaultite/plugins/qa-portraits/index.tsx", `import { definePlugin, rawUrl, type Store } from "@vaultite"
const portrait = (p: string) => "${DIR}/Portraits/" + p.split("/").pop()!.split(/[-.]/)[0] + ".svg"
export default definePlugin({
  add: {
    "note.top": { banner: { sort: 0, render: ({ type }) => (type === "person" ? <div data-qa-banner style={{ height: 6, borderRadius: 3, background: "var(--blue)", margin: "4px 0 12px" }} /> : null) } },
    "note.title": { role: { render: ({ type }) => (type === "person" ? <p data-qa-subtitle style={{ opacity: 0.6, margin: "2px 0 0" }}>Keeper of the lighthouse</p> : null) } },
  },
  noteTop: { legacy: { sort: 0, render: ({ type }) => (type === "person" ? <p data-qa-legacy>Met this spring</p> : null) } },
  wrap: {
    "note.title": {
      portrait: {
        sort: 10,
        render: ({ path, type, children }) => {
          if (type !== "person") return children
          if (path.endsWith("Carol Diaz.md")) throw new Error("a portrait that fails")
          if (path.endsWith("Bob Lee.md")) return <header data-qa-portrait>A portrait that leaves the title out</header>
          return (
            <header data-qa-portrait style={{ display: "flex", alignItems: "center", gap: 20, margin: "8px 0 12px" }}>
              <img src={rawUrl(portrait(path))} alt="" style={{ width: 88, height: 88, borderRadius: 9999, flex: "none" }} />
              <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
            </header>
          )
        },
      },
      frame: { sort: 20, render: ({ children }) => <div data-qa-frame>{children}</div> },
    },
  },
  fileIcons: (store: Store) => Object.fromEntries(store.files.files.filter((f) => f.type === "person")
    .map((f) => [f.path, { icon: "user", image: { path: portrait(f.path), round: true } }])),
})
`)
write(".vaultite/plugins/backlinks/data.json", JSON.stringify({ inDocument: true }))
const vau = (...a) => execFileSync(process.execPath, [path.resolve(import.meta.dirname, "../../bin/vau"), "--url", B, ...a], { encoding: "utf8" })
vau("plugin", "on", "qa-portraits")
vau("plugin", "allow", "qa-portraits")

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
  const order = await article.evaluate((a) => [...a.querySelectorAll("[data-qa-banner], [data-title-row], [data-region='note.properties'], [data-qa-legacy], .cm-editor")]
    .map((e) => e.matches("[data-qa-banner]") ? "banner" : e.matches("[data-title-row]") ? "title" : e.matches("[data-qa-legacy]") ? "noteTop" : e.matches(".cm-editor") ? "text" : "properties"))
  check("added by sort: a banner at 0 above the title; noteTop's after the properties whatever its sort", order.join() === "banner,title,properties,noteTop,text", order)
  check("its file's icon in the tree is its portrait", await until(async () => (await page.locator(`[data-tree-path="${DIR}/Alice Park.md"] img[data-file-image="round"]`).count()) > 0, 8000))
  check("backlinks draw the linking file's icon (Bob's portrait)", await until(async () =>
    (await article.locator('[data-links-group="linked"] [data-link-item="Bob Lee"] img[data-file-image]').count()) === 1, 10000))
  check("…and a plain note's own icon, not a picture", (await article.locator('[data-links-group="linked"] [data-link-item="Lighthouse log"] svg').count()) === 1)
  await shot("portrait")

  const field = article.locator("[data-qa-portrait] [data-qa-frame] textarea[aria-label='File name']")
  check("the wrapped title can be typed into", (await field.count()) === 1)
  await sees(`${DIR}/Alice Park-Lee.md`, async () => { await field.fill("Alice Park-Lee"); await field.press("Enter") })
  check("renaming by the wrapped title renames the file", existsSync(`${VAULT}/${DIR}/Alice Park-Lee.md`) && !existsSync(`${VAULT}/${DIR}/Alice Park.md`))
  check("…and the wrappers hold the renamed note's title", await until(async () => (await article.getAttribute("data-path")) === `${DIR}/Alice Park-Lee.md` &&
    (await article.locator("[data-qa-portrait] [data-qa-frame] [data-title-row]").count()) === 1, 8000))

  await open(`${DIR}/Bob Lee.md`)
  check("a wrapper that leaves the title out is left out, the next one still wraps it",
    (await article.locator("[data-qa-portrait]").count()) === 0 && (await article.locator("[data-qa-frame] [data-title-row] [aria-label='File name']").count()) === 1)
  await open(`${DIR}/Carol Diaz.md`)
  check("a wrapper that throws is left out too", (await article.locator("[data-qa-portrait]").count()) === 0 &&
    (await article.locator("[data-qa-frame] [data-title-row] [aria-label='File name']").count()) === 1)

  await open(`${DIR}/Lighthouse log.md`)
  const link = article.locator(`.cm-wikilink[data-file="${DIR}/Alice Park-Lee.md"]`)
  check("a resolved link says its file and type", await until(async () => (await link.count()) === 1, 8000) && (await link.getAttribute("data-type")) === "person")
  check("…its picture drawn before it", (await article.locator("img.link-glyph[data-round]").count()) === 1)
  check("…its kind's class kept", /\bperson\b/.test((await link.getAttribute("class")) ?? ""))
  await shot("link")
} finally { await done() }
