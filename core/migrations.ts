// A step's id goes in .vaultite/migrations.json once it has run, so a synced vault's other machine skips it.
import fs from "node:fs"
import path from "node:path"
import { infoWithLayout, type LayoutKey, settingsOf } from "./blocks.ts"
import { FM, loadFm, setPropertyText } from "./frontmatter.ts"
import { FENCE, scan } from "./sections.ts"
import { type Item, readSoon, stamp, type Vault, writeAtomic } from "./vault.ts"
import { trustOf } from "./trust.ts"
import { keptOf } from "./kept.ts"
import { LOCAL, vaultHere } from "./plugins.ts"
import { isObj, strings as strs } from "./values.ts"
import { logger } from "./log.ts"
import { withRenamedIds } from "./renamed.ts"

const log = logger("migrations")

const FILE = "migrations"


const DAILY_KEYS = ["format", "template"], OLD_CMD = "today:daily-note", NEW_CMD = "daily-notes:today"

function renamedKey(o: Item, from: string, to: string): Item | null {
  if (!(from in o)) return null
  return Object.fromEntries(Object.entries(o).flatMap(([k, v]) => (k !== from ? [[k, v]] : to in o ? [] : [[to, v]])))
}

function dailyNotesOut(get: (name: string) => Item | null, set: (name: string, value: Item) => void) {
  const today = get("plugins/today/data")
  const moving = today ? DAILY_KEYS.filter((k) => k in today) : []
  if (today && moving.length) {
    const mine = get("plugins/daily-notes/data") ?? {}
    set("plugins/daily-notes/data", { ...mine, ...Object.fromEntries(moving.filter((k) => !(k in mine)).map((k) => [k, today[k]])) })
    set("plugins/today/data", Object.fromEntries(Object.entries(today).filter(([k]) => !moving.includes(k))))
  }
  const keys = get("hotkeys"), hk = keys && renamedKey(keys, OLD_CMD, NEW_CMD)
  if (hk) set("hotkeys", hk)
  const tab = get("newtab")
  if (tab) {
    const actions = Array.isArray(tab.actions) && tab.actions.includes(OLD_CMD)
      ? [...new Set(tab.actions.map((a: unknown) => (a === OLD_CMD ? NEW_CMD : a)))] : null
    const icons = isObj(tab.icons) ? renamedKey(tab.icons, OLD_CMD, NEW_CMD) : null
    if (actions || icons) set("newtab", { ...tab, ...(actions ? { actions } : {}), ...(icons ? { icons } : {}) })
  }
}

export function accessToMachine(vault: Vault, plugins: { id: string; manifest: Item }[]) {
  const trust = trustOf(vault.path), STEP = "access-local-2026-10"
  if (trust.ran(STEP)) return
  for (const p of plugins) {
    let set: Item | null
    try { set = vault.readConfig(`plugins/${p.id}/data`) } catch { return } // (mid-sync: next start)
    const moving = ["allowRemote", "allowUsers"].filter((k) => set && k in set && !settingsOf(p.manifest)[k]?.local)
    if (moving.length) trust.patchLocal(p.id, Object.fromEntries(moving.map((k) => [k, set![k]])))
  }
  trust.ran(STEP, true)
}

/** Taken in at each start: an old app on another machine writes one until it updates. */
export function cachesToKept(vault: Vault) {
  const dir = vault.abs(".vaultite/cache")
  let names: string[] = []
  try { names = fs.readdirSync(dir) } catch { return }
  const kept = keptOf(vault.path)
  for (const f of names) {
    const m = /^([a-z0-9][a-z0-9-]*)\.json$/.exec(f)
    if (!m) continue
    const file = path.join(dir, f), name = m[1] === "plugin-index" ? "core/plugin-index" : `${m[1]}/cache`
    let data: unknown, at: number
    try { at = Math.round(fs.statSync(file).mtimeMs); data = JSON.parse(fs.readFileSync(file, "utf8")) } catch (e) {
      if (e instanceof SyntaxError) fs.rmSync(file, { force: true })
      continue // (in iCloud only for now: the next start)
    }
    if (kept.at(name) < at) kept.set(name, data, { shared: m[1] !== "provenance", at })
    fs.rmSync(file, { force: true })
  }
  try { fs.rmdirSync(dir) } catch { /* something else is in it */ }
}

const LOCAL_FILES: [plugin: string, file: string, name: string][] = [["activity", "recaps.json", "activity/recaps"]]

