//   node web/qa/companion-latest.mjs <base url> <vault path> (WRITES the log; plugins/core/companion/log/, core/followend.ts)
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { qa, until } from "./lib/qa.mjs"
const { args: [BASE, VAULT], browser, check, watch, done } = await qa(import.meta.url)
const B = BASE.replace(/\/+$/, "")
const file = (rel) => `${VAULT}/${rel}`
const keep = (rel) => { const was = existsSync(file(rel)) ? readFileSync(file(rel), "utf8") : null; return () => { if (was === null) rmSync(file(rel), { force: true }); else writeFileSync(file(rel), was) } }
const restore = [keep(".vaultite/plugins/companion/data.json"), keep(".vaultite/plugins.json"), keep(".vaultite/sidebars.json")]
const patch = (p, body) => fetch(`${B}/api/${p}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json())
const op = (id, params = {}) => fetch(`${B}/api/ops/${id}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Vaultite-Client": "cli", "X-Vaultite-Agent": "claude-code" }, body: JSON.stringify(params) }).then((r) => r.json())

const plugins = JSON.parse(readFileSync(file(".vaultite/plugins.json"), "utf8") || "{}")
if (!(plugins.enabled ?? []).includes("companion")) {
  writeFileSync(file(".vaultite/plugins.json"), JSON.stringify({ ...plugins, enabled: [...(plugins.enabled ?? []), "companion"] }, null, 2))
  await until(async () => (await op("companion.status")).name, 8000)
}
await patch("config/plugin/companion", { mode: "quiet" })
await op("panel.right", { panel: "log", vault: true })
await op("companion.next", { timeout: 0 })
await op("companion.clear")

const para = (n, i) => `Paragraph ${n} of answer ${i}: the plan holds, the trip is booked, and Alice wants the launch notes before Friday so the team can read them on the train.`
const long = (i) => [`Answer ${i}.`, ...Array.from({ length: 2 + (i * 7) % 11 }, (_, n) => (n % 3 === 2 ? `- point ${n}\n- point ${n + 1}` : para(n, i)))].join("\n\n")
const DAY = 86_400_000, N = 120
for (let i = 0; i < N; i++) {
  const at = new Date(Date.now() - (N - i) * DAY / 12).toISOString()
  await op("companion.heard", { channel: "chat-bot", id: `qa-latest-${i}`, said: `Question ${i}.`, answer: i === N - 1 ? `The newest answer.\n\n${para(0, i)}` : long(i), at })
}

const scrollerOf = (root) => {
  for (let p = root.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p
  return null
}
const where = (page, sel) => page.evaluate(([sel, scrollerSrc]) => {
  const find = new Function(`return ${scrollerSrc}`)()
  const root = document.querySelector(`${sel} [data-companion-talk]`)
  const box = root && find(root)
  if (!box) return null
  const last = [...root.querySelectorAll("[data-log-turn]")].at(-1), r = last?.getBoundingClientRect(), b = box.getBoundingClientRect()
  const foot = root.querySelector("[data-log-composer]")?.getBoundingClientRect()
  return { gap: Math.round(box.scrollHeight - box.scrollTop - box.clientHeight), top: Math.round(box.scrollTop), newest: !!last?.innerText.includes("The newest answer"),
    inSight: !!r && r.bottom <= (foot?.top ?? b.bottom) + 2 && r.bottom > b.top, pill: !!root.parentElement?.querySelector("[data-latest]") }
}, [sel, scrollerOf.toString()])
const atEnd = (w) => !!w && w.gap <= 4 && w.newest && w.inSight
const holdsThroughout = async (fn, ms) => {
  const end = Date.now() + ms
  let ok = true
  await until(async () => { if (!(await fn())) ok = false; return !ok || Date.now() > end }, ms + 2000, 80)
  return ok
}
const wheelUp = async (page, sel, times) => {
  const b = await page.locator(`${sel} [data-log-composer]`).boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y - 150)
  for (let i = 0; i < times; i++) await page.mouse.wheel(0, -900)
  let was = -1
  await until(async () => { const top = (await where(page, sel))?.top; const still = top === was; was = top; return still }, 5000, 250)
}

async function surface(label, page, sel) {
  await page.locator(`${sel} [data-log-turn]`).first().waitFor({ timeout: 15000 })
  check(`${label}: it opens at the latest, the newest answer in sight over the composer`, await until(async () => atEnd(await where(page, sel)), 6000), await where(page, sel))
  check(`${label}: and stays there while the rows around it are measured`, await holdsThroughout(async () => atEnd(await where(page, sel)), 1500), await where(page, sel))
  check(`${label}: at the latest, no Latest pill`, !(await where(page, sel))?.pill)

  await op("companion.heard", { channel: "chat-bot", id: `qa-latest-live-${label}`, said: `Live ${label}.`, answer: `The newest answer, live on the ${label}.\n\n${long(3)}`, at: new Date().toISOString() })
  check(`${label}: pinned at the end, a new long answer comes into sight whole`, await until(async () => {
    const w = await where(page, sel)
    return !!w && w.gap <= 4 && await page.locator(`${sel} [data-log-turn]`).last().innerText().then((t) => t.includes(`live on the ${label}`))
  }, 6000), await where(page, sel))

  await wheelUp(page, sel, 12)
  await until(async () => (await where(page, sel))?.pill, 4000)
  const up = await where(page, sel)
  check(`${label}: scrolled up, the Latest pill shows`, !!up?.pill && up.gap > 2000, up)
  const first = await page.locator(`${sel} [data-log-turn]`).first().innerText()
  await op("companion.heard", { channel: "chat-bot", id: `qa-latest-up-${label}`, said: `Up ${label}.`, answer: `The newest answer, while scrolled up on the ${label}.`, at: new Date().toISOString() })
  await until(async () => (await page.locator(`${sel} [data-log-turn]`).filter({ hasText: `scrolled up on the ${label}` }).count()) > 0, 6000)
  const after = await where(page, sel)
  check(`${label}: scrolled up, a new entry leaves the place read where it was`, !!after && Math.abs(after.top - up.top) <= 4 && after.gap > 2000 &&
    (await page.locator(`${sel} [data-log-turn]`).first().innerText()) === first, { up, after })

  await page.locator(`${sel} [data-latest]`).click()
  check(`${label}: one press of Latest lands at the very end`, await until(async () => atEnd(await where(page, sel)), 5000), await where(page, sel))
  check(`${label}: and stays there, its pill gone`, await holdsThroughout(async () => { const w = await where(page, sel); return atEnd(w) && !w.pill }, 1200), await where(page, sel))
}

const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: "no-preference" })
await ctx.addInitScript(() => { try { localStorage.setItem("vaultite.prefs", JSON.stringify({ ...JSON.parse(localStorage.getItem("vaultite.prefs") || "{}"), rightSidebar: true })) } catch {} })
const desk = watch(await ctx.newPage(), { label: "panel" })
await desk.goto(`${B}/`)
await surface("panel", desk, 'aside[data-side="right"] [data-log]')
await ctx.close()

const tctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: "no-preference" })
const tab = watch(await tctx.newPage(), { label: "page" })
await tab.goto(`${B}/#view/companion-log`)
await surface("page", tab, "[data-log][data-own][data-fit=page]")
await tctx.close()

const ph = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "no-preference" })
const pq = watch(await ph.newPage(), { label: "phone" })
await pq.goto(`${B}/#view/companion-log`)
await surface("phone", pq, "[data-log][data-fit=phone]")
await ph.close()

await op("companion.clear")
for (const r of restore) r()
await done()
