import { spawn } from "node:child_process"
import fs from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import path from "node:path"
import { z } from "zod"
import { check, tempDir } from "../lib.ts"
import { ROOT, same } from "./lib.ts"
import { App } from "../../../core/app.ts"
import { Manifest } from "../../../core/contracts/manifest.ts"
import { requiringInACircle } from "../../../core/rules.ts"
import { PluginsConfig } from "../../../core/contracts/plugins.ts"
import { onOff, type PluginInfo } from "../../../core/coreops/plugins.ts"
import { isOn, optsIn, switchedOn } from "../../../core/pluginson.ts"
import { Vault } from "../../../core/vault.ts"
import { VaultPlugins } from "../../../core/vaultplugins.ts"
import { dryRun, dryRunText, rowsOfVault, type DryRow } from "../../plugins_dryrun.ts"

type Made = { id: string; tier: "core" | "vault" | "hosted"; offByDefault?: true; alwaysOn?: true; ai?: true; requires?: string[]; host?: string; problems?: string[]; meta?: { approval: { state: string } } }
const PLUGINS: Made[] = [
  { id: "plain", tier: "core" },
  { id: "always", tier: "core", alwaysOn: true },
  { id: "opt", tier: "core", offByDefault: true },
  { id: "ai", tier: "core", ai: true },
  { id: "ai-always", tier: "core", ai: true, alwaysOn: true },
  { id: "needs-opt", tier: "core", requires: ["opt"] },
  { id: "needs-needs-opt", tier: "core", requires: ["needs-opt"] },
  { id: "needs-gone", tier: "core", requires: ["gone"] },
  { id: "needs-ai", tier: "core", requires: ["ai"] },
  { id: "loop-a", tier: "core", requires: ["loop-b"] },
  { id: "loop-b", tier: "core", requires: ["loop-a"] },
  { id: "own", tier: "vault" },
  { id: "own-ai", tier: "vault", ai: true },
  { id: "needs-own", tier: "core", requires: ["own"] },
]
const PLUGINS_JSON = {
  "empty": {},
  "opt-ins on": { enabled: ["opt", "own", "own-ai"] },
  "all listed off": { disabled: ["plain", "always", "opt", "ai", "own", "loop-a"], enabled: [] },
  "opt-ins in both lists": { disabled: ["opt", "own"], enabled: ["opt", "own", "own-ai"] },
  "ai off": { ai: false, enabled: ["opt", "own", "own-ai"] },
  "lists that aren't lists": { disabled: "plain", enabled: [3, "opt"] },
  "a required one off": { disabled: ["needs-opt"], enabled: ["opt", "own"] },
}

const ids = PLUGINS.map((p) => p.id)
const answers = (on: (id: string) => boolean, among = ids) => among.filter(on).join(" ")
const manifestOf = ({ id, offByDefault, alwaysOn, ai, requires }: Made) => Manifest.parse({ id, name: id, offByDefault, alwaysOn, ai, requires })
const tmp = tempDir("vaultite-on-")
function vaultWith(name: string, pluginsJson: (typeof PLUGINS_JSON)[keyof typeof PLUGINS_JSON]) {
  const dir = path.join(tmp, name)
  for (const p of PLUGINS.filter((x) => x.tier === "vault")) {
    fs.mkdirSync(path.join(dir, ".vaultite", "plugins", p.id), { recursive: true })
    fs.writeFileSync(path.join(dir, ".vaultite", "plugins", p.id, "manifest.json"), JSON.stringify(manifestOf(p)))
  }
  fs.writeFileSync(path.join(dir, ".vaultite", "plugins.json"), JSON.stringify(pluginsJson))
  const v = new Vault(dir)
  v.pluginList = PLUGINS.map((p) => ({ id: p.id, tier: p.tier, manifest: manifestOf(p) }))
  return v
}