export function localFilesToKept(vault: Vault) {
  const kept = keptOf(vault.path), { key } = vaultHere(vault.path)
  for (const [id, f, name] of LOCAL_FILES) {
    const file = path.join(LOCAL, id, key, f)
    let data: unknown, at: number
    try { at = Math.round(fs.statSync(file).mtimeMs); data = JSON.parse(fs.readFileSync(file, "utf8")) } catch (e) {
      if (e instanceof SyntaxError) fs.rmSync(file, { force: true })
      continue
    }
    if (kept.at(name) < at) kept.set(name, data, { at })
    fs.rmSync(file, { force: true })
  }
}

export const NOW_OPT_IN = ["activity", "dispatch", "token-count", "workspaces", "codex", "cursor", "opencode", "openclaw", "hermes", "note-dates"]

function markdownFiles(root: string, rel = ""): string[] {
  let names: fs.Dirent[]
  try { names = fs.readdirSync(path.join(root, rel), { withFileTypes: true }) } catch { return [] }
  return names.filter((e) => ![".vaultite", ".trash", ".git", "node_modules"].includes(e.name)).flatMap((e) => {
    const r = rel ? `${rel}/${e.name}` : e.name
    return e.isDirectory() ? markdownFiles(root, r) : e.name.endsWith(".md") ? [r] : []
  })
}

/** Change the vault's Markdown files (`only` those, else all) by `change`, each read off the main thread as a sync reads
 *  it: a file iCloud is slow to give never holds the start. Returns those not read yet (iCloud bringing them): later. */
async function eachMarkdown(v: Vault, only: string[] | undefined, change: (rel: string, text: string) => string) {
  const queue = only ?? markdownFiles(v.abs("")), later: string[] = []
  let at = 0 // (not shift(): on a big array each one moves the rest)
  const next = async () => {
    for (let rel = queue[at++]; rel !== undefined; rel = queue[at++]) {
      const abs = v.abs(rel)
      let data: Buffer | null
      try { data = await readSoon(abs) } catch { continue }
      if (data === null) { later.push(rel); continue }
      const text = data.toString("utf8"), out = change(rel, text)
      if (out !== text) writeAtomic(abs, out)
    }
  }
  await Promise.all(Array.from({ length: Math.min(64, queue.length) }, next))
  return later.sort()
}

/** The kinds' stamps (a note's created) were UTC; they're the vault's local time now, as the user reads them. */
function stampsToLocal(v: Vault, only?: string[]) {
  const UTC = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/
  return eachMarkdown(v, only, (rel, text) => {
    let fm: Item
    try { fm = loadFm(FM.exec(text)?.[1] ?? "") } catch { return text }
    const keys = v.kindFor(rel, fm)?.spec.stamps ?? []
    let out: string | null = text
    for (const k of keys) {
      if (out && typeof fm[k] === "string" && UTC.test(fm[k])) out = setPropertyText(out, k, stamp(new Date(`${fm[k].replace(" ", "T")}Z`)))
    }
    return out ?? text
  })
}

