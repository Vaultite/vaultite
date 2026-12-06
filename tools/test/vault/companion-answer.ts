import fs from "node:fs"
import path from "node:path"
import type { Any, VaultTest } from "./harness.ts"
import { request } from "../fakes.ts"
import { shellQuote } from "../../../core/agents.ts"
import { psQuote } from "../../../plugins/core/terminal/launch.ts"
import { defaultShell, kindOf } from "../../../plugins/core/terminal/shells.ts"

const AGENT = `import fs from "node:fs"
const [log, flip] = process.argv.slice(2), note = (s) => fs.appendFileSync(log, JSON.stringify(s) + "\\n")
const osc = (s) => process.stdout.write("\\x1b]7501;" + s + "\\x1b\\\\")
const menu = (q, cmd) => process.stdout.write("\\x1b[2J\\x1b[H Bash command\\r\\n   " + cmd + "\\r\\n\\r\\n " + q + "\\r\\n \\u276f 1. Yes\\r\\n   2. Yes, and don't ask again\\r\\n   3. No\\r\\n\\r\\n Esc to cancel\\r\\n")
let phase = "ask", asking = "push", line = ""
process.stdin.setRawMode(true)
menu("Do you want to proceed?", "git push origin rename-beta-flag")
osc("state=blocked:kind=permission")
const flipped = setInterval(() => { if (phase === "ask" && asking === "push" && fs.existsSync(flip)) { asking = "edit"; menu("Do you want to make this edit to README.md?", "Edit README.md") } }, 100)
process.stdin.on("data", (d) => {
  const s = d.toString()
  note({ got: s, phase })
  if (phase === "ask" && s.startsWith("\\x1b")) { phase = "prompt"; note({ did: "declined " + asking }); process.stdout.write("\\x1b[2J\\x1b[HDeclined.\\r\\n> "); osc("state=idle") }
  else if (phase === "ask") { phase = "prompt"; note({ did: "chose " + s + " for " + asking }); process.stdout.write("\\x1b[2J\\x1b[HDone.\\r\\n> "); osc("state=idle") }
  else if (s.includes("\\r")) { line += s.split("\\r")[0]; note({ did: "told " + line }); line = ""; osc("state=working"); setTimeout(() => osc("state=idle"), 800) }
  else line += s
})
setTimeout(() => clearInterval(flipped), 600000)
`

type Asking = typeof import("../../../plugins/core/companion/log/asking.ts")
type Op = import("../../../plugins/core/companion/log/asking.ts").Op
type Rig = { asking: Asking; op: Op; s: Parameters<Asking["askOf"]>[0]; lines: () => Any[]; flip: string; sleep: (ms: number) => Promise<void> }

async function stale({ asking, op, s, lines, flip, sleep }: Rig, check: VaultTest["check"]) {
  const askNow = async (what: string) => { for (let i = 0; i < 100; i++, await sleep(100)) { const a = await asking.askOf(s, op); if (a?.question === what) return a } return null }
  const first = await askNow("Do you want to proceed?")
  check("needs you: the card's question and choices are what its terminal asks now, as they'll be answered", first?.question === "Do you want to proceed?" &&
    first.choices.join() === "Approve,Decline" && first.canReply, first)
  fs.writeFileSync(flip, "")
  const next = await askNow("Do you want to make this edit to README.md?")
  const was = first && next ? await asking.answer(s, first, "Approve", op) : null
  check("needs you: approving what it asked before, once it asks something else, presses nothing and brings back what it asks now",
    !!was && "moved" in was && was.moved?.question === "Do you want to make this edit to README.md?" && !lines().length, [was, lines()])
  return next
}

async function replied({ asking, op, s, lines }: Rig, next: Awaited<ReturnType<Asking["askOf"]>>, check: VaultTest["check"]) {
  const r = next ? await asking.reply(s, next, "no, use 2 commits", op) : null
  const got = lines(), intoMenu = got.some((l) => (l.phase === "ask" && l.got !== "\x1b") || String(l.did).startsWith("chose"))
  check("needs you: Reply declines what it asks (Escape), then types the words at its prompt, never into its menu",
    !!r && "done" in r && got[0]?.got === "\x1b" && got[1]?.did === "declined edit" && got.some((l) => l.did === "told no, use 2 commits") && !intoMenu, got)
}

const rawKeysInItsTerminal = () => process.platform !== "win32"

export default async ($: VaultTest) => {
  if (!rawKeysInItsTerminal()) return
  const { api, app, check, sleep, tmp } = $
  const asking = await import("../../../plugins/core/companion/log/asking.ts")
  const cc = app.plugins.find((p) => p.id === "claude-code")!.services, was = cc["agent:claude"]
  const dir = path.join(tmp, "answer-agent"), script = path.join(dir, "agent.mjs"), log = path.join(dir, "log.jsonl"), flip = path.join(dir, "flip")
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(script, AGENT)
  const kind = kindOf(defaultShell()), argv = [process.execPath, script, log, flip]
  const command = kind === "pwsh" ? `& ${argv.map(psQuote).join(" ")}` : kind === "cmd" ? argv.map((a) => `"${a}"`).join(" ") : argv.map(shellQuote).join(" ")
  cc["agent:claude"] = async () => ({ command, cwd: null })
  const asApp = request({ host: "127.0.0.1:8793", "x-vaultite-client": "app/desktop" }, { remote: "127.0.0.1" })
  const op: Op = async (id, params) => {
    const [st, b] = await api("POST", `ops/${id}`, params, asApp)
    if (st >= 400) throw Object.assign(new Error(b?.error ?? `${id}: ${st}`), { status: st })
    return b
  }
  const lines = (): Any[] => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [])
  const mode = $.vault.readConfig("plugins/companion/data")?.mode ?? null
  await api("PATCH", "config/plugin/companion", { mode: "quiet" })
  const [, started] = await api("POST", "ops/terminal.start", { agent: "claude", name: "Rename the beta flag" })
  const s = { id: `terminal:${started.id}`, title: "Rename the beta flag", state: "needs you" as const, by: "user" as const, where: "This Mac", started: Date.now(), at: Date.now(),
    link: null, needed: true, question: "Run `git push origin rename-beta-flag`?" }
  const rig: Rig = { asking, op, s, lines, flip, sleep: async (ms) => { await sleep(ms) } }
  try { await replied(rig, await stale(rig, check), check) } finally {
    cc["agent:claude"] = was
    await api("POST", "ops/terminal.end", { id: started.id })
    await api("PATCH", "config/plugin/companion", { mode })
  }
}
