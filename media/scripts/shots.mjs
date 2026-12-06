// A made-up 4,000-entry chat pictured (idle, so nothing moves): at its end, scrolled up, a turn's work open; wide and phone.
//   node shots.mjs <base> <out dir> <before|after>
import { mkdirSync } from "node:fs"
import { launch } from "/Users/lucas/Documents/personal/Projects/vaultite-jc17ud1w/web/qa/lib/qa.mjs"
import { routeSocket } from "/Users/lucas/Documents/personal/Projects/vaultite-jc17ud1w/web/qa/lib/sockets.mjs"
const [B, OUT, WHICH] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms))
mkdirSync(OUT, { recursive: true })
const at = (s) => new Date(Date.UTC(2026, 10, 2, 9) + s * 1000).toISOString()
const para = (n) => `Step ${n}: the **launch page** builds from its front matter now, and \`build.ts\` reads the date.\n\n- one thing checked\n- another thing checked\n\n\`\`\`ts\nconst date = front.launch ?? today()\n\`\`\`\n`
function entry(n) {
  const k = n % 12
  if (k === 0) return { k: "user", id: `u${n}`, text: `Now do part ${n}`, at: at(n) }
  if (k === 1) return { k: "thinking", id: `m${n}:0`, text: `I should look at part ${n} first.`, at: at(n) }
  if (k === 11) return { k: "result", id: `r${n}`, ok: true, ms: 40000 + n, at: at(n) }
  if (k === 6) return { k: "tool", id: `t${n}`, name: "Agent", summary: "Look around", input: { description: "Look around", prompt: "Find where the date is set" }, result: "Found it in `site/build.ts`.", at: at(n) }
  if (k === 7) return { k: "tool", id: `t${n}`, name: "Grep", summary: "launch", input: { pattern: "launch" }, result: "site/build.ts:14", at: at(n), parent: `t${n - 1}` }
  if (k === 8) return { k: "tool", id: `t${n}`, name: "Edit", summary: "site/build.ts", input: { file_path: "/Users/alice/lighthouse/site/build.ts", old_string: "a\nb", new_string: "a\nc\nd" }, result: "The file has been updated.", at: at(n) }
  if (k % 3 === 0) return { k: "text", id: `m${n}:1`, text: para(n), at: at(n) }
  return { k: "tool", id: `t${n}`, name: n % 2 ? "Bash" : "Read", summary: n % 2 ? "npm run check" : "web/src/build.ts", input: n % 2 ? { command: "npm run check", description: "Run the checks" } : { file_path: "/Users/alice/lighthouse/web/src/build.ts" }, result: "ok\n".repeat(30), at: at(n) }
}
const S = { id: "qa-chat", state: "idle", cwd: "/Users/alice/lighthouse", account: "default", by: "app", model: "claude-opus-5-5", effort: "high", mode: "auto", started: 0, at: 0, asks: [], seq: 1, told: 0, turn: null, background: 0 }
const entries = Array.from({ length: 4000 }, (_, n) => entry(n))
const browser = await launch({})
for (const [size, vp] of [["wide", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, reducedMotion: "reduce", ...(size === "phone" ? { isMobile: true, hasTouch: true } : {}) })
  const p = await ctx.newPage()
  await routeSocket(p, /\/api\/claude-code\/chat\/qa-chat$/, (ws) => ws.send(JSON.stringify({ t: "hello", id: "qa-chat", found: true, s: S, title: "A long session", cwd: "/Users/alice/lighthouse", account: "default", model: "claude-opus-5-5", effort: "high", tui: null, driven: "", history: { entries, start: 0, total: entries.length } })))
  await p.goto(`${B}#view/claude-session%2Fqa-chat`)
  await p.locator("[data-chat=qa-chat] [data-entries]").waitFor({ timeout: 60000 })
  await wait(2500)
  const shot = async (name) => { await p.mouse.move(1, vp.height - 1); await wait(400); await p.screenshot({ path: `${OUT}/long-chat-4000-entries-${name}-${size}-${WHICH}.png` }) }
  await shot("at-the-end")
  await p.evaluate(() => { const el = document.querySelector("[data-chat=qa-chat] [data-entries]").closest(".overflow-y-auto"); el.scrollTop = el.scrollHeight / 2 })
  await wait(800)
  await shot("scrolled-halfway")
  await p.locator("[data-chat=qa-chat] [data-work] button[aria-expanded]").last().click()
  await wait(1200)
  await shot("last-turn-work-open")
  await ctx.close()
}
await browser.close()
