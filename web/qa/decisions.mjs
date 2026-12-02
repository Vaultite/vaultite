// Decisions as cards with pictures (DecisionRows.tsx, DecisionOptions.tsx, Pictures.tsx), dragged to tabs, answered; desktop and 390px.
// WRITES Inbox/ and .vaultite/sidebars.json (put back): throwaway server.
//   node web/qa/decisions.mjs <base url> [out dir]
import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { devices } from "playwright-core"
import { apiAt, qa, until } from "./lib/qa.mjs"
const { args: [B, OUT = "/tmp/decisions-shots/"], browser, check, watch, done } = await qa(import.meta.url)
mkdirSync(OUT, { recursive: true })
const VAULT = (await (await fetch(new URL("api/vault", B))).json()).path
const api = apiAt(B)
const read = (rel) => { try { return readFileSync(path.join(VAULT, rel), "utf8") } catch { return "" } }
const enc = (p) => encodeURIComponent(p)
const vau = (...args) => execFileSync("node", [fileURLToPath(new URL("../../bin/vau", import.meta.url)), ...args],
  { env: { ...process.env, VAULTITE_URL: B.replace(/\/$/, ""), VAULTITE_TERMINAL: "", CLAUDE_CODE_SESSION_ID: "" }, encoding: "utf8" })

const sidebars = read(".vaultite/sidebars.json")
writeFileSync(path.join(VAULT, ".vaultite/sidebars.json"), JSON.stringify({ left: ["search:search", "inbox:inbox", "pages:pages", "files:files"], right: [], collapsed: [] }))

const shot = path.join(OUT, "header.png"), option = path.join(OUT, "option.png")
{
  const draw = await browser.newPage({ viewport: { width: 640, height: 400 } })
  for (const [file, colour] of [[shot, "teal"], [option, "indigo"]]) { await draw.setContent(`<body style="background:${colour}">`); await draw.screenshot({ path: file }) }
  await draw.close()
}
vau("inbox", "report", "Lighthouse header redesigned", "--images", shot, "--work", "feature", "--tldr", "The Lighthouse page has its new header, live on the preview.",
  "--summary", "Moved the logo left and gave the header a quieter colour.\n\n- `web/src/Header.tsx`\n- Branch `lighthouse-header`, commit 3f2a1c0",
  "--decision", "Keep the old footer under the new header? | Keep it: the footer stays* | Drop it: the page ends at the header | why: The Lighthouse header job left the footer as it was.",
  "--decision", JSON.stringify({ question: "Ship the new header to the phone layout too?", options: ["Ship it: the phone gets it too", "Desktop only: the phone keeps its header"], default: "Desktop only", why: "The phone's header is narrower: the logo would sit above the title." }),
  "--decision", JSON.stringify({ question: "Which account should tonight's deploy use?", options: ["Work: the team account", "Personal: your own"], default: "Personal", blocking: true, why: "The Lighthouse deploy runs tonight." }))
vau("inbox", "ask", "Release Beacon 2.4 tonight, or wait for Monday?", "--options", "Tonight: it ships at 9 pm", "Monday: it waits for the weekend to pass", "--default", "Monday", "--blocking", "--why", "Codex finished Beacon 2.4.", "--from", "Codex",
  "--session", "qa-decisions-1", "--agent", "claude")
vau("inbox", "ask", "Keep the old footer under the new header", "--options", "Keep it: the footer stays", "Drop it: the page ends at the header", "--default", "Keep it", "--why", "The Lighthouse header job left the footer as it was.")
vau("inbox", "progress", "Two of five fixes in; CI runs on the third", "--session", "qa-progress-1", "--agent", "codex")
const report = readdirSync(path.join(VAULT, "Inbox/.archive")).find((f) => f.includes("Lighthouse header redesigned"))
check("report: archived as it came, not an inbox item", !!report && !readdirSync(path.join(VAULT, "Inbox")).some((f) => f.includes("Lighthouse header")), readdirSync(path.join(VAULT, "Inbox")))
const listed = JSON.parse(vau("inbox", "decisions", "--json")).decisions
check("decisions: one file each, the one asked twice merged, the ones an agent waits on first", listed.length === 4 && listed[0].blocking && listed[1].blocking && !listed[2].blocking, listed.map((d) => d.question))

