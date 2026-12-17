// The companion's log (plugins/core/companion/log/): panel, page and phone; live asks, paging back, a needs-you answer.
// WRITES "QA log/", the plugin's data.json and the vault's sidebars: throwaway server only.
//   node web/qa/companion-log.mjs <base url> <vault path> [out dir]
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { qa, until, wait } from "./lib/qa.mjs"
const { args: [BASE, VAULT, OUT = "/tmp/companion-log-shots/"], browser, check, watch, done } = await qa(import.meta.url)
const B = BASE.replace(/\/+$/, "")
mkdirSync(OUT, { recursive: true })
const file = (rel) => `${VAULT}/${rel}`
const keep = (rel) => { const was = existsSync(file(rel)) ? readFileSync(file(rel), "utf8") : null; return () => { if (was === null) rmSync(file(rel), { force: true }); else writeFileSync(file(rel), was) } }
const restore = [keep(".vaultite/plugins/companion/data.json"), keep(".vaultite/plugins.json"), keep(".vaultite/sidebars.json")]
const api = (method, p, body) => fetch(`${B}/api/${p}`, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) }).then((r) => r.json())
const op = (id, params = {}) => fetch(`${B}/api/ops/${id}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Vaultite-Client": "cli", "X-Vaultite-Agent": "claude-code" }, body: JSON.stringify(params) }).then((r) => r.json())
const enc = encodeURIComponent
const next = (kind, ms = 6000) => until(async () => { const x = await op("companion.next", { timeout: 2 }); return x.moments?.find((m) => m.kind === kind) ?? null }, ms)

const plugins = JSON.parse(readFileSync(file(".vaultite/plugins.json"), "utf8") || "{}")
if (!(plugins.enabled ?? []).includes("companion")) {
  writeFileSync(file(".vaultite/plugins.json"), JSON.stringify({ ...plugins, enabled: [...(plugins.enabled ?? []), "companion"] }, null, 2))
  await wait(1500)
}
await api("PATCH", "config/plugin/companion", { mode: "quiet" })
const DIR = "QA log", PLAIN = `${DIR}/Plain.md`
rmSync(file(DIR), { recursive: true, force: true })
await api("PUT", "file", { path: PLAIN, text: "# Plain\n\nNothing to talk about here.\n" })
await api("POST", "ops/panel.right", { panel: "log", vault: true })
await op("companion.next", { timeout: 0 })
await op("companion.clear")
const DAY = 86_400_000
for (let d = 2; d <= 10; d++) for (let i = 0; i < 40; i++) {
  const at = new Date(Date.now() - d * DAY + i * 60_000).toISOString()
  await op("companion.heard", { channel: "chat-bot", id: `qa-${d}-${i}`, said: `Day ${d} question ${i}.`, answer: `Day ${d} answer ${i}.`, at })
}

const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } })
await ctx.addInitScript(() => { try { localStorage.setItem("vaultite.prefs", JSON.stringify({ ...JSON.parse(localStorage.getItem("vaultite.prefs") || "{}"), rightSidebar: true })) } catch {} })
const page = watch(await ctx.newPage(), { label: "desktop" })
await page.goto(`${B}/#file/${enc(PLAIN)}`)
await page.locator(`.file-view[data-path="${PLAIN}"]:visible .cm-content`).waitFor({ timeout: 15000 })
const panel = page.locator('aside[data-side="right"] [data-log]')
await panel.waitFor({ timeout: 8000 })
const name = (await op("companion.status")).name
check("the panel is the companion's log, named after it, with no Talk and Comments switch",
  (await page.locator('aside[data-side="right"] [data-panel="companion:log"] [data-heading]').first().getAttribute("data-heading")) === name && !(await panel.locator('[role="radiogroup"]').count()), name)

const ASKS = ["What's on my plate today?", "Remind me what Alice said about the launch.", "How long is the Lisbon trip?"]
const line = panel.locator("[data-ask-line] textarea")
for (const [i, q] of ASKS.entries()) {
  await line.fill(q)
  await line.press("Enter")
  if (i === 0) check("an ask shows at once", await until(async () => (await panel.locator("[data-log-turn]").last().innerText()).includes(q), 400))
  const m = await next("ask")
  if (i === 0) check("it reaches the companion, not tied to a note", m?.text === q && !m.path, m)
  await op("companion.say", { text: `Answer ${i + 1}: here's what I found.` })
  await op("companion.next", { timeout: 0 })
}
check("its answers come in live, under their asks", await until(async () => (await panel.locator("[data-log-turn]").last().innerText()).includes(`Answer ${ASKS.length}:`), 9000))
const sight = () => page.evaluate(() => {
  const log = document.querySelector('aside[data-side="right"] [data-log]'), ask = log.querySelector("[data-ask-line]"), box = log.closest("[data-panel-scroll]")
  const inner = [...log.querySelectorAll("*")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight && !e.closest("[data-ask-line]"))
  return { inner: inner.length, askShown: ask.getBoundingClientRect().bottom <= box.getBoundingClientRect().bottom + 1, foot: Math.round(innerHeight - ask.getBoundingClientRect().bottom) }
})
const at = await sight()
check("one scroller, the panel's box, its composer in sight at the foot", at.inner === 0 && at.askShown && at.foot < 40, at)
const turn = panel.locator("[data-log-turn]").filter({ hasText: ASKS[0] }), meta = turn.locator("[data-turn-meta]")
await page.mouse.move(5, 5); await wait(250)
const faded = Number(await meta.evaluate((el) => getComputedStyle(el).opacity))
await turn.hover(); await wait(300)
check("a turn's time shows on hover, over the gap above its ask", faded === 0 && Number(await meta.evaluate((el) => getComputedStyle(el).opacity)) === 1, faded)
await page.screenshot({ path: `${OUT}desktop.png` })

let answered = null
const calls = [], ask = (id, what) => ({ id, who: "Rename", tint: "orange", state: "needs you", since: 0, terminal: id, ask: { what } })
let presences = [ask("qa-term", "Do you want to proceed?"), ask("qa-term2", "Do you want to make this edit to README.md?")]
await page.route("**/api/ops/companion.knocks", (r) => r.fulfill({ json: { knocks: [], presences } }))
await page.route("**/api/ops/companion.presence-answer", (r) => {
  const b = JSON.parse(r.request().postData() ?? "{}")
  calls.push(`answer ${b.id} ${b.answer}`)
  if (b.id === "qa-term") answered = b
  presences = presences.map((p) => (p.id === b.id ? { ...p, state: "working", ask: undefined } : p))
  return r.fulfill({ json: { id: b.id, who: "Rename", answer: b.answer } })
})
await page.route("**/api/ops/terminal.send", (r) => { const b = JSON.parse(r.request().postData() ?? "{}"); calls.push(`send ${b.id} ${b.text}`); return r.fulfill({ json: { id: b.id, submitted: true } }) })
for (const [id, q] of [["qa-term", "Run `git push origin rename-beta-flag`?"], ["qa-term2", "Edit the readme?"]]) {
  await op("companion.session-line", { session: `terminal:${id}`, state: "working", title: "Rename the beta flag", by: "user", where: "This Mac" })
  await op("companion.session-line", { session: `terminal:${id}`, state: "needs you", title: "Rename the beta flag", by: "user", where: "This Mac", text: q })
}
const card = panel.locator('[data-needs][data-session="terminal:qa-term"]'), card2 = panel.locator('[data-needs][data-session="terminal:qa-term2"]')
check("its needs-you card comes in live, showing what Approve answers (its terminal's question, not the log's older words), with Approve, Decline and Reply",
  await until(async () => (await card.count()) === 1 && (await card.locator("[data-question]").innerText()) === "Do you want to proceed?" &&
  (await card.locator('[data-choice="Approve"]').count()) === 1 && (await card.locator("[data-reply]").count()) === 1, 8000), await card.innerText().catch(() => ""))
await page.screenshot({ path: `${OUT}needs.png` })
await card.locator('[data-choice="Approve"]').focus()
await page.keyboard.press("Enter")
check("Approve answers through the notch's path, saying what it asked", await until(() => answered?.id === "qa-term" && answered.answer === "approve" && answered.what === "Do you want to proceed?"), answered)
check("answered, its card at the live end folds to a line saying so", await until(async () => /you approved/.test(await panel.locator('[data-answered="terminal:qa-term"]').innerText().catch(() => ""))))
await card2.locator("[data-reply]").focus()
await page.keyboard.press("Enter")
await card2.locator('input[aria-label="Reply"]').fill("no, use 2 commits")
await card2.locator('input[aria-label="Reply"]').press("Enter")
check("Reply declines what it asks first, then types the words once it's back at its prompt", await until(() => calls.includes("send qa-term2 no, use 2 commits")) &&
  calls.indexOf("answer qa-term2 deny") >= 0 && calls.indexOf("answer qa-term2 deny") < calls.indexOf("send qa-term2 no, use 2 commits"), calls)
await ctx.close()

const tctx = await browser.newContext({ viewport: { width: 1280, height: 820 } })
const tab = watch(await tctx.newPage(), { label: "page" })
await tab.goto(`${B}/#view/companion-log`)
const log = tab.locator("[data-log][data-own]")
await log.locator("[data-log-turn]").first().waitFor({ timeout: 10000 })
const days = () => log.locator("[data-day-row]").count()
const earliest = async () => (await log.locator("[data-day-row]").evaluateAll((els) => els.map((e) => e.dataset.entry))).sort()[0] ?? ""
await log.hover()
await until(async () => !!(await earliest()))
const firstDay = await earliest()
for (let i = 0; i < 80 && (await earliest()) >= firstDay; i++) { await tab.mouse.wheel(0, -1200); await wait(120) }
check("scrolled back, earlier days come in above, a day label each", !!firstDay && (await earliest()) < firstDay, { firstDay, now: await earliest() })
check("scrolled up, the way back to the latest is a pill", await tab.locator("[data-latest]").isVisible())
await tab.screenshot({ path: `${OUT}page-back.png` })
await tab.locator("[data-log-search] input").fill("Day 4 question 7.")
check("search finds what matches across the log, its day kept, the words marked", await until(async () => (await log.locator("[data-log-turn]").count()) === 1 && (await days()) === 1 &&
  await tab.evaluate(() => (CSS.highlights.get("log-search")?.size ?? 0) > 0), 6000), { turns: await log.locator("[data-log-turn]").allInnerTexts(), days: await days() })
await tab.locator("[data-log-search] input").press("Escape")
await tab.locator("[data-log-show]").click()
await tab.getByRole("menuitemradio", { name: "Sessions" }).click()
check("Sessions shows only them", await until(async () => (await log.locator("[data-log-turn]").count()) === 0 && (await log.locator('[data-session="terminal:qa-term"]').count()) > 0))
await tab.screenshot({ path: `${OUT}page-sessions.png` })
await tab.locator("[data-log-show]").click()
await tab.getByRole("menuitemradio", { name: "Everything" }).click()
await log.locator("[data-log-turn]").first().waitFor({ timeout: 8000 })
await log.hover(); await tab.mouse.wheel(0, -2400)
await tab.locator("[data-latest]").waitFor({ timeout: 5000 })
await log.locator("[data-ask-line] textarea").fill("Sent while scrolled up")
await log.locator("[data-ask-line] textarea").press("Enter")
check("sending while scrolled up brings the stream to its end, the ask in sight", await until(async () => {
  const b = await log.locator(".lg-bubble", { hasText: "Sent while scrolled up" }).boundingBox().catch(() => null), box = await log.boundingBox()
  return !!b && !!box && b.y + b.height <= box.y + box.height && b.y >= box.y
}, 6000))
await tctx.close()

const dctx = await browser.newContext({ viewport: { width: 1280, height: 820 } })
const dp = watch(await dctx.newPage(), { label: "did" })
await dp.route("**/api/ops/companion.log", async (r) => {
  const res = await r.fetch(), j = await res.json()
  const a = (j.entries ?? []).findLast((e) => e.kind === "answer" && e.said?.some((t) => t.startsWith(`Answer ${ASKS.length}:`)))
  if (a) a.did = ["wrote 3 lines in QA log/Plain.md"]
  return r.fulfill({ response: res, json: j })
})
await dp.route("**/api/ops/claude-code.chat-read", (r) => r.fulfill({ json: { entries: [] } }))
await dp.goto(`${B}/#view/companion-log`)
const did = dp.locator("[data-log][data-own] [data-did]").last()
await did.waitFor({ timeout: 10000 })
const didText = await did.innerText()
await did.focus()
await dp.keyboard.press("Enter")
const unfolded = dp.locator("[data-log][data-own] [data-acts-of]").last()
await until(async () => (await unfolded.locator("[data-kept]").count()) > 0, 4000)
check("a did-line unfolded with no acts kept says so, never its own line again", /3 lines/.test(didText) && !(await unfolded.innerText()).includes(didText.trim()),
  { didText, unfolded: await unfolded.innerText() })
await dctx.close()

const ph = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const pq = watch(await ph.newPage(), { label: "phone" })
await pq.goto(`${B}/#view/companion-log`)
const plog = pq.locator("[data-log][data-fit=phone]")
check("phone: its own page of the log", await until(async () => (await plog.locator("[data-log-turn]").count()) > 0, 10000))
const field = await plog.locator("[data-ask-line]").boundingBox()
check("phone: its composer fits a finger", !!field && field.height >= 44, field)
await pq.screenshot({ path: `${OUT}phone.png` })
await ph.close()

rmSync(file(DIR), { recursive: true, force: true })
for (const r of restore) r()
await done()
