// What the browser tools answer on the made-up sites, with no agent: each page's snapshot, read and open sizes, and a
// few acts (fill replacing, a control by name, text by where it's drawn, paste). Cheap, so run it on every change.
//   node tools/browser-evals/probe.mjs [--app <checkout>] [--show] [--slow]   (--show prints each answer; --slow adds a 30 s hung script)
import { spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { createRequire } from "node:module"
import { startSites } from "./sites.mjs"

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d }
const SHOW = process.argv.includes("--show")
const APP = path.resolve(arg("app", path.join(path.dirname(new URL(import.meta.url).pathname), "../..")))
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "vau-probe-"))
const VAULT = path.join(TMP, "vault")
await new Promise((ok) => spawn(process.execPath, [path.join(APP, "bin/vau"), "sandbox", VAULT], { stdio: "ignore" }).on("exit", ok))
const plugins = path.join(VAULT, ".vaultite/plugins.json")
const on = fs.existsSync(plugins) ? JSON.parse(fs.readFileSync(plugins, "utf8")) : { enabled: [] }
fs.writeFileSync(plugins, JSON.stringify({ ...on, enabled: [...new Set([...(on.enabled ?? []), "web-viewer"])] }))
const { _electron } = createRequire(path.join(APP, "package.json"))("playwright-core")
const app = await _electron.launch({ executablePath: path.join(APP, "node_modules/.bin/electron"), args: [APP, "--vault", VAULT],
  env: { ...process.env, VAULTITE_QUIET: "1", VAULTITE_USER_DATA: path.join(TMP, "userData"), VAULTITE_LOCAL: path.join(TMP, "local") } })
