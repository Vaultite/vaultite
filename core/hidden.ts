import fs from "node:fs"
import os from "node:os"
import { ARCHIVE_DIR, isHiddenPath } from "./fileprops.ts"
import { lowerFolded } from "./fold.ts"
import { inVault, typedPath } from "./typedpath.ts"
import { cmp, sortBy, type Vault } from "./vault.ts"

export const HIDDEN_FILES = "the vault's hidden files"
export const SKIP = new Set([".ds_store", ".git", ".localized"])
export const SETTINGS = /^\.vaultite\/(?:(?:[^./][^/]*\/)*[^./][^/]*\.(?:json|md|vim|css)|(?:snippets|themes)(?:\/[^./][^/]*)*)$/

export const showHidden = (vault: Vault | null) => !!vault?.config("files").showHidden
export const partsOf = (p: string) => p.replaceAll("\\", "/").trim().replace(/^\/+|\/+$/g, "").split("/").filter((x) => x !== "" && x !== ".")

export type Asked = { path?: unknown; hidden?: unknown }
export function asksHidden(vault: Vault, { path, hidden }: Asked) {
  const rel = partsOf(String(path ?? "")).join("/")
  return (hidden === true || hidden === "1") && isHiddenPath(rel) && !showHidden(vault) && !SETTINGS.test(rel)
}
export const reachesHidden = (vault: Vault, method: string, route: string, query: Asked, body: Asked) =>
  route === "files/hidden" || ((route === "file" || route === "file/info") && asksHidden(vault, method === "GET" ? query : body))

export type HiddenRow = { path: string; folder: boolean }
type Row = HiddenRow & { name: string }

const ONLY_ONCE_TYPED_INTO = new Set([".trash", "artifacts", "bundles", "generated", "node_modules", "plugins"])
const DEEP_MAX = 4000

function rowsIn(vault: Vault, dir: string): Row[] {
  let ents: fs.Dirent[]
  try { ents = fs.readdirSync(dir ? vault.abs(dir) : vault.path, { withFileTypes: true }) } catch { return [] }
  return ents.flatMap((e) => {
    if (SKIP.has(e.name.toLowerCase()) || e.name.endsWith(".icloud") || e.name.includes(".tmp-")) return []
    const path = dir ? `${dir}/${e.name}` : e.name
    const st = e.isSymbolicLink() ? fs.statSync(vault.abs(path), { throwIfNoEntry: false }) : e
    return st ? [{ path, folder: st.isDirectory(), name: lowerFolded(e.name) }] : []
  })
}

function into(vault: Vault, dirs: string[], part: string) {
  const found = dirs.flatMap((d) => rowsIn(vault, d)).filter((r) => r.folder && r.name.startsWith(part))
  const exact = found.filter((r) => r.name === part)
  return (exact.length ? exact : found).map((r) => r.path)
}

function below(vault: Vault, dirs: string[], part: string) {
  const out: Row[] = [], todo = dirs.filter(isHiddenPath)
  let seen = 0
  for (let d = todo.shift(); d !== undefined && seen < DEEP_MAX; d = todo.shift()) {
    const rows = rowsIn(vault, d)
    seen += rows.length
    out.push(...rows.filter((r) => r.name.includes(part)))
    todo.push(...rows.filter((r) => r.folder && !ONLY_ONCE_TYPED_INTO.has(r.name)).map((r) => r.path))
  }
  return out
}

export function findHidden(vault: Vault, typed = "", limit = 40): HiddenRow[] {
  const at = inVault(typedPath(typed) ?? typed.trim(), vault.path, os.homedir())
  if (at === null) return []
  const parts = lowerFolded(at).split("/").filter(Boolean)
  const last = /[\\/]["']?\s*$/.test(typed) ? "" : parts.pop() ?? ""
  if (parts.includes("..") || last === "..") return []
  const dirs = parts.reduce((ds, p) => into(vault, ds, p), [""])
  const rank = (r: Row) => (r.name === last ? 0 : r.name.startsWith(last) ? 1 : 2)
  const here = dirs.flatMap((d) => rowsIn(vault, d)).filter((r) => (last.startsWith(".") ? r.name.startsWith(last) : r.name.includes(last)))
  const deep = last.length > 1 && !last.startsWith(".") ? below(vault, dirs, last) : []
  const near = new Set(here.map((r) => r.path))
  const rows = [...sortBy(here, (r) => r.path).sort((a, b) => rank(a) - rank(b) || Number(b.folder) - Number(a.folder)),
    ...deep.filter((r) => !near.has(r.path)).sort((a, b) => rank(a) - rank(b) || a.path.split("/").length - b.path.split("/").length || cmp(a.path, b.path))]
  return rows.filter((r) => isHiddenPath(r.path) && r.name !== ARCHIVE_DIR).slice(0, limit).map(({ path, folder }) => ({ path, folder }))
}
