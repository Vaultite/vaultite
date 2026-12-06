import path from "node:path"
import { type AgentAsk, type AgentModels, type AgentStart, ago, argvOf, buildCache, codingAgent, cwds, type Entry, expandHome, findBin, firstPrompts, HOME, isoOf,
  limitRows, limitWindow, type Live, notOnThisMachine, numberOf, parseJson, type PermissionMode, processes, projectName, projectOf, projectRoots, type Said, scanDays,
  sessionsOf, shellQuote, SqliteFile, Tally, terminalOf, type Tool, toolSummary, truncate, vauMcpServer } from "@vaultite/core/agents.ts"
import { bullets, fmtMin, localDate, localTime, OpError, Plugin, section } from "@vaultite/core/plugins.ts"
import { type Item, sortBy } from "@vaultite/core/vault.ts"

export const plugin = new Plugin(import.meta.url)

const SESSION_ID = /^[\w-]{1,64}$/
const PICK = ["command", "file_path", "path", "pattern", "query", "url"]
const dir = () => (process.env.SKIFF_HOME ? expandHome(process.env.SKIFF_HOME) : path.join(HOME, ".skiff"))

class Store extends SqliteFile {
  firstPrompt = firstPrompts((id) => String(this.all(`SELECT text FROM messages WHERE session_id = ? AND role = 'user' ORDER BY id LIMIT 1`, id)[0]?.text ?? ""))
  constructor() {
    super(() => path.join(dir(), "state.db"))
  }
  sessions() {
    return this.all(`SELECT id, title, cwd, model, ${this.col("sessions", "branch")}, ${this.col("sessions", "gone")}, last FROM sessions WHERE last >= ?`,
      Date.now() / 1000 - scanDays() * 86400)
  }
}
const store = new Store()
plugin.onUnload(() => store.close())
const titleOf = (s: Item) => String(s.title || store.firstPrompt(String(s.id)))

function summary(days: number) {
  const t = new Tally(days)
  const rows = store.sessions()
  const root = projectRoots(new Set(rows.map((r) => String(r.cwd))))
  for (const r of rows) {
    const sid = String(r.id), proj = root.get(String(r.cwd))!, ts = numberOf(r.last)
    const s = t.session(sid, () => ({ title: titleOf(r), project: projectName(proj), root: proj, cwd: String(r.cwd), model: String(r.model) }))
    t.count({ ts: ts * 1000, day: localDate(new Date(ts * 1000)), cost: 0.5, tokens: 1200, read: 200, prompt: 1000, model: String(r.model) }, sid, t.project(proj), s)
    t.work(localDate(new Date(ts * 1000)), proj, sid, 3)
  }
  return t.result()
}

async function live(): Promise<Live[]> {
  const procs = sortBy(await processes(), (p) => p.pid).flatMap(({ pid, started, command }) => {
    const args = command.split(/\s+/)
    if (path.basename(args[0] ?? "") !== "skiff") return []
    const { words, opt } = argvOf(args.slice(1), new Set(["-s", "--session"]), new Set(["-c"]))
    return [{ pid, started, session: opt("-s", "--session") ?? "", dir: words[0] ?? "" }]
  })
  const dirs = await cwds(procs.map((p) => p.pid))
  const out: Live[] = []
  for (const [p, s] of sessionsOf(procs, (x: Item) => String(x.id), (p, free) => store.sessions().find((x) => (p.session ? x.id === p.session : free(x))))) {
    if (!s) continue
    out.push({ pid: p.pid, id: String(s.id), status: "idle", kind: "CLI", cwd: dirs.get(p.pid) ?? "", started: p.started * 1000, since: null, title: titleOf(s),
      terminal: await terminalOf(plugin, p.pid) })
  }
  return out
}

function conversation(raw: Item[]) {
  const entries: Entry[] = []
  for (const r of raw) {
    const at = isoOf(numberOf(r.at) * 1000) ?? ""
    if (r.role === "tool") {
      const call = parseJson(r.text) ?? {}
      const input = parseJson(call.input) ?? call.input
      const t: Tool = { kind: "tool", id: String(call.id), name: String(call.name || "tool"), summary: toolSummary(input, PICK, call.name === "grep" ? ["path"] : undefined),
        input: truncate(JSON.stringify(input ?? {}, null, 2)), result: call.result == null ? null : truncate(String(call.result)), error: !!call.error, at }
      entries.push(t)
    } else {
      const said: Said = { kind: r.role === "user" ? "user" : "assistant", text: truncate(String(r.text), 20000), at }
      entries.push(said)
    }
  }
  return entries
}
const talks = buildCache<ReturnType<typeof conversation>>()