const win = await app.firstWindow()
await win.waitForSelector("[role=tree]", { timeout: 90000 })
const ORIGIN = new URL(win.url()).origin
await new Promise((r) => setTimeout(r, 3000))
const sites = await startSites()
/** An op as vau prints it: its text answer. */
const op = async (id, params) => {
  const t0 = performance.now()
  const r = await fetch(`${ORIGIN}/api/ops/web-viewer.${id}?as=text`, { method: "POST", headers: { "Content-Type": "application/json", "X-Vaultite-Client": "mcp", "X-Vaultite-Agent": "claude-code" }, body: JSON.stringify(params) })
  const t = await r.text()
  lastMs = Math.round(performance.now() - t0)
  try { const j = JSON.parse(t); return typeof j.text === "string" ? j.text : typeof j.error === "string" ? `error: ${j.error}` : t } catch { return t }
}
let lastMs = 0
const rows = []
const note = (what, text) => { rows.push([what, text.length, lastMs]); if (SHOW) console.log(`\n===== ${what} (${text.length})\n${text}`) }
try {
  for (const page of ["/mail", "/drive", "/doc/d6", "/doc/d8", "/billing", "/billing/invoices/INV-2026-10", "/settings", "/orders"]) {
    const opened = await op("open", { url: sites.url + page, task: "probe" })
    note(`open ${page}`, opened)
    const tab = Number(/Tab (\d+)/.exec(opened)?.[1])
    note(`snapshot ${page}`, await op("snapshot", { tab }))
    note(`read ${page}`, await op("read", { tab }))
    note(`read --main ${page}`, await op("read", { tab, main: true }))
    if (page === "/settings") {
      note("fill email by name", await op("act", { tab, action: "fill", name: "Notification email", value: "alice@lighthouse.test" }))
      note("fill form by names", await op("act", { tab, action: "fill", fields: [{ name: "Time zone", value: "America/Chicago" }, { name: "Weekly digest email", value: "false" }] }))
      note("click save by name", await op("act", { tab, action: "click", name: "Save settings" }))
      await new Promise((r) => setTimeout(r, 1200))
      const s = sites.state.settings
      console.log(`settings: ${s.email} ${s.timezone} digest ${s.digest} saves ${s.saves} ${s.email === "alice@lighthouse.test" && s.timezone === "America/Chicago" && !s.digest && s.saves ? "OK" : "WRONG"}`)
    }
    if (page === "/doc/d8") {
      note("click text Goals", await op("act", { tab, action: "click", name: "Goals" }))
      note("style heading 2", await op("act", { tab, action: "select", name: "Paragraph style", value: "Heading 2" }))
      note("dblclick recieve", await op("act", { tab, action: "dblclick", name: "recieve" }))
      note("type receive", await op("act", { tab, action: "type", value: "receive" }))
      note("save", await op("act", { tab, action: "click", name: "Save" }))
      await new Promise((r) => setTimeout(r, 800))
      console.log("doc:", JSON.stringify(sites.state.outreach.blocks.slice(0, 3)))
    }
    if (page === "/mail") {
      note("snapshot --find harbor", await op("snapshot", { tab, find: "harbor" }))
      note("run with args", await op("run", { tab, args: { q: "harbor" }, script: `await act({ action: "fill", name: "Search mail", value: args.q }); await act({ action: "press", key: "Enter" }); await wait({ text: "conversations" }); return (await read()).split("\\n").filter((l) => /Harbor/.test(l)).length` }))
    }
    if (page === "/billing/invoices/INV-2026-10") {
      note("download the invoice", await op("download", { tab, url: "/billing/invoices/INV-2026-10.pdf" }))
      const got = await op("act", { tab, action: "click", name: "View receipt" })
      note("click a link to a new tab", got)
      const t2 = Number(/Opened tab (\d+)/.exec(got)?.[1])
      if (t2) await op("close", { tab: t2 })
    }
    await op("close", { tab })
  }
  const wrong = []
  const tried = async (what, id, params, ok) => {
    const t = await op(id, params)
    wrong.push(`${ok(t) ? "worked" : "failed"}  ${what}: ${t.split("\n")[0].slice(0, 150)}`)
    note(`mistake: ${what}`, t)
    return t
  }
  const refOf = (text, line) => new RegExp(`${line}[^\\n]*?\\[ref=(e\\d+)\\]`).exec(text)?.[1] ?? ""
  {
    const opened = await op("open", { url: sites.url + "/settings", task: "probe" }), tab = Number(/Tab (\d+)/.exec(opened)?.[1])
    const email = refOf(await op("snapshot", { tab }), 'textbox "Notification email"')
    await tried("press Enter as its ref (vau browser act 3 press Enter)", "act", { tab, action: "press", ref: "Enter", diff: "none" }, (t) => !t.startsWith("error"))
    await tried("a ref and its text in one (act 3 fill e5 alice@...)", "act", { tab, action: "fill", ref: `${email} bob@lighthouse.test`, diff: "none" }, (t) => !t.startsWith("error"))
    await tried("a name as the ref (act 3 click Save settings)", "act", { tab, action: "click", ref: "Save settings", diff: "none" }, (t) => !t.startsWith("error"))
    await tried("a role that doesn't match (--role link for a button)", "act", { tab, action: "click", name: "Save settings", role: "link", diff: "none" }, (t) => !t.startsWith("error"))
    await tried("evaluate that throws", "evaluate", { tab, expression: "(() => { throw new Error('boom') })()" }, (t) => /boom/.test(t))
    await tried("evaluate that rejects (JSON.parse of a page)", "evaluate", { tab, expression: "(async () => JSON.parse('<body class=x>'))()" }, (t) => /threw|SyntaxError/.test(t))
    await tried("evaluate answering an element", "evaluate", { tab, expression: "document.querySelector('h2')" }, (t) => /Notification settings/.test(t))
    await tried("evaluate answering a Map and undefined", "evaluate", { tab, expression: "({ m: new Map([['a', 1]]), u: undefined, n: 2n })" }, (t) => !t.startsWith("error"))
    await tried("evaluate with statements", "evaluate", { tab, expression: "const h = document.querySelector('h2'); h.textContent" }, (t) => /Notification settings/.test(t))
    await tried("wait --selector (a parameter agents guess)", "wait", { tab, selector: "h2", timeout: 5 }, (t) => !t.startsWith("error"))
    await tried("wait --timeout in milliseconds", "wait", { tab, text: "Notification", timeout: 5000 }, (t) => !t.startsWith("error"))
    await op("evaluate", { tab, expression: "setTimeout(() => { location.href = '/slow' }, 50), 1" })
    await new Promise((r) => setTimeout(r, 400))
    await tried("evaluate while the page loads", "evaluate", { tab, expression: "document.title" }, (t) => /Slow/.test(t))
    await tried("navigate --reload (a parameter agents guess)", "navigate", { tab, reload: true, diff: "none" }, (t) => !t.startsWith("error"))
    if (process.argv.includes("--slow")) {
      await op("wait", { tab, text: "Loaded at last", timeout: 10 })
      await tried("evaluate that never ends (30 s)", "evaluate", { tab, expression: "for (;;) {}" }, (t) => /stopped/.test(t))
      await tried("…the page answers after it", "read", { tab }, (t) => /Loaded at last/.test(t))
    }
    await op("close", { tab })
  }
  {
    const opened = await op("open", { url: sites.url + "/redraw", task: "probe" }), tab = Number(/Tab (\d+)/.exec(opened)?.[1])
    const archive = refOf(await op("snapshot", { tab }), 'button "Archive Harbor permit"')
    await op("act", { tab, action: "click", name: "Refresh", diff: "none" })
    await tried("a ref the page drew again (same button, new node)", "act", { tab, action: "click", ref: archive }, (t) => !t.startsWith("error"))
    await op("navigate", { tab, to: sites.url + "/chats", diff: "none" })
    await tried("wait for text on a page whose picture never finishes loading", "wait", { tab, text: "Chats", timeout: 5 }, (t) => !t.startsWith("error"))
    await tried("wait for text that isn't there", "wait", { tab, text: "Groups", timeout: 2 }, (t) => /it shows/.test(t))
    await tried("read a page whose picture never finishes loading", "read", { tab }, (t) => /see you at noon/.test(t))
    await tried("evaluate there", "evaluate", { tab, expression: "document.querySelector('h1').textContent" }, (t) => /Chats/.test(t))
    await op("close", { tab })
    await tried("a tab that's gone", "read", { tab }, (t) => /open .*\/chats/.test(t))
  }
  console.log(`\ncalls agents got wrong: ${wrong.filter((w) => w.startsWith("worked")).length} of ${wrong.length} work\n${wrong.join("\n")}`)
} finally {
  console.log(rows.map(([w, n, ms]) => `${String(n).padStart(7)} ${String(ms).padStart(6)}ms  ${w}`).join("\n"))
  console.log(`total ${rows.reduce((s, [, n]) => s + n, 0)} chars, ${rows.reduce((s, [, , ms]) => s + ms, 0)} ms`)
  sites.server.close()
  sites.server.closeAllConnections()
  await app.close().catch(() => {})
  fs.rmSync(TMP, { recursive: true, force: true })
}