const webSource = fs.readFileSync(path.join(ROOT, "web", "src", "core", "plugins.ts"), "utf8")
function cut(from: string, to: string) {
  const a = webSource.indexOf(from), b = webSource.indexOf(to, a)
  if (a < 0 || b < 0) throw new Error(`web/src/core/plugins.ts: no ${from} before ${to}`)
  return webSource.slice(a, b)
}
const NODE_CANT_LOAD_THE_WEBS_MODULE_SO_ITS_FUNCTIONS_RUN_FROM_SOURCE = stripTypeScriptTypes(
  `${cut("const optIn = ", "export const safeMode")}\n${cut("const PREVIEWED = ", "export const offWithAi")}`.replace(/^export /gm, ""))
type Prefs = { disabled: string[]; enabled: string[]; ai: boolean }
type WebWorld = { prefs: Prefs; plugins: Made[]; safeMode?: boolean; share?: { plugins: string[] }; hostedOn?: Map<string, boolean> }
function webIsEnabled(w: WebWorld): (id: string, disabled: string[]) => boolean {
  const names = ["share", "pluginById", "safeMode", "getPrefs", "hostedOn", "PLUGINS", "generation", "isOn", "optsIn", "listedOn"]
  return new Function(...names, `${NODE_CANT_LOAD_THE_WEBS_MODULE_SO_ITS_FUNCTIONS_RUN_FROM_SOURCE}\nreturn isEnabled`)(
    w.share ?? null, (id: string) => w.plugins.find((p) => p.id === id), !!w.safeMode, () => w.prefs, w.hostedOn ?? new Map(), w.plugins, 0, isOn, optsIn, switchedOn)
}

const got: Record<string, Record<string, string>> = {}
for (const [name, pluginsJson] of Object.entries(PLUGINS_JSON)) {
  const v = vaultWith(name, pluginsJson), conf = v.pluginsConfig(), off = v.switchedOff()
  const infos: PluginInfo[] = PLUGINS.map((p) => ({ id: p.id, tier: p.tier, dir: "", name: p.id, description: "", requires: p.requires ?? [],
    optIn: optsIn(p.tier, p.offByDefault), alwaysOn: p.alwaysOn, ai: p.ai }))
  const ops = onOff(infos, conf), onVault = new VaultPlugins(v, []).enabled()
  // oxlint-disable-next-line vaultite/no-cast, typescript/no-explicit-any -- App's private key, asked as App asks it, without a whole app
  const key: string = (App.prototype as any).onKey.call({ vault: v, plugins: v.pluginList })
  const prefs = PluginsConfig.parse(pluginsJson), web = webIsEnabled({ prefs, plugins: PLUGINS })
  got[name] = {
    "Vault.switchedOff": answers((id) => !off.has(id)),
    "ops onOff.on": answers((id) => ops.on(id)),
    "ops onOff.own": infos.flatMap((p) => (ops.own(p) ? [p.id] : [])).join(" "),
    "VaultPlugins.enabled": answers((id) => onVault.has(id)),
    "bundles switchedOn": infos.flatMap((p) => (switchedOn({ id: p.id, optIn: p.optIn, alwaysOn: p.alwaysOn }, conf) ? [p.id] : [])).join(" "),
    "App.onKey": key,
    "web isEnabled": answers((id) => web(id, prefs.disabled)),
  }
}

{
  const prefs: Prefs = { disabled: ["plain"], enabled: ["own", "own-ai", "opt"], ai: true }
  const web = (w: Partial<WebWorld>, disabled = prefs.disabled, among = ids) => { const on = webIsEnabled({ prefs, plugins: PLUGINS, ...w }); return answers((id) => on(id, disabled), among) }
  const waiting = PLUGINS.map((p): Made => (p.id === "own" ? { ...p, meta: { approval: { state: "new" } } } : p.id === "own-ai" ? { ...p, problems: ["no index.js"] } : p))
  const guests: Made[] = [{ id: "plain.guest", tier: "hosted", host: "plain" }, { id: "opt.guest", tier: "hosted", host: "opt" }, { id: "opt.off", tier: "hosted", host: "opt" }]
  const hosted: Partial<WebWorld> = { plugins: [...PLUGINS, ...guests], hostedOn: new Map([["plain.guest", true], ["opt.guest", true], ["opt.off", false]]) }
  got["the web's own"] = {
    "waiting to be allowed, or with problems": web({ plugins: waiting }),
    "safe mode": web({ safeMode: true }),
    "a shared page": web({ share: { plugins: ["plain", "opt", "gone"] } }),
    "previewed (!id)": web({}, ["plain", "!plain", "!needs-gone"]),
    "a host's plugins": `${web(hosted)} | ${web(hosted, prefs.disabled, guests.map((p) => p.id))}`,
    "a host's plugins in safe mode": web({ ...hosted, safeMode: true }, prefs.disabled, guests.map((p) => p.id)),
  }
}