const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = watch(await ctx.newPage())
await page.goto(`${B}#view/inbox`)
const show = async (hash) => { await page.goto("about:blank"); await page.goto(`${B}${hash}`) }
const rows = page.locator("[data-inbox-view] [data-decision]")
check("page: the decisions on top", await until(async () => (await rows.count()) === 4, 10000), await rows.count())
check("page: the ones it waits on say so, first", (await rows.first().getAttribute("data-blocking")) === "true" && (await rows.nth(0).innerText()).includes("Waits on you"))
check("page: a default taken reads Went with", (await rows.nth(2).innerText()).includes("Went with"), await rows.nth(2).innerText())
const panel = page.locator("[data-inbox-panel] [data-decision]")
check("panel: the decisions first", (await panel.count()) === 4, await panel.count())
const layout = page.locator("[data-inbox-view] [data-decision]", { hasText: "phone layout" })
check("page: each option says what it causes, under its button, and the why under the question", (await layout.locator("[data-option-does]").allInnerTexts()).join() === "The phone gets it too,The phone keeps its header" &&
  (await layout.locator("[data-decision-why]").innerText()).includes("narrower"), await layout.innerText())
const pictures = page.locator("[data-inbox-view] [data-decision-picture]")
const loaded = () => pictures.locator("img").evaluateAll((xs) => xs.length === 1 && xs.every((x) => x.complete && x.naturalWidth === 640))
check("page: the report's picture on the first question it asks, once", await until(loaded, 5000), await pictures.count())
const reportCard = page.locator("[data-inbox-view] [data-decision-report]").first()
check("page: its report is a card that says it opens", (await reportCard.innerText()).includes("Open report"), await reportCard.innerText())
check("page: Open session on one whose agent can be reached", await page.locator("[data-inbox-view] [data-decision]", { hasText: "Beacon 2.4" }).getByRole("button", { name: "Open session" }).filter({ visible: true }).count() === 1)
await page.locator("[data-inbox-view]").screenshot({ path: `${OUT}1-page.png` })
await pictures.first().click()
check("picture: a click looks closer", await until(() => page.url().includes("/viewer/"), 3000), page.url())
await page.keyboard.press("Escape")
await until(() => !page.url().includes("/viewer/"), 3000)
const dragTo = async (what, where, by = 0.5) => {
  await what.scrollIntoViewIfNeeded()
  const f = await what.boundingBox(), t = await page.locator(where).first().boundingBox()
  await page.mouse.move(f.x + 30, f.y + 8)
  await page.mouse.down()
  await page.mouse.move(f.x + 50, f.y + 20, { steps: 4 })
  await page.mouse.move(t.x + t.width * by, t.y + t.height / 2, { steps: 10 })
  await page.mouse.up()
}
const tabs = () => page.locator("[data-tab-strip] [data-tab-id]").allInnerTexts()
await dragTo(rows.nth(0).locator("[data-question]"), "[data-tab-strip]")
check("drag: a card onto the tabs is a tab of it", await until(async () => (await tabs()).some((t) => t.includes("account should") || t.includes("Beacon")), 4000), await tabs())
await show("#view/inbox")
await until(async () => (await rows.count()) === 4, 10000)
await dragTo(reportCard, "[data-tab-strip]", 0.6)
check("drag: its report too", await until(async () => (await tabs()).some((t) => t.includes("Lighthouse header redesigned")), 4000), await tabs())
await show("#view/inbox")
await until(async () => (await rows.count()) === 4, 10000)
await page.locator("aside[data-side=left]").screenshot({ path: `${OUT}2-panel.png` })

const ship = page.locator("[data-inbox-view] [data-decision]", { hasText: "phone layout" })
await ship.getByRole("button", { name: "Ship it" }).click()
check("answer: the row leaves at once", await until(async () => (await ship.count()) === 0, 3000))
check("answer: kept in its file, archived", await until(() => /answer: Ship it/.test(read("Inbox/.archive/Ship the new header to the phone layout too.md")), 5000),
  readdirSync(path.join(VAULT, "Inbox/.archive")))
