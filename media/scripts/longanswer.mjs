// One answer streamed for 1,500 updates in a 300-entry chat: the cost of an update as the answer grows.
import { launch } from "/Users/lucas/Documents/personal/Projects/vaultite-jc17ud1w/web/qa/lib/qa.mjs"
import { routeSocket } from "/Users/lucas/Documents/personal/Projects/vaultite-jc17ud1w/web/qa/lib/sockets.mjs"
const B = process.argv[2], wait = (ms) => new Promise((r) => setTimeout(r, ms))
const at = (s) => new Date(Date.UTC(2026, 10, 2, 9) + s * 1000).toISOString()
const S = { id: "qa-chat", state: "working", cwd: "/Users/alice/lighthouse", account: "default", by: "app", model: "claude-opus-5-5", effort: "high", mode: "auto", started: Date.now() - 600_000, at: Date.now() - 5000, asks: [], seq: 1, told: 0, turn: null, background: 0 }
const browser = await launch({})
const p = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" })).newPage()
let ws
await routeSocket(p, /\/api\/claude-code\/chat\/qa-chat$/, (w) => { ws = w; w.send(JSON.stringify({ t: "hello", id: "qa-chat", found: true, s: S, title: "A long answer", cwd: "/Users/alice/lighthouse", account: "default", model: "claude-opus-5-5", effort: "high", tui: null, driven: "", history: { entries: [{ k: "user", id: "u0", text: "Explain everything", at: at(0) }], start: 0, total: 1 } })) })
await p.goto(`${B}#view/claude-session%2Fqa-chat`)
await p.locator("[data-chat=qa-chat] [data-entries]").waitFor({ timeout: 30000 }); await wait(1500)
const cdp = await p.context().newCDPSession(p); await cdp.send("Performance.enable")
const m = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]))
let text = ""
for (let block = 0; block < 4; block++) {
  if (block === 3) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 100 }); await cdp.send("Profiler.start") }
  const a = await m()
  for (let i = 0; i < 250; i++) { text += `word${i} and **more** \`code\` `; if (i % 25 === 24) text += "\n\n- a point\n- another\n\n"; ws.send(JSON.stringify({ t: "put", e: { k: "text", id: "m1:0", text, at: at(1), live: true } })); await wait(33) }
  await wait(800)
  const b = await m(), d = (k) => +((b[k] - a[k]) * 1000 / 250).toFixed(2)
  if (block === 3) {
    const pr = (await cdp.send("Profiler.stop")).profile, dt = new Map(), by = new Map()
    pr.samples.forEach((id, i) => dt.set(id, (dt.get(id) ?? 0) + (pr.timeDeltas[i] ?? 0)))
    for (const n of pr.nodes) { const f = n.callFrame, k = `${f.functionName || "(anon)"} ${f.url.replace(/^.*\/assets\//, "")}:${f.lineNumber}:${f.columnNumber}`; by.set(k, (by.get(k) ?? 0) + (dt.get(n.id) ?? 0)) }
    for (const [k, us] of [...by].sort((x, y) => y[1] - x[1]).slice(0, 25)) console.log((us / 1000 / 250).toFixed(3), k)
  }
  console.log(JSON.stringify({ chars: text.length, perUpdateMs: { task: d("TaskDuration"), script: d("ScriptDuration"), style: d("RecalcStyleDuration"), layout: d("LayoutDuration") } }))
}
await browser.close()
