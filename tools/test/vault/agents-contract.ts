import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { isDeepStrictEqual as same } from "node:util"
import type { Any, VaultTest } from "./harness.ts"

async function skiffHome() {
  const { DatabaseSync } = await import("node:sqlite")
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "skiff-")), at = Math.floor(Date.now() / 1000) - 60
  const db = new DatabaseSync(path.join(home, "state.db"))
  db.exec("CREATE TABLE sessions (id TEXT, title TEXT, cwd TEXT, model TEXT, last REAL); CREATE TABLE messages (id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, text TEXT, at REAL)")
  db.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?, ?)").run("s1", "", "/work/harbor", "one", at)
  const say = db.prepare("INSERT INTO messages (session_id, role, text, at) VALUES ('s1', ?, ?, ?)")
  say.run("user", "Chart   the\nharbor", at)
  say.run("tool", JSON.stringify({ id: "t1", name: "grep", input: JSON.stringify({ pattern: "reef", path: "charts" }), result: "2 matches" }), at)
  say.run("tool", "{torn", at)
  say.run("assistant", "Charted.", at)
  db.close()
  return home
}

async function helpers({ api, check }: VaultTest) {
  const [code, c] = await api("GET", "skiff/contract")
  check("agents API: parseJson with no schema answers the value, a buffer's too, and null for what isn't JSON", code === 200 && same(c.json, [{ a: [1] }, { a: 1 }, null, 0, 3]), c)
  check("agents API: numberOf, isoOf, expandHome, shellQuote, truncate", same([c.numbers, c.iso, c.home, c.quoted, c.truncated],
    [[4, 0, 0], ["2026-03-04T05:06:07.000Z", null, null], [true, true], "'it'\\''s'", ["abc", "abc\n… (3 more characters)"]]), c)
  check("agents API: toolSummary picks a key, a search's place, a string, and nothing from no input", same(c.summaries, ["ls -la", "x in src", "echo hi", ""]), c.summaries)
  check("agents API: limitWindow rounds, and resets a renewed window", same(c.windows, [{ id: "month", label: "Included usage", minutes: 43200, used: 12.3, resets_at: "2026-03-04T06:06:07.000Z" },
    { id: "on-demand", label: "On-demand", minutes: 43200, used: 0, resets_at: null }]), c.windows)
  check("agents API: limitRows, a line each", same(c.rows.split("\n").map((l: string) => l.split(" (in ")[0].slice(0, 36)), ["- Included usage: 12.3% used, renews", "- On-demand: 0% used"]), c.rows)
  check("agents API: ago, projectRoots, projectName", same([c.ago, c.roots.length, c.names], [["just now", "just now"], 2, ["app", "Home"]]), c)
  check("agents API: section, bullets, fmtMin, localTime, the MCP server", same([c.section, c.mcp], ["## Skiff\n\n- one\n\n2 h 10 min\n\nnow", [true, "mcp", true]]), c)
  check("agents API: an OpError is the caller's mistake", (await api("GET", "skiff/contract?fail=1"))[0] === 400)
}

async function agent({ api, check }: VaultTest) {
  const [, u] = await api("GET", "skiff?days=7")
  check("agents API: codingAgent's usage is a Tally's result", same([u.total, u.plan, u.live, u.projects?.[0]?.active_min], [{ cost: 0.5, tokens: 1200, unpriced: 0, cache_hit: 0.2 }, null, [], 3]), u)
  check("agents API: a session titled by its first prompt, in its folder's project", same([u.sessions?.[0]?.title, u.sessions?.[0]?.project], ["Chart the harbor", "harbor"]), u.sessions)
  const [, s] = await api("GET", "skiff/session/s1")
  check("agents API: a session's conversation, its tools summarized, a torn one kept", same([s.total, s.project, s.entries?.map((e: Any) => e.summary ?? e.text)],
    [4, "harbor", ["Chart   the\nharbor", "reef in charts", "", "Charted."]]), s)
  check("agents API: a session that isn't there is a 404", (await api("GET", "skiff/session/none"))[0] === 404)
}

export default async ($: VaultTest) => {
  const { ON, VAULT, TOOLS, api, app, check, vault } = $
  const home = await skiffHome(), dir = path.join(VAULT, ".vaultite/plugins/skiff")
  process.env.SKIFF_HOME = home
  fs.cpSync(path.join(TOOLS, "fixtures", "skiff"), dir, { recursive: true })
  await api("PUT", "config/plugins", { ...vault.config("plugins"), enabled: [...ON, "skiff"] })
  app.vaultPlugins.allow("skiff")
  try {
    const [, plugins] = await api("GET", "plugins")
    const listed = plugins.find((p: Any) => p.id === "skiff")
    check("agents API: a plugin with the released agents' imports loads", same([listed?.loaded, listed?.problems], [true, []]), listed)
    await helpers($)
    await agent($)
  } finally {
    await api("PUT", "config/plugins", { ...vault.config("plugins"), enabled: ON })
    await app.vaultPlugins.sync()
    app.vaultPlugins.trust.forget("skiff")
    fs.rmSync(dir, { recursive: true, force: true })
    fs.rmSync(home, { recursive: true, force: true })
    delete process.env.SKIFF_HOME
  }
}
