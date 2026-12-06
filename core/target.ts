/** What a tab shows, read from its target string (a pane's `to`); a view's `arg` is all that follows its name, as its plugin reads it. */
export type Target =
  | { kind: "file"; path: string }
  | { kind: "outside"; abs: string }
  | { kind: "view"; name: string; arg?: string }
  | { kind: "page"; id: string }

const FILE = "file:", VIEW = "view:"
const outside = (path: string) => path.startsWith("/")

export function parseTarget(to: string): Target {
  if (to.startsWith(FILE)) { const path = to.slice(FILE.length); return outside(path) ? { kind: "outside", abs: path } : { kind: "file", path } }
  if (!to.startsWith(VIEW)) return { kind: "page", id: to }
  const rest = to.slice(VIEW.length), at = rest.indexOf("/")
  return at < 0 ? { kind: "view", name: rest } : { kind: "view", name: rest.slice(0, at), arg: rest.slice(at + 1) }
}

export function targetString(t: Target): string {
  if (t.kind === "file") return FILE + t.path
  if (t.kind === "outside") return FILE + t.abs
  if (t.kind === "page") return t.id
  return t.arg === undefined ? VIEW + t.name : `${VIEW}${t.name}/${t.arg}`
}

export const fileTarget = (path: string) => FILE + path
export const viewTarget = (name: string, arg?: string | null) => (arg === undefined || arg === null ? VIEW + name : `${VIEW}${name}/${arg}`)
export const asView = (said: string) => (said.startsWith(VIEW) ? said : VIEW + said)

export const viewSaid = (to: string) => to.slice(VIEW.length)

export const isFileTarget = (to: string) => to.startsWith(FILE)
export const isViewTarget = (to: string) => to.startsWith(VIEW)
export const isViewOf = (to: string, name: string) => to === VIEW + name || to.startsWith(`${VIEW}${name}/`)

export function tabPath(to: string) {
  const t = parseTarget(to)
  return t.kind === "file" ? t.path : t.kind === "outside" ? t.abs : null
}
export function vaultPath(to: string) {
  const t = parseTarget(to)
  return t.kind === "file" ? t.path : null
}
export function outsidePath(to: string) {
  const t = parseTarget(to)
  return t.kind === "outside" ? t.abs : null
}
export function viewName(to: string) {
  const t = parseTarget(to)
  return t.kind === "view" ? t.name : null
}
export function viewArg(to: string, name?: string) {
  const t = parseTarget(to)
  return t.kind === "view" && (name === undefined || t.name === name) ? t.arg ?? null : null
}

const CONTAINER = /^@([a-z0-9]{1,24})\//
export const webTarget = (url: string, container?: string | null) => `${VIEW}web/${container ? `@${container}/` : ""}${url}`
export function webPlace(to: string): { url: string; container?: string } | null {
  const arg = to.startsWith(`${VIEW}web/`) ? to.slice(VIEW.length + 4) : null
  if (arg === null) return null
  const c = CONTAINER.exec(arg)
  return c ? { url: arg.slice(c[0].length), container: c[1] } : { url: arg }
}

const enc = encodeURIComponent
const decoded = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }
export function hashOf(to: string) {
  const t = parseTarget(to)
  return t.kind === "page" ? t.id : `${t.kind === "view" ? "view" : "file"}/${enc(to.slice(5))}`
}
export function targetOf(hash: string) {
  if (hash.startsWith("file/")) return FILE + decoded(hash.slice(5))
  if (hash.startsWith("view/")) return VIEW + decoded(hash.slice(5))
  return hash
}