function session(id: string) {
  const row = store.all(`SELECT id, title, cwd, model, last FROM sessions WHERE id = ?`, id)[0]
  if (!row) return null
  const rows = () => store.all(`SELECT role, text, at FROM messages WHERE session_id = ? ORDER BY id`, id)
  const n = store.all(`SELECT count(*) AS n FROM messages WHERE session_id = ?`, id)[0] ?? {}
  return { title: titleOf(row), cwd: String(row.cwd), model: String(row.model), first: isoOf(numberOf(row.last) * 1000), last: isoOf(numberOf(row.last) * 1000),
    branch: "", project: projectOf(String(row.cwd)), entries: talks(id, String(n.n), () => conversation(rows())) }
}

const PERMISSIONS: Record<PermissionMode, Item> = { plan: { edit: "deny" }, dontAsk: {}, default: {}, acceptEdits: { edit: "allow" }, auto: {}, bypassPermissions: { "*": "allow" } }
plugin.provide("agent:skiff", async ({ resume, profile, prompt, model, mode, context, state }: AgentStart) => {
  if (resume && !store.all(`SELECT id FROM sessions WHERE id = ?`, resume)[0]) return notOnThisMachine("Skiff", resume)
  const config: Item = mode && PERMISSIONS[mode] ? { permission: PERMISSIONS[mode] } : {}
  if (context) config.instructions = context
  if (state) config.state = Object.keys(state)
  const env = process.env.SKIFF_HOME ? `SKIFF_HOME=${shellQuote(dir())}` : ""
  return { command: [env, findBin("skiff") ?? "skiff", profile && `-p ${shellQuote(profile)}`, resume && `-s ${shellQuote(resume)}`, model && `-m ${shellQuote(model)}`,
    Object.keys(config).length && `--config ${shellQuote(JSON.stringify(config))}`, prompt && shellQuote(prompt)].filter(Boolean).join(" "), cwd: null }
})
plugin.provide("agent-asks:skiff", (): AgentAsk[] => [{ id: "permission", match: /Allow this\?/, says: "Skiff asks to run a tool", approve: ["y"], deny: ["n"] }])
plugin.provide("agent-models:skiff", (): AgentModels => ({ models: [{ id: "skiff/one", label: "One" }], efforts: [], modes: ["plan", "default"] }))

plugin.route("GET", "skiff/contract", (req) => {
  if (req.query.fail) throw new OpError("no such tide")
  const at = Date.parse("2026-03-04T05:06:07Z") / 1000, hex = Buffer.from('{"a":1}').toString("hex")
  const windows = [limitWindow("month", "Included usage", 43200, 12.345, at + 3600, at), limitWindow("on-demand", "On-demand", 43200, 50, at - 1, at)]
  const mcp = vauMcpServer()
  return {
    json: [parseJson('{"a":[1]}'), parseJson(Buffer.from(hex, "hex")), parseJson("not json"), Object.keys(parseJson(undefined) ?? {}).length, parseJson("3")],
    numbers: [numberOf(4), numberOf("4"), numberOf(Number.NaN)],
    iso: [isoOf(at * 1000), isoOf(0), isoOf(null)],
    home: [expandHome("~/x") === path.join(HOME, "x"), expandHome("~") === HOME],
    quoted: shellQuote("it's"),
    truncated: [truncate("abc"), truncate("abcdef", 3)],
    summaries: [toolSummary({ command: " ls  -la " }, PICK), toolSummary({ pattern: "x", path: "src" }, PICK, ["path"]), toolSummary("echo hi", []), toolSummary(parseJson("oops") ?? {}, PICK)],
    windows, rows: limitRows(windows), ago: [ago(new Date().toISOString()), ago(null)],
    roots: [...projectRoots(["/work/app/src", "/work/app"], (c) => c)], names: [projectName("/work/app"), projectName("")],
    section: section("Skiff", bullets(["one"], "None."), fmtMin(130), localTime(new Date()).length > 0 ? "now" : ""),
    mcp: [mcp.command.length > 0, mcp.args.at(-1), mcp.env.VAULTITE_URL.startsWith("http")], days: scanDays(),
  }
})

codingAgent(plugin, { id: "skiff", name: "Skiff", value: "as Skiff recorded it", state: (s) => (s.status === "busy" ? "Working" : "Idle"), sessionId: SESSION_ID,
  summary, live, session })
