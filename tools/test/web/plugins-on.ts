// "Is this plugin on": the six places that answer it, on the same plugins and plugins.json files, held to plugins-on.json
import fs from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import path from "node:path"
import { check, tempDir, type Any } from "../lib.ts"
import { ROOT, same } from "./lib.ts"
import { Vault } from "../../../core/vault.ts"
import { VaultPlugins } from "../../../core/vaultplugins.ts"
import { App } from "../../../core/app.ts"
import { onOff, type PluginInfo } from "../../../core/coreops/plugins.ts"
import { switchedOn } from "../../../core/bundles.ts"

type Made = { id: string; tier: "core" | "vault"; offByDefault?: true; alwaysOn?: true; ai?: true; requires?: string[] }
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
const CONFS: Record<string, Record<string, unknown>> = {
  "empty": {},
  "opt-ins on": { enabled: ["opt", "own", "own-ai"] },
  "all listed off": { disabled: ["plain", "always", "opt", "ai", "own", "loop-a"], enabled: [] },
  "opt-ins in both lists": { disabled: ["opt", "own"], enabled: ["opt", "own", "own-ai"] },
  "ai off": { ai: false, enabled: ["opt", "own", "own-ai"] },
  "lists that aren't lists": { disabled: "plain", enabled: [3, "opt"] },
  "a required one off": { disabled: ["needs-opt"], enabled: ["opt", "own"] },
}

const ids = PLUGINS.map((p) => p.id)
const manifestOf = ({ tier: _tier, ...m }: Made) => ({ ...m, name: m.id })
const tmp = tempDir("vaultite-on-")
const vaultWith = (name: string, conf: Record<string, unknown>) => {
  const dir = path.join(tmp, name)
  fs.mkdirSync(path.join(dir, ".vaultite"), { recursive: true })
  fs.writeFileSync(path.join(dir, ".vaultite", "plugins.json"), JSON.stringify(conf))
  const v = new Vault(dir)
  v.pluginList = PLUGINS.map((p) => ({ id: p.id, tier: p.tier, manifest: manifestOf(p) as Any }))
  return v
}
const answers = (on: (id: string) => boolean) => ids.filter(on).join(" ")

// The web's copy can't load on Node (its module reads Vite's globs): its three functions run from their source.
const webSource = fs.readFileSync(path.join(ROOT, "web", "src", "core", "plugins.ts"), "utf8")
const cut = (from: string, to: string) => { const a = webSource.indexOf(from), b = webSource.indexOf(to, a); if (a < 0 || b < 0) throw new Error(`web/src/core/plugins.ts: no ${from}`); return webSource.slice(a, b) }
const webCode = stripTypeScriptTypes(`${cut("const optIn = ", "export const safeMode")}\n${cut("export function isEnabled(", "export const offWithAi")}`.replace(/^export /gm, ""))
type WebPlugin = Made & { problems?: string[]; meta?: { approval: object | null }; host?: string }
type WebWorld = { prefs: { disabled: string[]; enabled: string[]; ai: boolean }; plugins: WebPlugin[]; safeMode?: boolean; share?: { plugins: string[] } | null; hostedOn?: Map<string, boolean> }
const webIsEnabled = (w: WebWorld): (id: string, disabled: string[]) => boolean =>
  new Function("share", "pluginById", "safeMode", "getPrefs", "hostedOn", `${webCode}\nreturn isEnabled`)(
    w.share ?? null, (id: string) => w.plugins.find((p) => p.id === id), !!w.safeMode, () => w.prefs, w.hostedOn ?? new Map())
const texts = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : [])
const webPrefs = (conf: Record<string, unknown>) => ({ disabled: texts(conf.disabled), enabled: texts(conf.enabled), ai: conf.ai !== false })

