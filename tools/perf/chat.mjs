import fs from "node:fs"
import { launch } from "../../web/qa/lib/qa.mjs"
import { routeSocket } from "../../web/qa/lib/sockets.mjs"

const args = process.argv.slice(2)
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d }
const BASE = args.find((a) => /^https?:/.test(a))?.replace(/\/?$/, "/")
const USAGE = `What a long Claude Code chat costs its page, from a made-up session over its socket (no session runs, nothing written):
each size's cost per streamed update (30 a second), opening a chat that long, and scrolling it. Headless, reduced motion.
  node tools/perf/chat.mjs <base> [--sizes 300,1500,4000] [--updates 200] [--out r.json] [--only stream,open,scroll]
    [--turn 12]   entries a turn; 100000 is an agent working for hours in one turn, the words streamed into it
    [--renders]   components React draws per update (its walk costs script: take times from a run without it)
    [--profile]   the heaviest functions per update at the largest size, with the built code there`
if (!BASE) { console.error(USAGE); process.exit(2) }
const SIZES = opt("sizes", "300,1500,4000").split(",").map(Number), UPDATES = Number(opt("updates", "200")), OUT = opt("out", "")
const TURN = Number(opt("turn", "12")), ONLY = opt("only", "stream,open,scroll").split(","), RENDERS = args.includes("--renders"), PROFILE = args.includes("--profile")
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const T0 = Date.UTC(2026, 10, 2, 9)
const at = (s) => new Date(T0 + s * 1000).toISOString()
const S = (state) => ({ id: "qa-chat", state, cwd: "/Users/alice/lighthouse", account: "default", by: "app", model: "claude-opus-5-5", effort: "high", mode: "auto",
  started: Date.now() - 600_000, at: Date.now() - 5000, asks: [], seq: 1, told: 0, turn: null, background: 0 })
const para = (n) => `Step ${n}: the **launch page** builds from its front matter now, and \`build.ts\` reads the date.\n\n- one thing checked\n- another thing checked\n\n\`\`\`ts\nconst date = front.launch ?? today()\nconsole.log(date)\n\`\`\`\n`
function entry(n) {
  const t = n % TURN, k = t === 0 ? 0 : t === TURN - 1 ? 11 : 1 + (t % 10)
  if (k === 0) return { k: "user", id: `u${n}`, text: `Now do part ${n}`, at: at(n) }
  if (k === 1) return { k: "thinking", id: `m${n}:0`, text: `I should look at part ${n} first.`, at: at(n) }
  if (k === 11) return { k: "result", id: `r${n}`, ok: true, ms: 40000, at: at(n) }
  if (k === 6) return { k: "tool", id: `t${n}`, name: "Agent", summary: "Look around", input: { description: "Look around", prompt: "Find where the date is set" }, result: "Found it in `site/build.ts`.", at: at(n) }
  if (k === 7) return { k: "tool", id: `t${n}`, name: "Grep", summary: "launch", input: { pattern: "launch" }, result: "site/build.ts:14", at: at(n), parent: `t${n - 1}` }
  if (k === 8) return { k: "tool", id: `t${n}`, name: "Edit", summary: "site/build.ts", input: { file_path: "/Users/alice/lighthouse/site/build.ts", old_string: "a\nb", new_string: "a\nc\nd" }, result: "The file has been updated.", at: at(n) }
  if (k % 3 === 0) return { k: "text", id: `m${n}:1`, text: para(n), at: at(n) }
  return { k: "tool", id: `t${n}`, name: n % 2 ? "Bash" : "Read", summary: n % 2 ? "npm run check" : "web/src/build.ts",
    input: n % 2 ? { command: "npm run check", description: "Run the checks" } : { file_path: "/Users/alice/lighthouse/web/src/build.ts" }, result: "ok\n".repeat(30), at: at(n) }
}
const hello = (entries) => JSON.stringify({ t: "hello", id: "qa-chat", found: true, s: S("working"), title: "A long session", cwd: "/Users/alice/lighthouse", account: "default",
  model: "claude-opus-5-5", effort: "high", tui: null, driven: "", history: { entries, start: 0, total: entries.length } })

