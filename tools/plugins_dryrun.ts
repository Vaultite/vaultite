import fs from "node:fs"
import path from "node:path"
import { text } from "node:stream/consumers"
import { z } from "zod"
import { Manifest } from "../core/contracts/manifest.ts"
import { PluginsConfig } from "../core/contracts/plugins.ts"
import { isOn, optsIn, switchedOn, type Switchable } from "../core/pluginson.ts"

const Row = z.looseObject({ id: z.string(), tier: z.string(), switchedOn: z.boolean(), requires: z.array(z.string()).catch([]), alwaysOn: z.boolean().optional(),
  aiOff: z.boolean().optional(), waiting: z.boolean().optional() })
export type DryRow = z.infer<typeof Row>
type Needs = { id: string; needs: string[] }
type DryRun = { notInEnabled: string[]; requiringThem: Needs[]; requiredOff: Needs[]; notAllowed: string[] }

export function dryRun(rows: DryRow[]): DryRun {
  const asked = (r: DryRow): Switchable & { row: DryRow } => ({ id: r.id, optIn: false, alwaysOn: r.alwaysOn === true, requires: r.requires, row: r })
  const all = new Map(rows.map((r) => [r.id, asked(r)])), lists = { disabled: [], enabled: [], ai: true }
  const own = (p: { row: DryRow }) => p.row.alwaysOn === true || (p.row.switchedOn && !p.row.aiOff)
  const on = (id: string) => isOn(all.get(id), lists, all, { own })
  const vault = rows.filter((r) => r.tier === "vault")
  const notInEnabled = vault.flatMap((r) => (r.switchedOn ? [] : [r.id]))
  const needing = (among: DryRow[], off: (id: string) => boolean) => among.flatMap((r) => { const needs = r.requires.filter(off); return own({ row: r }) && needs.length ? [{ id: r.id, needs }] : [] })
  return {
    notInEnabled,
    requiringThem: needing(rows.filter((r) => r.tier !== "vault"), (id) => notInEnabled.includes(id)),
    requiredOff: needing(vault, (id) => !on(id)),
    notAllowed: vault.flatMap((r) => (r.waiting && own({ row: r }) ? [r.id] : [])),
  }
}

export function dryRunText(d: DryRun, approvalKnown: boolean): string {
  const list = (ids: string[]) => (ids.length ? ids.join(", ") : "none")
  const needs = (rows: Needs[]) => (rows.length ? rows.map((r) => `${r.id} (needs ${r.needs.join(", ")})`).join(", ") : "none")
  return [
    "3. A vault plugin not in enabled is off for the server at the switch (today: only once it's unloaded).",
    `   Vault plugins switched off, which the server would call off: ${list(d.notInEnabled)}`,
    `   The app's plugins that require one of them, off for the server too (the app shows them off already): ${needs(d.requiringThem)}`,
    "4. A vault plugin's code stops running while a plugin it requires is off (the app shows it off already).",
    `   Switched on, running today, and would stop: ${needs(d.requiredOff)}`,
    "5. A vault plugin not yet allowed on this machine is listed by no op (today only vau plugins says it waits).",
    `   Would leave vau which, panels and new-tab sections until allowed: ${approvalKnown ? list(d.notAllowed) : "not known from files (ask the server: vau plugins --json | node tools/plugins_dryrun.ts)"}`,
  ].join("\n")
}

export function rowsOfVault(vaultDir: string, appPlugins: string): DryRow[] {
  const read = (file: string) => { try { return JSON.parse(fs.readFileSync(file, "utf8")) } catch { return null } }
  const conf = PluginsConfig.parse(read(path.join(vaultDir, ".vaultite", "plugins.json")) ?? {})
  const folders = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir).sort().map((n) => path.join(dir, n)) : [])
  const rows = (dir: string, tier: "core" | "vault") => folders(dir).flatMap((d): DryRow[] => {
    const m = Manifest.safeParse(read(path.join(d, "manifest.json")))
    if (!m.success) return []
    const p = { id: path.basename(d), optIn: optsIn(tier, m.data.offByDefault), alwaysOn: m.data.alwaysOn === true }
    return [{ id: p.id, tier, switchedOn: switchedOn(p, conf), requires: m.data.requires ?? [], alwaysOn: p.alwaysOn, aiOff: m.data.ai === true && !conf.ai }]
  })
  const app = rows(appPlugins, "core"), ids = new Set(app.map((r) => r.id))
  return [...app, ...rows(path.join(vaultDir, ".vaultite", "plugins"), "vault").filter((r) => !ids.has(r.id))]
}

if (import.meta.main) {
  const vaultDir = process.argv[2]
  if (!vaultDir && process.stdin.isTTY) {
    process.stderr.write("What three changes to which plugins are on would turn off or stop listing, changing nothing:\n  vau plugins --json | node tools/plugins_dryrun.ts   (a running server: it knows what waits to be allowed)\n  node tools/plugins_dryrun.ts <vault folder>          (from its files)\n")
    process.exit(2)
  }
  const rows = vaultDir ? rowsOfVault(path.resolve(vaultDir), path.resolve(import.meta.dirname, "..", "plugins", "core")) : z.array(Row).parse(JSON.parse(await text(process.stdin)))
  process.stdout.write(`${dryRunText(dryRun(rows), !vaultDir)}\n`)
}
