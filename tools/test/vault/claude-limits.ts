import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { VaultTest } from "./harness.ts"
import type { Item } from "../../../core/vault.ts"

export default async ({ check }: VaultTest) => {
  const { Plugin } = await import("../../../core/plugins.ts")
  const { limitsOf } = await import("../../../plugins/core/claude-code/limits.ts")
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "claude-limits-")), dir = path.join(home, ".claude")
  fs.writeFileSync(path.join(home, "manifest.json"), JSON.stringify({ id: "claude-code", name: "Claude Code", description: "Made up." }))
  const account = { id: "default", dir, label: "Default", private: false }
  const usage = { rate_limits_available: true, rate_limits: { seven_day: { utilization: 41, resets_at: new Date(Date.now() + 86400000).toISOString() } } }
  const serverJustStarted = () => {
    let asks = 0, answer = (_: Item | null) => {}
    const claude = new Promise<Item | null>((resolve) => { answer = resolve })
    const plugin = new Plugin(path.join(home, "manifest.json"))
    const { limits } = limitsOf(plugin, { defaultDir: dir, accountJson: () => path.join(home, ".claude.json"), scanOf: () => ({ resp: new Map() }), appHistory: path.join(home, "plan-usage-history.json"),
      ask: () => { asks++; return claude } })
    return { plugin, limits, answer, asks: () => asks }
  }
  try {
    const first = serverJustStarted()
    const before = await first.limits(account)
    check("claude limits: a first read answers before claude does, with none yet", before === null, before)
    const waited = first.limits(account, { waitForClaude: true })
    first.answer(usage)
    const told = await waited, after = await first.limits(account)
    check("claude limits: once claude answered, its limits, asked once", told?.source === "Claude account" && after?.windows[0].used === 41 && first.asks() === 1, [told, after, first.asks()])
    const again = serverJustStarted()
    const kept = await again.limits(account)
    check("claude limits: a server started again shows the last answer while it asks again", kept?.source === "Claude account" && kept.windows[0].used === 41 &&
      kept.observed === told?.observed, kept)
    again.answer(null)
    await again.limits(account, { waitForClaude: true })
    check("claude limits: an answer of none (signed out) shows none, the earlier one no longer", await again.limits(account) === null)
    first.plugin.keep(first.plugin.keptNames("usage/")[0], null)
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
}