const file = path.join(import.meta.dirname, "plugins-on.json")
if (process.env.VAULTITE_PIN === "1") fs.writeFileSync(file, `${JSON.stringify(got, null, 2)}\n`)
const pinned = z.record(z.string(), z.record(z.string(), z.string())).parse(JSON.parse(fs.readFileSync(file, "utf8")))
for (const [name, row] of Object.entries(got)) {
  for (const [who, on] of Object.entries(row)) check(`plugins on: ${name}: ${who}`, on === pinned[name]?.[who], on)
}
check("plugins on: every pinned answer is asked", same(Object.keys(pinned), Object.keys(got)) && Object.entries(pinned).every(([k, r]) => same(Object.keys(r), Object.keys(got[k]))))

{
  const circles = (requires: Record<string, string[]>) => requiringInACircle(new Map(Object.entries(requires))).map((c) => c.join(">")).join(" ")
  check("plugins on: no circle among plugins that require in a line", circles({ a: ["b"], b: ["c"], c: [], d: ["gone"] }) === "", circles({ a: ["b"], b: ["c"], c: [], d: ["gone"] }))
  check("plugins on: two that require each other are a circle, named once", circles({ a: ["b"], b: ["a"], c: ["a"] }) === "a>b>a", circles({ a: ["b"], b: ["a"], c: ["a"] }))
  check("plugins on: a longer circle, and one requiring itself", circles({ a: ["b"], b: ["c"], c: ["a"], d: ["d"] }) === "a>b>c>a d>d", circles({ a: ["b"], b: ["c"], c: ["a"], d: ["d"] }))
}

{
  const row = (id: string, tier: string, more: Partial<DryRow> = {}): DryRow => ({ id, tier, switchedOn: true, requires: [], ...more })
  const rows = [row("logs", "core", { switchedOn: false }), row("notes", "core"), row("agent", "core", { aiOff: true }), row("needs-garden", "core", { requires: ["garden"] }),
    row("garden", "vault", { switchedOn: false }), row("health", "vault", { requires: ["logs"] }), row("deep", "vault", { requires: ["health"] }), row("fine", "vault", { requires: ["notes"] }),
    row("bot", "vault", { requires: ["agent"] }), row("new", "vault", { waiting: true }), row("new-off", "vault", { waiting: true, switchedOn: false })]
  const d = dryRun(rows)
  check("plugins dry run: vault plugins switched off, and the app's that require one", d.notInEnabled.join() === "garden,new-off" && JSON.stringify(d.requiringThem) === '[{"id":"needs-garden","needs":["garden"]}]', d)
  check("plugins dry run: vault plugins switched on whose required plugin is off, however far", d.requiredOff.map((r) => `${r.id}<${r.needs}`).join(" ") === "health<logs deep<health bot<agent", d.requiredOff)
  check("plugins dry run: those waiting to be allowed, when switched on", d.notAllowed.join() === "new", d.notAllowed)
  check("plugins dry run: said in lines, approval unknown from files", dryRunText(d, true).endsWith("until allowed: new") && dryRunText(d, false).includes("not known from files"))
  const dir = path.join(tmp, "dry"), put = (rel: string, json: string) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), json) }
  put("app/logs/manifest.json", JSON.stringify({ id: "logs", name: "Logs", offByDefault: true }))
  put("app/notes/manifest.json", JSON.stringify({ id: "notes", name: "Notes" }))
  put("vault/.vaultite/plugins/health/manifest.json", JSON.stringify({ id: "health", name: "Health", requires: ["logs"] }))
  put("vault/.vaultite/plugins/garden/manifest.json", JSON.stringify({ id: "garden", name: "Garden" }))
  put("vault/.vaultite/plugins.json", JSON.stringify({ enabled: ["health"] }))
  const fromFiles = dryRun(rowsOfVault(path.join(dir, "vault"), path.join(dir, "app")))
  check("plugins dry run: read from a vault's files", fromFiles.notInEnabled.join() === "garden" && fromFiles.requiredOff.map((r) => r.id).join() === "health", fromFiles)
  const tool = spawn(process.execPath, [path.join(ROOT, "tools", "plugins_dryrun.ts")], { stdio: ["pipe", "pipe", "pipe"] })
  let out = "", err = ""
  tool.stdout.on("data", (b) => { out += String(b) })
  tool.stderr.on("data", (b) => { err += String(b) })
  const ended = new Promise<number | null>((done) => { tool.on("close", done) })
  const late = JSON.stringify(rows), half = Math.floor(late.length / 2)
  setTimeout(() => { tool.stdin.write(late.slice(0, half)); setTimeout(() => tool.stdin.end(late.slice(half)), 200) }, 400)
  const code = await ended
  check("plugins dry run: piped rows that come late and in pieces are waited for", code === 0 && out.trimEnd() === dryRunText(d, true), [code, out, err])
}