export function baseLayoutOut(text: string): string {
  if (!/(`{3,}|~{3,})\s*base/i.test(text)) return text
  const s = scan(text), lines = [...s.lines], drop = new Set<number>()
  for (const f of s.fences) {
    if (f.close === null || f.info.split(/\s/)[0].toLowerCase() !== "base") continue
    let info = f.info
    for (let i = f.open + 1; i < f.close; i++) {
      const m = /^(wide|stack):\s*(true|false)\s*$/.exec(lines[i])
      if (!m) continue
      drop.add(i)
      if (m[2] === "true") info = infoWithLayout(info, m[1] as LayoutKey, true)
    }
    if (info !== f.info) lines[f.open] = FENCE.exec(lines[f.open])![0] + info
  }
  return drop.size ? lines.filter((_, i) => !drop.has(i)).join("\n") : text
}

function replacementsToDictionary(v: Vault) {
  const lines = strs(v.readConfig("plugins/dictation/data")?.replacements).map((l) => l.trim()).filter((l) => l.includes(": ") && l.toLowerCase() !== "at claude: @claude")
  if (lines.length) {
    const rel = "Dictionary.md", had = fs.existsSync(v.abs(rel)) ? fs.readFileSync(v.abs(rel), "utf8") : ""
    const add = lines.filter((l) => !had.includes(`- ${l}\n`)).map((l) => `- ${l}\n`).join("")
    if (add) writeAtomic(v.abs(rel), had ? `${had.replace(/\n*$/, "\n")}${add}` : `---\ntype: dictionary\n---\n\n${add}`)
  }
  eachSettings(v, (get, set) => {
    const d = get("plugins/dictation/data")
    if (d && "replacements" in d) set("plugins/dictation/data", Object.fromEntries(Object.entries(d).filter(([k]) => k !== "replacements")))
  })
}

const BLOCKED_LIST = ".vaultite/plugins/web-viewer/blocked-elements.md"

async function blockedElementsIn(v: Vault): Promise<string[]> {
  const top = "Blocked elements.md"
  const found = fs.existsSync(v.abs(top)) ? [top] : markdownFiles(v.abs("")).filter((rel) => path.basename(rel) === top)
  for (const rel of found) {
    const text = (await readSoon(v.abs(rel)))?.toString("utf8")
    const fm = text && FM.exec(text)
    let type: unknown
    try { type = fm ? loadFm(fm[1] ?? "").type : undefined } catch { continue }
    if (!text || type !== "blocked-elements") continue
    const body = text.slice(fm![0].length).replace(/^\n+/, "")
    const had = fs.existsSync(v.abs(BLOCKED_LIST)) ? fs.readFileSync(v.abs(BLOCKED_LIST), "utf8") : ""
    writeAtomic(v.abs(BLOCKED_LIST), had ? `${had.replace(/\n*$/, "\n\n")}${body}` : body)
    v.toTrash(rel)
    break
  }
  return []
}

const FILE_ITEMS = ["vim:mode", "properties:chips", "provenance:origin", "core:view", "core:words", "core:characters", "token-count:tokens"]
const withFileItems = (look: Item | null) =>
  Array.isArray(look?.statusBar) ? { ...look, statusBar: [...look.statusBar.filter((k: unknown) => !FILE_ITEMS.includes(k as string)), ...FILE_ITEMS] } : null

function eachSettings(v: Vault, change: (get: (name: string) => Item | null, set: (name: string, value: Item) => void) => void) {
  const inVault = (base: string) => change((n) => v.readConfig(base + n), (n, value) => v.setConfig(base + n, value))
  inVault("")
  let saved: string[] = []
  try { saved = fs.readdirSync(v.abs(".vaultite/bundles"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) } catch { /* none */ }
  for (const b of saved) inVault(`bundles/${b}/`)
  const prev = v.readConfig("bundles/previous")
  if (prev && isObj<Item>(prev.config)) {
    const config: Record<string, Item> = { ...prev.config }
    change((n) => config[n] ?? null, (n, value) => { config[n] = value })
    if (JSON.stringify(config) !== JSON.stringify(prev.config)) v.setConfig("bundles/previous", { ...prev, config })
  }
}

function bundlePicturesOut(v: Vault) {
  let saved: string[] = []
  try { saved = fs.readdirSync(v.abs(".vaultite/bundles"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) } catch { /* none */ }
  for (const b of saved) for (const f of ["preview.png", "preview-dark.png"]) fs.rmSync(v.abs(`.vaultite/bundles/${b}/${f}`), { force: true })
}

function nowOptIn(v: Vault, ids: string[]) {
  const conf = v.readConfig("plugins") ?? {}
  const disabled = strs(conf.disabled), enabled = strs(conf.enabled)
  const on = ids.filter((id) => !disabled.includes(id) && !enabled.includes(id) && !Object.hasOwn(MOVED, id))
  if (on.length || disabled.some((id) => ids.includes(id))) v.patchConfig("plugins", { disabled: disabled.filter((id) => !ids.includes(id)), enabled: [...enabled, ...on] })
}

/** A step: what it changes in the vault. One that changes files (`only` those, when some were left) returns the files it
 *  couldn't read yet, to change at a later start. */
const OLD_COMMENTS = ".vaultite/plugins/companion/comments", COMMENTS = ".vaultite/plugins/comments/files"

function moveTree(from: string, to: string) {
  if (!fs.existsSync(from)) return
  if (!fs.existsSync(to)) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to); return }
  for (const f of fs.readdirSync(from, { recursive: true, encoding: "utf8" })) {
    const a = path.join(from, f), b = path.join(to, f)
    if (fs.statSync(a).isDirectory() || fs.existsSync(b)) continue
    fs.mkdirSync(path.dirname(b), { recursive: true })
    fs.renameSync(a, b)
  }
  fs.rmSync(from, { recursive: true, force: true })
}

function commentsOut(v: Vault) {
  moveTree(v.abs(OLD_COMMENTS), v.abs(COMMENTS))
  eachSettings(v, (get, set) => {
    const c = get("plugins/companion/data")
    if (c && "comments" in c) {
      const { comments: place, ...rest } = c
      set("plugins/companion/data", rest)
      if (place === "sidebar") set("plugins/comments/data", { ...get("plugins/comments/data"), show: "sidebar" })
    }
    const keys = get("hotkeys"), hk = keys && renamedKey(keys, "companion:comment", "comments:add")
    if (hk) set("hotkeys", hk)
  })
}

const WORKSPACE_FILES = Array.from({ length: 9 }, (_, i) => `plugins/workspaces/${i + 1}`)

function blockOut(text: string, name: string): string {
  if (!text.includes(name)) return text
  const s = scan(text), drop = new Set<number>()
  for (const f of s.fences) {
    if (f.close === null || f.info.split(/\s/)[0] !== name) continue
    for (let i = f.open; i <= f.close; i++) drop.add(i)
    if (s.lines[f.close + 1]?.trim() === "") drop.add(f.close + 1)
  }
  return drop.size ? s.lines.filter((_, i) => !drop.has(i)).join("\n") : text
}

function companionLog(v: Vault, only?: string[]) {
  if (!only) {
    eachSettings(v, (get, set) => {
      for (const name of ["sidebars", "pages", "newtab", ...WORKSPACE_FILES]) {
        const was = JSON.stringify(get(name)), now = withRenamedIds(was)
        if (now !== was) set(name, JSON.parse(now))
      }
    })
    const kept = keptOf(v.path)
    for (const name of kept.names("workspaces/")) {
      const was = JSON.stringify(kept.get(name)), now = withRenamedIds(was)
      if (now !== was) kept.set(name, JSON.parse(now), { shared: kept.isShared(name) })
    }
  }
  return eachMarkdown(v, only, (_, text) => blockOut(text, "block-companion-conversation"))
}

function compactKept(v: Vault) {
  const look = v.readConfig("appearance")
  if (look?.density !== "comfortable" && look?.density !== "compact") v.setConfig("appearance", { ...look, density: "compact" })
  const prev = v.readConfig("bundles/previous"), config = isObj<Item>(prev?.config) ? prev.config : null, was = config?.appearance
  if (isObj<Item>(was) && was.density === null) v.setConfig("bundles/previous", { ...prev, config: { ...config, appearance: { ...was, density: "compact" } } })
}

const STEPS: { id: string; run: (v: Vault, only?: string[]) => void | Promise<string[]> }[] = [
  { id: "stamps-local-2026-10", run: stampsToLocal },
  { id: "base-layout-2026-10", run: (v, only) => eachMarkdown(v, only, (_, text) => baseLayoutOut(text)) },
  { id: "plugins-opt-in-2026-10", run: (v) => nowOptIn(v, NOW_OPT_IN) },
  { id: "note-dates-opt-in-2026-11", run: (v) => nowOptIn(v, ["note-dates"]) },
  {
    id: "daily-notes-2026-10",
    run: (v) => {
      const inVault = (base: string) => dailyNotesOut((n) => v.readConfig(base + n), (n, value) => {
        if (n.endsWith("/data") && !Object.keys(value).length) v.removeConfig(base + n)
        else v.setConfig(base + n, value)
      })
      inVault("")
      let saved: string[] = []
      try { saved = fs.readdirSync(v.abs(".vaultite/bundles"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) } catch { /* none */ }
      for (const b of saved) inVault(`bundles/${b}/`)
      const prev = v.readConfig("bundles/previous")
      if (prev && isObj<Item>(prev.config)) {
        const config: Record<string, Item> = { ...prev.config }, absent = strs(prev.absent)
        dailyNotesOut((n) => config[n] ?? null, (n, value) => { config[n] = value })
        if (absent.includes("plugins/today/data") && config["plugins/daily-notes/data"] && !absent.includes("plugins/daily-notes/data")) absent.push("plugins/daily-notes/data")
        if (JSON.stringify(config) !== JSON.stringify(prev.config)) v.setConfig("bundles/previous", { ...prev, config, absent })
      }
    },
  },
  { id: "blocked-elements-2026-10", run: blockedElementsIn },
  {
    id: "status-bar-items-2026-10",
    run: (v) => eachSettings(v, (get, set) => { const look = withFileItems(get("appearance")); if (look) set("appearance", look) }),
  },
  {
    id: "plugins-order-out-2026-10",
    run: (v) => eachSettings(v, (get, set) => {
      const conf = get("plugins")
      if (conf && "order" in conf) set("plugins", Object.fromEntries(Object.entries(conf).filter(([k]) => k !== "order")))
    }),
  },
  {
    id: "inbox-show-read-out-2026-10",
    run: (v) => eachSettings(v, (get, set) => {
      const conf = get("plugins/inbox/data")
      if (conf && "show_read" in conf) set("plugins/inbox/data", Object.fromEntries(Object.entries(conf).filter(([k]) => k !== "show_read")))
    }),
  },
  {
    id: "file-bar-fade-2026-11",
    run: (v) => eachSettings(v, (get, set) => {
      const look = get("appearance")
      if (!look || !("typingFade" in look)) return
      const renamed = renamedKey(look, "typingFade", "fileBarFade")!
      set("appearance", "fileBarFade" in look ? renamed : { ...renamed, fileBarFade: look.typingFade === true ? "typing" : "off" })
    }),
  },
  {
    id: "watches-folder-2026-11",
    run: (v) => eachSettings(v, (get, set) => {
      const conf = get("plugins/watches/data")
      if (!conf || !("folder" in conf)) return
      const { folder, ...rest } = conf, folders = get("folders") ?? {}
      if (typeof folder === "string" && folder.trim() && !("watches" in folders)) set("folders", { ...folders, watches: folder.trim().replace(/^\/+|\/+$/g, "") })
      set("plugins/watches/data", rest)
    }),
  },
  {
    id: "companion-notice-pair-2026-11",
    run: (v) => eachSettings(v, (get, set) => {
      const conf = get("plugins/companion/data")
      if (conf?.mode === "notice") set("plugins/companion/data", { ...conf, mode: "pair" })
      const keys = get("hotkeys"), hk = keys && renamedKey(keys, "companion:notice", "companion:pair")
      if (hk) set("hotkeys", hk)
    }),
  },
  { id: "bundle-pictures-out-2026-11", run: bundlePicturesOut },
  {
    id: "zen-pane-cards-2026-11",
    run: (v) => eachSettings(v, (get, set) => {
      const look = get("appearance")
      if (!Array.isArray(look?.snippets) || !look.snippets.includes("Floating panes")) return
      set("appearance", { ...look, snippets: look.snippets.filter((x: unknown) => x !== "Floating panes"), paneCards: true })
    }),
  },
  {
    id: "pane-tab-bars-2026-11",
    run: (v) => eachSettings(v, (get, set) => {
      const look = get("appearance")
      if (look && "paneTitles" in look) {
        const { paneTitles, ...rest } = look, strips = look.tabBar !== false || paneTitles === true
        set("appearance", "paneTabBars" in look ? rest : { ...rest, ...(strips ? {} : { paneTabBars: false }) })
      }
      const keys = get("hotkeys"), hk = keys && renamedKey(keys, "setting:pane-titles", "setting:pane-tab-bars")
      if (hk) set("hotkeys", hk)
    }),
  },
  {
    id: "summoned-keys-2026-11",
    run: (v) => eachSettings(v, (get, set) => {
      const keys = (x: unknown, to: string | null) => [...new Set(strs(x).flatMap((k) => (k === "double_control" ? (to ? [to] : []) : [k])))]
      const c = get("plugins/companion/data")
      if (c && ("screen_cursor" in c || strs(c.keys).includes("double_control"))) {
        const { screen_cursor: _, ...rest } = c
        set("plugins/companion/data", Array.isArray(c.keys) ? { ...rest, keys: keys(c.keys, "control_option") } : rest)
      }
      const d = get("plugins/dictation/data")
      if (d && strs(d.keys).includes("double_control")) {
        const { keys: was, ...rest } = d, left = keys(was, null)
        set("plugins/dictation/data", left.length ? { ...rest, keys: left } : rest)
      }
    }),
  },
  { id: "dictation-dictionary-2026-11", run: replacementsToDictionary },
  {
    id: "review-to-history-2026-11",
    run: (v) => {
      eachSettings(v, (get, set) => {
        const r = get("plugins/review/data"), h = get("plugins/history/data")
        if (r?.header === false && h?.header === undefined) set("plugins/history/data", { ...h, header: false })
        const look = get("appearance")
        if (!look) return
        const named = Object.entries(look).map(([k, x]) => [k, Array.isArray(x) ? x.map((y) => (y === "review:review" ? "history:edited" : y)) : x])
        if (JSON.stringify(Object.fromEntries(named)) !== JSON.stringify(look)) set("appearance", Object.fromEntries(named))
      })
      fs.rmSync(v.abs(".vaultite/plugins/review"), { recursive: true, force: true })
    },
  },
  { id: "comments-own-plugin-2026-12", run: commentsOut },
  { id: "companion-log-2026-12", run: companionLog },
  { id: "compact-density-kept-2026-12", run: compactKept },
]

/** The app's plugins that moved to Vaultite's plugin directory: id -> where they're installed from now. Off the app in
 *  the same change (an install can't take an id the app has); bundles name them with `install`. */
export const MOVED: Record<string, string> = {
  "app-windows": "Vaultite/plugins/app-windows",
  books: "Vaultite/plugins/books",
  cursor: "Vaultite/plugins/cursor",
  dispatch: "Vaultite/plugins/dispatch",
  "dock-icon": "Vaultite/plugins/dock-icon",
  "grok-bot": "Vaultite/plugins/grok-bot",
  health: "Vaultite/plugins/health",
  hermes: "Vaultite/plugins/hermes",
  learning: "Vaultite/plugins/learning",
  lessons: "Vaultite/plugins/lessons",
  muse: "Vaultite/plugins/muse",
  openclaw: "Vaultite/plugins/openclaw",
  opencode: "Vaultite/plugins/opencode",
  "page-tabs": "Vaultite/plugins/page-tabs",
  podcasts: "Vaultite/plugins/podcasts",
  projects: "Vaultite/plugins/projects",
  today: "Vaultite/plugins/today",
}
const movedStep = (id: string) => `moved:${id}`

export const DONE = [...STEPS.map((s) => s.id), ...Object.keys(MOVED).map(movedStep)]

export const allDone = (v: Vault) => v.patchConfig(FILE, { done: DONE, later: null })

/** Run the steps this vault hasn't had; a new vault (`fresh`) has them marked done. One that can't run now (a settings
 *  file iCloud holds) runs at the next start, and so do a step's files iCloud hadn't brought yet (`later`), alone. */
export async function migrate(v: Vault, fresh: boolean) {
  let done: string[], later: Record<string, string[]>
  try {
    const conf = v.readConfig(FILE)
    done = strs(conf?.done)
    later = Object.fromEntries(Object.entries(isObj<Item>(conf?.later) ? conf!.later : {}).map(([id, rels]) => [id, strs(rels)]))
  } catch { return }
  const todo = STEPS.filter((s) => !done.includes(s.id) || later[s.id]?.length)
  if (!todo.length) return
  for (const s of todo) {
    if (!fresh) {
      try {
        const left = await s.run(v, done.includes(s.id) ? later[s.id] : undefined)
        if (left?.length) later[s.id] = left
        else delete later[s.id]
      } catch (e) { log.error(`bringing the vault's settings up to date (${s.id}) failed`, e); break }
    }
    if (!done.includes(s.id)) done = [...done, s.id]
  }
  v.patchConfig(FILE, { done, later: Object.keys(later).length ? later : null })
}

type Installer = { vault: Vault; has: (id: string) => boolean; install: (source: string) => Promise<unknown> }

export async function migrateMoved(app: Installer) {
  let done: string[], conf: Record<string, unknown>
  try { done = strs(app.vault.readConfig(FILE)?.done); conf = app.vault.readConfig("plugins") ?? {} } catch { return }
  const enabled = strs(conf.enabled), disabled = strs(conf.disabled)
  const ran: string[] = []
  for (const [id, source] of Object.entries(MOVED)) {
    if (done.includes(movedStep(id)) || app.has(id)) continue
    if (enabled.includes(id) && !disabled.includes(id) && !fs.existsSync(app.vault.abs(`.vaultite/plugins/${id}/manifest.json`))) {
      try { await app.install(source) } catch (e) { log.error(`installing ${id}, which moved out of the app, from ${source} failed`, e); continue }
    }
    ran.push(movedStep(id))
  }
  if (!ran.length) return
  try { done = strs(app.vault.readConfig(FILE)?.done) } catch { return }
  app.vault.patchConfig(FILE, { done: [...new Set([...done, ...ran])] })
}
