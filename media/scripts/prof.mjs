// CPU profile of an action with N tabs open (unminified build): top functions by self and by total time. node prof.mjs <base> <vault> <tabs> <action>
import fs from "node:fs"; import path from "node:path"; import { chromium } from "playwright-core"
const [B, VAULT, TABS = "120", ACTION = "newtab"] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms))
const CLI = { "Content-Type": "application/json", "X-Vaultite-Client": "cli" }
const op = async (id, params = {}) => (await fetch(`${B}api/ops/${id}`, { method: "POST", headers: CLI, body: JSON.stringify(params) })).json()
const browser = await chromium.launch({ executablePath: process.env.VAULTITE_CHROME, args: ["--mute-audio"] })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" })).newPage()
await page.goto(B); await page.waitForSelector("[role=tree]", { timeout: 60000 }); await wait(3000)
const notes = fs.readdirSync(path.join(VAULT, "Notes")).filter((f) => f.endsWith(".md")).sort().map((f) => `Notes/${f}`)
const command = (id, w = 300) => op("ui.command", { id }).then(() => wait(w))
for (let i = 1; i < Number(TABS); i++) { await command("tab:new", 120); await page.evaluate((h) => { location.hash = h }, `#file/${encodeURIComponent(notes[(i * 7) % notes.length])}`); await wait(300) }
await wait(2000)
const ACTIONS = { newtab: async () => { await command("tab:new", 500); await command("tab:close", 500) }, switch: () => command("tab:previous", 500),
  change: async () => { fs.appendFileSync(path.join(VAULT, notes[3]), `\nline ${Date.now()}\n`); await wait(2500) } }
const run = ACTIONS[ACTION]; await run(); await run()
const cdp = await page.context().newCDPSession(page); await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 200 }); await cdp.send("Profiler.start")
const N = 6; for (let i = 0; i < N; i++) await run()
const { profile } = await cdp.send("Profiler.stop")
const byId = new Map(profile.nodes.map((n) => [n.id, n])), self = new Map(), dt = profile.timeDeltas, total = new Map()
const parent = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
const key = (n) => `${n.callFrame.functionName || "(anonymous)"} ${n.callFrame.url.split("/").pop().replace(/-[\w-]{8}\.js$/, "")}:${n.callFrame.lineNumber}`
profile.samples.forEach((id, i) => { const d = dt[i] / 1000; const n = byId.get(id); self.set(key(n), (self.get(key(n)) ?? 0) + d)
  const seen = new Set(); for (let c = id; c !== undefined; c = parent.get(c)) { const k = key(byId.get(c)); if (!seen.has(k)) { seen.add(k); total.set(k, (total.get(k) ?? 0) + d) } } })
const top = (m, n) => [...m].filter(([k]) => !/^\((idle|program|root)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${(v / N).toFixed(1).padStart(7)} ms  ${k}`).join("\n")
console.log(`self time per ${ACTION} with ${TABS} tabs:\n${top(self, 22)}\n\ntotal time (app functions):\n${top(new Map([...total].filter(([k]) => !/vendor|\(anonymous\) :|^\(/.test(k))), 40)}`)
await browser.close()
