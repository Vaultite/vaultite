// The memory-cap proposal pictured: the top of a 4,000-entry live chat as today, and with only its last 2,000 entries kept
//   node capshots.mjs <base> <out dir>
import { launch } from "/Users/lucas/Documents/personal/Projects/vaultite-jc17ud1w/web/qa/lib/qa.mjs"
import { routeSocket } from "/Users/lucas/Documents/personal/Projects/vaultite-jc17ud1w/web/qa/lib/sockets.mjs"
const [B, OUT] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms))
const at = (s) => new Date(Date.UTC(2026, 10, 2, 9) + s * 1000).toISOString()
const entry = (n) => n % 12 === 0 ? { k: "user", id: `u${n}`, text: `Now do part ${n}`, at: at(n) } : n % 12 === 11 ? { k: "result", id: `r${n}`, ok: true, ms: 40000, at: at(n) }
  : n % 3 === 0 ? { k: "text", id: `m${n}:1`, text: `Part ${n - (n % 12)} is done: the launch page reads its date now.`, at: at(n) } : { k: "tool", id: `t${n}`, name: "Bash", summary: "npm run check", input: { command: "npm run check", description: "Run the checks" }, result: "ok", at: at(n) }
const S = { id: "qa-chat", state: "idle", cwd: "/Users/alice/lighthouse", account: "default", by: "app", model: "claude-opus-5-5", effort: "high", mode: "auto", started: 0, at: 0, asks: [], seq: 1, told: 0, turn: null, background: 0 }
const all = Array.from({ length: 4000 }, (_, n) => entry(n))
const browser = await launch({})
for (const [name, entries, start] of [["today", all, 0], ["capped-at-2000", all.slice(2000), 2000]]) {
  const p = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" })).newPage()
  await routeSocket(p, /\/api\/claude-code\/chat\/qa-chat$/, (ws) => ws.send(JSON.stringify({ t: "hello", id: "qa-chat", found: true, s: S, title: "A long session", cwd: "/Users/alice/lighthouse", account: "default", model: "claude-opus-5-5", effort: "high", tui: null, driven: "", history: { entries, start, total: 4000 } })))
  await p.goto(`${B}#view/claude-session%2Fqa-chat`)
  await p.locator("[data-chat=qa-chat] [data-entries]").waitFor({ timeout: 60000 }); await wait(2000)
  await p.evaluate(() => { document.querySelector("[data-chat=qa-chat] [data-entries]").closest(".overflow-y-auto").scrollTop = 0 })
  await wait(800); await p.mouse.move(1, 899)
  await p.screenshot({ path: `${OUT}/proposal-memory-cap-top-of-a-4000-entry-chat-${name}-wide.png` })
  await p.context().close()
}
await browser.close()