const COUNT_RENDERS_HOOK = `(() => { const P = window.__renders = { n: 0 }, COMP = new Set([0, 1, 11, 14, 15])
  const mount = (f) => { for (let c = f; c; c = c.sibling) { if (COMP.has(c.tag)) P.n++; if (c.child) mount(c.child) } }
  const walk = (f) => { for (let c = f.child; c; c = c.sibling) { const a = c.alternate
    if (!a) { if (COMP.has(c.tag)) P.n++; if (c.child) mount(c.child); continue }
    if (COMP.has(c.tag) && (c.flags & 1)) P.n++
    if (c.child !== a.child) walk(c) } }
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, isDisabled: false, renderers: new Map(), inject() { return 1 }, checkDCE() {},
    onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
    onCommitFiberRoot(_id, root) { try { const cur = root.current; if (!cur.alternate) mount(cur.child); else if (cur.child !== cur.alternate.child) walk(cur) } catch {} } } })()`
const browser = await launch({ args: ["--js-flags=--expose-gc", "--enable-precise-memory-info"] })
const result = { stream: [], open: [], scroll: [] }
async function page(first) {
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" })).newPage()
  if (RENDERS) await p.addInitScript(COUNT_RENDERS_HOOK)
  const sock = { ws: null }
  await routeSocket(p, /\/api\/claude-code\/chat\/qa-chat$/, (ws) => { sock.ws = ws; if (first) ws.send(hello(first)) })
  const cdp = await p.context().newCDPSession(p)
  await cdp.send("Performance.enable")
  const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]))
  const send = (m) => sock.ws.send(JSON.stringify(m))
  const gc = async () => { for (let i = 0; i < 3; i++) { await cdp.send("HeapProfiler.collectGarbage"); await wait(200) } }
  return { p, cdp, metrics, send, gc, go: async () => { await p.goto(`${BASE}#view/claude-session%2Fqa-chat`); await p.locator("[data-chat=qa-chat] [data-entries]").waitFor({ timeout: 30000 }); await wait(1500) } }
}
function heaviest(profile) {
  const by = new Map(), dt = new Map()
  profile.samples.forEach((id, i) => dt.set(id, (dt.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0)))
  for (const n of profile.nodes) {
    const f = n.callFrame, where = `${f.url.replace(/^.*\/assets\//, "")}:${f.lineNumber}:${f.columnNumber}`
    let code = ""
    try { const file = new URL(`../../web/dist/assets/${where.split(":")[0]}`, import.meta.url); code = fs.readFileSync(file, "utf8").split("\n")[f.lineNumber]?.slice(f.columnNumber, f.columnNumber + 70) ?? "" } catch {}
    const k = `${f.functionName || "(anonymous)"} ${where} ${code}`
    by.set(k, (by.get(k) ?? 0) + (dt.get(n.id) ?? 0))
  }
  const js = [...by].filter(([k]) => !/^\((idle|program|garbage collector)\)/.test(k)).reduce((s, [, us]) => s + us, 0)
  console.log(`${(js / 1000 / UPDATES).toFixed(3)} ms/update of JavaScript in all`)
  for (const [k, us] of [...by].sort((x, y) => y[1] - x[1]).slice(0, 30)) console.log(`${(us / 1000 / UPDATES).toFixed(3)} ms/update  ${k}`)
}
const per = (a, b, n) => Object.fromEntries(["TaskDuration", "ScriptDuration", "RecalcStyleDuration", "LayoutDuration"].map((k) => [k.replace("Duration", "").replace("Recalc", "").toLowerCase(), +((b[k] - a[k]) * 1000 / n).toFixed(2)]))

