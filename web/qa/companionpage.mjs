// The Companion page (usage and limits) and the log's page: a Talk key ask, its answer and its details.
// WRITES a day's logs in the server's local dir: throwaway server only.
//   node web/qa/companionpage.mjs <base url> <server's VAULTITE_LOCAL> [out dir]
import { appendFileSync, mkdirSync, readdirSync } from "node:fs"
import path from "node:path"
import { qa, until, wait } from "./lib/qa.mjs"
const { args: [B, LOCAL, OUT = "/tmp/companionpage-shots/"], browser, check, watch, done } = await qa(import.meta.url)
mkdirSync(OUT, { recursive: true })
const call = async (id, body = {}) => {
  const r = await fetch(new URL(`/api/ops/${id}`, B), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
  return { status: r.status, body: await r.json().catch(() => null) }
}
const dir = path.join(LOCAL, "companion", readdirSync(path.join(LOCAL, "companion"))[0])
const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, t = Date.now() - 60_000
appendFileSync(path.join(dir, `moments-${day}.jsonl`), `${JSON.stringify({ kind: "ask", for: "Vaulty", text: "What's this button for?", app: "com.example.app", title: "Example", summoned: true, voice: true, waited: 120, seq: 9001, t })}\n`)
appendFileSync(path.join(dir, `actions-${day}.jsonl`), [{ t: t + 300, as: "Vaulty (summoned)", op: "sent" }, { t: t + 1400, as: "Vaulty (summoned)", op: "word" },
  { t: t + 1500, as: "Vaulty (summoned)", op: "say", text: "It shares this page with your team." }, { t: t + 1600, as: "Vaulty (summoned)", op: "done" }].map((x) => JSON.stringify(x)).join("\n") + "\n")

const page = watch(await browser.newPage({ viewport: { width: 1280, height: 860 } }))
try {
  const r = await call("companion.log", {})
  const e = r.body?.entries?.find((x) => x.seq === 9001), a = r.body?.entries?.filter((x) => x.kind === "answer" && x.re === e?.id) ?? []
  check("conversation has the ask, its channel and its answer", e?.channel === "voice" && a.some((x) => x.said?.[0] === "It shares this page with your team.") && a.some((x) => x.word > 1), e ?? r)
  const u = await call("companion.usage")
  check("usage answers", u.status === 200 && Array.isArray(u.body?.services), u)

  await page.goto(B)
  await page.waitForSelector("[data-ui='panel:pages:pages']")
  const o = await call("companion.page")
  check("page op opens its page", o.status === 200 && /Companion\.md$/.test(o.body?.path ?? ""), o)
  check("usage draws, and the talk is the log's, not the page's", await until(async () => !!(await page.$("[data-companion-usage]"))) && !(await page.$("[data-log]")))
  await page.screenshot({ path: `${OUT}page.png` })
  await page.goto(new URL("/#view/companion-log", B).href)
  const turn = page.locator("[data-log] [data-log-turn]").filter({ hasText: "What's this button for?" })
  check("the log's page has the ask and its answer", await until(async () => /It shares this page with your team/.test(await turn.innerText().catch(() => ""))))
  await turn.locator("[data-reply]").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Details" }).click()
  check("its details: when the first word came", await until(async () => /First word/.test(await turn.locator("[data-log-details]").innerText().catch(() => ""))))
  await page.screenshot({ path: `${OUT}log.png` })
  await wait(300)
} finally { await done() }
