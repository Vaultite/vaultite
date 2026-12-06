// A made-up long chat: N entries arrive live over many turns, then words stream into the last. Cost per streamed word.
// node chat.mjs <base> [--sizes 300,1500,4000]
import { chromium } from "playwright-core"
import { routeSocket } from "/home/user/vaultite/web/qa/lib/sockets.mjs"
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d }
const B = argv[0], SIZES = opt("sizes", "300,1500,4000").split(",").map(Number), wait = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await chromium.launch({ executablePath: process.env.VAULTITE_CHROME, args: ["--js-flags=--expose-gc", "--enable-precise-memory-info", "--mute-audio"] })
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" })).newPage()
const at = (s) => new Date(Date.now() - 6_000_000 + s * 1000).toISOString()
const S = (state) => ({ id: "qa-chat", state, cwd: "/Users/alice/lighthouse", account: "default", by: "app", model: "claude-opus-5-5", effort: "high", mode: "auto", started: Date.now() - 600_000, at: Date.now() - 5000, asks: [], seq: 1, told: 0, turn: null, background: 0 })
const para = (n) => `Step ${n}: the **launch page** builds from its front matter now, and \`build.ts\` reads the date.\n\n- one thing checked\n- another thing checked\n\n\`\`\`ts\nconst date = front.launch ?? today()\nconsole.log(date)\n\`\`\`\n`
const entry = (n) => n % 12 === 0 ? { k: "user", id: `u${n}`, text: `Now do part ${n}`, at: at(n) }
  : n % 12 === 11 ? { k: "result", id: `r${n}`, ok: true, ms: 40000, at: at(n) }
  : n % 3 === 0 ? { k: "text", id: `m${n}:0`, text: para(n), at: at(n) }
  : { k: "tool", id: `t${n}`, name: n % 2 ? "Bash" : "Read", summary: n % 2 ? "npm run check" : "web/src/build.ts", input: n % 2 ? { command: "npm run check", description: "Run the checks" } : { file_path: "/Users/alice/lighthouse/web/src/build.ts" }, result: "ok\n".repeat(30), at: at(n) }
let sock = null
await routeSocket(page, /\/api\/claude-code\/chat\/qa-chat$/, (ws) => { sock = ws; ws.send(JSON.stringify({ t: "hello", id: "qa-chat", found: true, s: S("working"), title: "A long session", cwd: "/Users/alice/lighthouse", account: "default", model: "claude-opus-5-5", effort: "high", tui: null, driven: "", history: { entries: Array.from({ length: 24 }, (_, n) => entry(n)), start: 0, total: 24 } })) })
await page.goto(`${B}#view/claude-session%2Fqa-chat`)
await page.locator("[data-chat=qa-chat] [data-entries]").waitFor({ timeout: 30000 }); await wait(1500)
const cdp = await page.context().newCDPSession(page); await cdp.send("Performance.enable")
const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]))
let n = 24
for (const size of SIZES) {
  const t0 = await metrics()
  for (; n < size; n++) { sock.send(JSON.stringify({ t: "put", e: entry(n) })); if (n % 20 === 0) await wait(20) }
  await wait(3000); const t1 = await metrics()
  // a turn's words streaming: 200 updates of one live text entry, 30 a second
  sock.send(JSON.stringify({ t: "put", e: { k: "user", id: `us${size}`, text: "Explain it", at: at(n) } }))
  let text = ""; const a = await metrics()
  for (let i = 0; i < 200; i++) { text += `word${i} and more `; if (i % 20 === 19) text += "\n\n"; sock.send(JSON.stringify({ t: "put", e: { k: "text", id: `stream${size}:0`, text, at: at(n), live: true } })); await wait(33) }
  await wait(1500); const b = await metrics()
  for (let i = 0; i < 3; i++) { await cdp.send("HeapProfiler.collectGarbage"); await wait(200) }
  const c = await cdp.send("Memory.getDOMCounters"); const heap = await page.evaluate(() => performance.memory.usedJSHeapSize)
  const d = (k) => +((b[k] - a[k]) * 1000 / 200).toFixed(2)
  console.log(JSON.stringify({ entries: size, arriveS: +(t1.TaskDuration - t0.TaskDuration).toFixed(2), perStreamedWordMs: { task: d("TaskDuration"), script: d("ScriptDuration"), style: d("RecalcStyleDuration"), layout: d("LayoutDuration") }, heapMB: +(heap / 1048576).toFixed(1), nodes: c.nodes, live: await page.evaluate(() => document.querySelectorAll("[data-entries] *").length), listeners: c.jsEventListeners }))
}
await browser.close()
