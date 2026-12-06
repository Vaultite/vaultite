//   node web/qa/selectorder.mjs <base url> <vault path> [out dir] (web/src/core/select.ts: a windowed list selects whole by its `order`; writes a vault plugin: throwaway server only)
import { execFileSync } from "node:child_process"
import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import { SHOTS, qa, until } from "./lib/qa.mjs"
const { args: [B, VAULT, OUT = SHOTS], browser, check, watch, done } = await qa(import.meta.url)
const dir = `${VAULT}/.vaultite/plugins/qa-order`
mkdirSync(dir, { recursive: true })
writeFileSync(`${dir}/manifest.json`, JSON.stringify({ id: "qa-order", category: "other", name: "Qa order", icon: "list", version: "1.0.0", author: "Alice Park",
  description: "A made-up vault plugin with a list that draws 12 of its 300 rows.", disclosures: {} }, null, 2))
writeFileSync(`${dir}/index.tsx`, `import { useState } from "react"
import { definePlugin, selectClick, selectedAttr, useSelectable, useSelectedKeys } from "@vaultite"
import { List } from "lucide-react"

const KEYS = Array.from({ length: 300 }, (_, i) => \`row-\${i + 1}\`)
function Rows({ list, whole }: { list: string; whole: boolean }) {
  const [first, setFirst] = useState(0)
  useSelectable(list, { noun: ["row", "rows"], menu: () => [], ...(whole ? { order: () => KEYS } : {}) })
  const picked = useSelectedKeys(list)
  return (
    <div data-select-list={list} data-keylist className="p-4">
      <button data-qa-later className="rounded-control border border-border px-2" onClick={() => setFirst(200)}>Later rows</button>
      <p>Picked: <output data-qa-picked>{picked.size}</output> of {KEYS.length}</p>
      <ul>
        {KEYS.slice(first, first + 12).map((k) => (
          <li key={k} tabIndex={0} data-keyrow data-select-key={k} {...selectedAttr(picked.has(k))} className="rounded-control px-2 data-[selected]:bg-primary/20"
            onClick={(e) => selectClick(e, list, k)}>{k}</li>
        ))}
      </ul>
    </div>
  )
}
export default definePlugin({ views: {
  "qa-order": { icon: List, title: () => "Qa order", render: () => <Rows list="qa-order" whole /> },
  "qa-shown": { icon: List, title: () => "Qa shown", render: () => <Rows list="qa-shown" whole={false} /> },
} })
`)
const vau = (...a) => execFileSync(process.execPath, [path.resolve(import.meta.dirname, "../../bin/vau"), "--url", B, ...a], { encoding: "utf8" })
vau("plugin", "on", "qa-order")
vau("plugin", "allow", "qa-order")

try {
  const page = watch(await browser.newPage({ viewport: { width: 1280, height: 800 } }))
  const mod = process.platform === "darwin" ? "Meta" : "Control"
  const picked = (list) => page.locator(`[data-pane] [data-select-list="${list}"] [data-qa-picked]`).first().textContent().then(Number)
  const row = (list, n) => page.locator(`[data-pane] [data-select-list="${list}"] [data-select-key="row-${n}"]`).first()
  const show = async (view) => { await page.goto("about:blank"); await page.goto(`${B}#view/${view}`); await row(view, 1).waitFor({ timeout: 20000 }) }
  const drawn = (list) => page.locator(`[data-pane] [data-select-list="${list}"] [data-select-key]`).count()

  await show("qa-shown")
  await row("qa-shown", 3).click()
  await row("qa-shown", 3).focus()
  await page.keyboard.press(`${mod}+a`)
  check("without order, Select all takes the rows on screen", await until(async () => (await picked("qa-shown")) === 12, 3000), await picked("qa-shown"))
  await page.keyboard.press("Escape")

  await show("qa-order")
  check("the list draws 12 of its 300 rows", (await drawn("qa-order")) === 12, await drawn("qa-order"))
  await row("qa-order", 3).click()
  await row("qa-order", 3).focus()
  await page.keyboard.press(`${mod}+a`)
  check("with order, Select all takes every row, drawn or not", await until(async () => (await picked("qa-order")) === 300, 3000), await picked("qa-order"))
  await page.screenshot({ path: `${OUT}selectorder-all.png` })
  await page.keyboard.press("Escape")
  check("Escape lets them go", await until(async () => (await picked("qa-order")) === 0, 3000))

  await row("qa-order", 5).click({ modifiers: [mod] })
  await page.locator('[data-pane] [data-select-list="qa-order"] [data-qa-later]').first().click()
  await row("qa-order", 205).waitFor({ timeout: 5000 })
  await row("qa-order", 205).click({ modifiers: ["Shift"] })
  check("a ⇧-click's run reaches from a row no longer drawn: rows 5 to 205", await until(async () => (await picked("qa-order")) === 201, 3000), await picked("qa-order"))
  check("…and the rows drawn in it show selected", (await page.locator('[data-pane] [data-select-list="qa-order"] [data-selected]').count()) === 5)
  await page.screenshot({ path: `${OUT}selectorder-run.png` })
} finally {
  await done()
}