{
  const app: Made[] = [{ id: "plain", tier: "core" }, { id: "logs", tier: "core", offByDefault: true }]
  const own: Made[] = [{ id: "health", tier: "vault", requires: ["logs"] }, { id: "deep", tier: "vault", requires: ["health"] }, { id: "fine", tier: "vault", requires: ["plain"] },
    { id: "lost", tier: "vault", requires: ["gone"] }]
  const dir = path.join(tmp, "requires")
  for (const p of own) {
    fs.mkdirSync(path.join(dir, ".vaultite", "plugins", p.id), { recursive: true })
    fs.writeFileSync(path.join(dir, ".vaultite", "plugins", p.id, "manifest.json"), JSON.stringify(manifestOf(p)))
  }
  const onWith = (enabled: string[], disabled: string[] = []) => {
    fs.writeFileSync(path.join(dir, ".vaultite", "plugins.json"), JSON.stringify({ enabled, disabled }))
    return [...new VaultPlugins(new Vault(dir), app.map((p) => ({ id: p.id, tier: p.tier, manifest: manifestOf(p) }))).enabled()].join(" ")
  }
  const all = own.map((p) => p.id)
  check("vault plugins: with what they require on, they're on", onWith(["logs", ...all]) === "logs health deep fine", onWith(["logs", ...all]))
  check("vault plugins: one whose required plugin is off is off, and so is one that requires it", onWith(all) === "fine", onWith(all))
  check("vault plugins: a required plugin switched off by its list turns them off", onWith(["logs", ...all], ["plain"]) === "logs health deep", onWith(["logs", ...all], ["plain"]))
}

{
  const conf = PluginsConfig.parse({ disabled: ["plain"], enabled: ["own", "own-ai", "opt"] })
  const infos: PluginInfo[] = PLUGINS.map((p) => ({ id: p.id, tier: p.tier, dir: "", name: p.id, description: "", requires: p.requires ?? [],
    optIn: optsIn(p.tier, p.offByDefault), alwaysOn: p.alwaysOn, ai: p.ai, waiting: p.id === "own" }))
  const ops = onOff(infos, conf)
  check("plugins on: ops count one waiting to be allowed as off, and what requires it, as the app does", answers(ops.on) === "always opt ai ai-always needs-opt needs-needs-opt needs-ai own-ai", answers(ops.on))
  check("plugins on: ...its switch still reads on", ops.own(infos.find((p) => p.id === "own")!))
}
