//   node web/qa/editorkeys.mjs <base url> <vault path> (web/src/editor/Editor.tsx, web/src/editor/boundKeys.ts, web/src/core/commands.ts: a plugin's editor key against an app command's; writes a vault plugin and hotkeys.json: throwaway server only)
import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { qa, until } from "./lib/qa.mjs"
const { args: [B, VAULT], browser, check, watch, done } = await qa(import.meta.url)
const mac = process.platform === "darwin"
const BOUND = mac ? "Mod-Alt-Arrow" : "Alt-Arrow", FORWARD = mac ? "Meta+Alt+ArrowRight" : "Alt+ArrowRight", BACK = mac ? "Meta+Alt+ArrowLeft" : "Alt+ArrowLeft"
const dir = `${VAULT}/.vaultite/plugins/qa-stars`
mkdirSync(dir, { recursive: true })
mkdirSync(`${VAULT}/Qa keys`, { recursive: true })
writeFileSync(`${dir}/manifest.json`, JSON.stringify({ id: "qa-stars", category: "other", name: "Qa stars", icon: "star", version: "1.0.0", author: "Alice Park",
  description: "A made-up vault plugin whose editor key adds a star to a starred line.", disclosures: {} }, null, 2))
writeFileSync(`${dir}/index.tsx`, `import { definePlugin } from "@vaultite"
import { keymap, type EditorView } from "@codemirror/view"

function star(view: EditorView) {
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  if (!line.text.startsWith("*")) return false
  view.dispatch({ changes: { from: line.from, insert: "*" } })
  return true
}
export default definePlugin({ editor: () => keymap.of([{ key: "${BOUND}Right", run: star }, { key: "${BOUND}Left", run: star }]) })
`)
const first = "Qa keys/First.md", second = "Qa keys/Second.md"
writeFileSync(`${VAULT}/${first}`, "plain line\n")
writeFileSync(`${VAULT}/${second}`, "* starred line\nplain line\n")
const vau = (...a) => execFileSync(process.execPath, [path.resolve(import.meta.dirname, "../../bin/vau"), "--url", B, ...a], { encoding: "utf8" })
vau("plugin", "on", "qa-stars")
vau("plugin", "allow", "qa-stars")

try {
  const page = watch(await browser.newPage({ viewport: { width: 1280, height: 800 } }))
  const text = (file) => readFileSync(`${VAULT}/${file}`, "utf8")
  const shown = () => page.evaluate(() => decodeURIComponent(location.hash))
  const lineOf = (t) => page.locator("[data-pane] .cm-line", { hasText: t }).first()
  const open = async (file, line) => { await page.goto(`${B}#file/${encodeURIComponent(file)}`); await lineOf(line).waitFor({ timeout: 20000 }) }
  await page.goto("about:blank")
  await open(first, "plain line")
  await open(second, "starred line")

  await lineOf("starred line").click()
  await page.keyboard.press(FORWARD)
  check("on a starred line, the plugin's binding takes Navigate forward's key", await until(() => text(second).startsWith("** starred line"), 8000), text(second))
  await page.keyboard.press(BACK)
  check("…and Navigate back's, the app staying on the note", await until(() => text(second).startsWith("*** starred line"), 8000) && (await shown()).includes("Second"), [text(second), await shown()])

  await lineOf("plain line").click()
  await page.keyboard.press(BACK)
  check("where the binding declines (a plain line), Navigate back runs as before", await until(async () => (await shown()).includes("First"), 5000), await shown())
  await lineOf("plain line").click()
  await page.keyboard.press(FORWARD)
  check("…and Navigate forward", await until(async () => (await shown()).includes("Second"), 5000), await shown())

  vau("hotkey", "nav:back", BACK.replace("Meta", "Mod"))
  await page.goto("about:blank")
  await open(first, "plain line")
  await open(second, "starred line")
  await lineOf("starred line").click()
  await page.keyboard.press(BACK)
  check("a key the user set for the command beats the plugin's binding", await until(async () => (await shown()).includes("First"), 8000), await shown())
  check("…which then leaves the line alone", text(second).startsWith("*** starred line"), text(second))
} finally {
  await done()
}