if (ONLY.includes("stream")) {
  const P = await page(Array.from({ length: 24 }, (_, n) => entry(n)))
  await P.go()
  let n = 24
  for (const size of SIZES) {
    for (; n < size; n++) { P.send({ t: "put", e: entry(n) }); if (n % 20 === 0) await wait(20) }
    await wait(3000)
    if (TURN < 100000) P.send({ t: "put", e: { k: "user", id: `us${size}`, text: "Explain it", at: at(n) } })
    await wait(500)
    let text = ""
    const r0 = RENDERS ? await P.p.evaluate(() => window.__renders.n) : 0
    const profiling = PROFILE && size === SIZES.at(-1)
    if (profiling) { await P.cdp.send("Profiler.enable"); await P.cdp.send("Profiler.setSamplingInterval", { interval: 100 }); await P.cdp.send("Profiler.start") }
    const a = await P.metrics()
    for (let i = 0; i < UPDATES; i++) {
      text += `word${i} and more `
      if (i % 20 === 19) text += "\n\n"
      P.send({ t: "put", e: { k: "text", id: `stream${size}:0`, text, at: at(n), live: true } })
      await wait(33)
    }
    await wait(1500)
    const b = await P.metrics()
    if (profiling) heaviest((await P.cdp.send("Profiler.stop")).profile)
    const renders = RENDERS ? +((await P.p.evaluate(() => window.__renders.n) - r0) / UPDATES).toFixed(1) : undefined
    P.send({ t: "put", e: { k: "text", id: `stream${size}:0`, text, at: at(n) } })
    P.send({ t: "put", e: { k: "result", id: `rs${size}`, ok: true, ms: 9000, at: at(n) } })
    await wait(1000)
    await P.gc()
    const c = await P.cdp.send("Memory.getDOMCounters")
    const heap = await P.p.evaluate(() => performance.memory.usedJSHeapSize)
    const row = { entries: size, perUpdateMs: per(a, b, UPDATES), renders, heapMB: +(heap / 1048576).toFixed(1), nodes: c.nodes, listeners: c.jsEventListeners }
    result.stream.push(row)
    console.log(JSON.stringify({ stream: row }))
  }
  await P.p.context().close()
}

if (ONLY.includes("open") || ONLY.includes("scroll")) {
  for (const size of SIZES) {
    const P = await page(null)
    await P.p.goto(`${BASE}#view/claude-session%2Fqa-chat`)
    await P.p.locator("[data-chat=qa-chat]").waitFor({ timeout: 30000 })
    await wait(1500)
    const a = await P.metrics(), t = Date.now()
    P.send(JSON.parse(hello(Array.from({ length: size }, (_, n) => entry(n)))))
    await P.p.locator("[data-chat=qa-chat] [data-entries]").waitFor({ timeout: 60000 })
    await P.p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const shown = Date.now() - t, b = await P.metrics()
    if (ONLY.includes("open")) {
      const row = { entries: size, shownMs: shown, ...per(a, b, 1) }
      result.open.push(row)
      console.log(JSON.stringify({ open: row }))
    }
    if (ONLY.includes("scroll")) {
      await wait(1500)
      const steps = 40, c = await P.metrics()
      const frames = await P.p.evaluate(async (steps) => {
        const el = document.querySelector("[data-chat=qa-chat] [data-entries]").closest(".overflow-y-auto")
        const out = []
        for (let i = 0; i < steps; i++) {
          const t0 = performance.now()
          el.scrollTop = el.scrollHeight - el.clientHeight - (i + 1) * 600
          await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)))
          out.push(performance.now() - t0)
        }
        return out
      }, steps)
      const d = await P.metrics()
      frames.sort((x, y) => x - y)
      const row = { entries: size, perStepMs: per(c, d, steps), frameP50: +frames[steps >> 1].toFixed(1), frameMax: +frames.at(-1).toFixed(1) }
      result.scroll.push(row)
      console.log(JSON.stringify({ scroll: row }))
    }
    await P.p.context().close()
  }
}
await browser.close()
if (OUT) fs.writeFileSync(OUT, JSON.stringify(result, null, 2))