const got: Record<string, Record<string, string>> = {}
for (const [name, conf] of Object.entries(CONFS)) {
  const v = vaultWith(name, conf), off = v.switchedOff()
  const infos: PluginInfo[] = PLUGINS.map((p) => ({ id: p.id, tier: p.tier, dir: "", name: p.id, description: "", requires: p.requires ?? [],
    optIn: p.tier === "vault" || !!p.offByDefault, ...(p.alwaysOn ? { alwaysOn: true } : {}), ...(p.ai ? { ai: true } : {}) }))
  const ops = onOff(infos, v.config("plugins"))
  const vps = new VaultPlugins(v, [])
  for (const p of PLUGINS) if (p.tier === "vault") vps.found.set(p.id, { id: p.id, manifest: manifestOf(p) } as Any)
  const onVault = vps.enabled()
  const key: string = (App.prototype as Any).onKey.call({ vault: v, plugins: v.pluginList })
  const prefs = webPrefs(conf), web = webIsEnabled({ prefs, plugins: PLUGINS })
  got[name] = {
    "Vault.switchedOff": answers((id) => !off.has(id)),
    "ops onOff.on": answers((id) => ops.on(id)),
    "ops onOff.own": answers((id) => ops.own(infos.find((p) => p.id === id)!)),
    "VaultPlugins.enabled": answers((id) => onVault.has(id)),
    "bundles switchedOn": answers((id) => { const p = infos.find((x) => x.id === id)!; return switchedOn(v.config("plugins"), id, p.optIn) }),
    "App.onKey": key,
    "web isEnabled": answers((id) => web(id, prefs.disabled)),
  }
}

// What only the web asks: this machine's approval, problems, safe mode, a shared page, a host's plugins, a preview.
{
  const prefs = { disabled: ["plain"], enabled: ["own", "own-ai", "opt"], ai: true }
  const web = (w: Partial<WebWorld>, disabled = prefs.disabled) => { const f = webIsEnabled({ prefs, plugins: PLUGINS, ...w }); return answers((id) => f(id, disabled)) }
  const waiting = PLUGINS.map((p): WebPlugin => (p.id === "own" ? { ...p, meta: { approval: { state: "new" } } } : p.id === "own-ai" ? { ...p, problems: ["no index.js"] } : p))
  const hosted: WebPlugin[] = [...PLUGINS, { id: "plain.guest", tier: "hosted" as Any, host: "plain" }, { id: "opt.guest", tier: "hosted" as Any, host: "opt" }, { id: "opt.off", tier: "hosted" as Any, host: "opt" }]
  got["the web's own"] = {
    "waiting to be allowed, or with problems": web({ plugins: waiting }),
    "safe mode": web({ safeMode: true }),
    "a shared page": web({ share: { plugins: ["plain", "opt", "gone"] } }),
    "previewed (!id)": web({}, ["plain", "!plain", "!needs-gone"]),
    "a host's plugins": answers((id) => webIsEnabled({ prefs, plugins: hosted, hostedOn: new Map([["plain.guest", true], ["opt.guest", true], ["opt.off", false]]) })(id, prefs.disabled))
      + " | " + ["plain.guest", "opt.guest", "opt.off"].filter((id) => webIsEnabled({ prefs, plugins: hosted, hostedOn: new Map([["plain.guest", true], ["opt.guest", true], ["opt.off", false]]) })(id, prefs.disabled)).join(" "),
  }
}

const file = path.join(import.meta.dirname, "plugins-on.json")
if (process.env.VAULTITE_PIN === "1") fs.writeFileSync(file, `${JSON.stringify(got, null, 2)}\n`)
const pinned: typeof got = JSON.parse(fs.readFileSync(file, "utf8"))
for (const [name, row] of Object.entries(got)) {
  for (const [who, on] of Object.entries(row)) check(`plugins on: ${name}: ${who}`, same(on, pinned[name]?.[who]), on)
}
check("plugins on: every pinned answer is asked", same(Object.keys(pinned), Object.keys(got)) && Object.entries(pinned).every(([k, r]) => same(Object.keys(r), Object.keys(got[k]))))