check("answer: a toast with Undo", await until(async () => (await page.locator("[data-sonner-toast]").allInnerTexts()).some((t) => t.includes("Ship it") && t.includes("Undo")), 4000))

await show(`#file/${enc(`Inbox/.archive/${report}`)}`)
const block = page.locator("[data-decisions-block]")
check("report: its decisions drawn, one answered", await until(async () => (await block.locator("[data-decided]").count()) === 1 && (await block.locator("[data-decision]").count()) === 3, 10000),
  await block.innerText().catch(() => ""))
await page.locator("[data-pane]").first().screenshot({ path: `${OUT}3-report.png` })

await show("#view/inbox")
await until(async () => (await rows.count()) === 3, 10000)
await page.locator("[data-inbox-view] [data-accept-all]").click()
const confirm = page.getByRole("button", { name: "Accept defaults" })
check("accept all: asks, since agents wait", await until(() => confirm.isVisible().catch(() => false), 3000))
await page.screenshot({ path: `${OUT}4-accept-all.png` })
await confirm.click()
check("accept all: none left", await until(async () => (await rows.count()) === 0, 5000), await rows.count())
const reports = page.locator("[data-inbox-reports]")
check("reports today: folded, the report one line", (await reports.count()) === 1 && (await reports.innerText()).includes("Reports today"))
await reports.locator("button").first().click()
check("reports today: its TL;DR", (await reports.innerText()).includes("The Lighthouse page has its new header"), await reports.innerText())
await page.locator("[data-inbox-view]").screenshot({ path: `${OUT}5-page-after.png` })

vau("inbox", "decide", `Inbox/.archive/${readdirSync(path.join(VAULT, "Inbox/.archive")).find((f) => f.startsWith("Release Beacon"))}`, "--undo")
vau("inbox", "decide", "Inbox/.archive/Ship the new header to the phone layout too.md", "--undo")
vau("inbox", "ask", "Which layout should the Lighthouse page have?", "--options", `Sidebar: the menu on the left ![[${shot}]]`, `Top bar: the menu across the top ![[${option}]]`, "--default", "Sidebar", "--why", "The Lighthouse layout job drew both.")
await show("#view/inbox")
const drawn = page.locator("[data-inbox-view] [data-decision]", { hasText: "Which layout" })
check("options: each with its picture, side by side", await until(async () => (await drawn.locator("[data-option-card] img").count()) === 2, 8000) &&
  await drawn.locator("[data-option-card]").evaluateAll(([a, b]) => Math.abs(a.getBoundingClientRect().top - b.getBoundingClientRect().top) < 1))
await drawn.screenshot({ path: `${OUT}7-options.png` })
await drawn.locator("[data-question]").focus()
await page.keyboard.press("2")
check("keys: a number answers the card the keyboard is on", await until(() => /answer: Top bar/.test(read("Inbox/.archive/Which layout should the Lighthouse page have.md")), 5000), readdirSync(path.join(VAULT, "Inbox/.archive")))
const phone = await browser.newContext({ ...devices["iPhone 13"], viewport: { width: 390, height: 844 } })
const ph = watch(await phone.newPage())
await ph.goto(`${B}#view/inbox`)
const prow = ph.locator("[data-inbox-view] [data-decision]")
await until(async () => (await prow.count()) === 2, 10000)
const button = await prow.first().locator("[data-option]").first().boundingBox()
const q = await prow.first().locator("[data-question]").evaluate((el) => getComputedStyle(el).fontSize)
check("phone: 44px buttons, 18px questions", button && button.height >= 44 && q === "18px", { button, q })
check("phone: nothing wider than the screen", await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
await ph.screenshot({ path: `${OUT}6-phone.png` })

if (sidebars) writeFileSync(path.join(VAULT, ".vaultite/sidebars.json"), sidebars); else rmSync(path.join(VAULT, ".vaultite/sidebars.json"), { force: true })
await done()
