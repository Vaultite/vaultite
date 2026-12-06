import fs from "node:fs"
import path from "node:path"
import { ECHO_DIR, looks } from "./listing.ts"
import { type TreeWatcher, watchTree } from "./treewatch.ts"

const ECHO_WAIT = 500, ECHO_REST = 10_000, ECHO_REST_MOST = 320_000
const isFolder = (abs: string) => { try { return fs.statSync(abs).isDirectory() } catch { return false } }

export type VaultWatcher = { watcher: fs.FSWatcher | TreeWatcher; echo?: () => Promise<boolean> }

export function watchVault(root: string, unwatched: (rel: string) => boolean, tellsLate: boolean, told: (rel: string | null) => void,
  { wait = ECHO_WAIT, rest: restFirst = ECHO_REST } = {}): VaultWatcher {
  const echoes = new Map<string, () => void>()
  let written = 0, deafUntil = 0, rest = restFirst, soon: Promise<boolean> | null = null
  if (tellsLate) fs.mkdirSync(path.join(root, ECHO_DIR), { recursive: true })
  const heard = (rel: string | null) => {
    const echoed = rel === null ? undefined : echoes.get(rel)
    if (echoed) echoed(); else if (rel !== ECHO_DIR) told(rel)
  }
  const watcher = process.platform === "linux"
    ? watchTree(root, unwatched, heard)
    : fs.watch(root, { recursive: true }, (event, name) => {
      const rel = name === null || name === undefined ? null : String(name).split(path.sep).join("/")
      // (Windows tells of a folder's "change" when a file in it changes, that file told too: a walk for nothing)
      if (process.platform === "win32" && event === "change" && rel && isFolder(path.join(root, rel))) return
      heard(rel)
    })
  const echo = (): Promise<boolean> => {
    if (Date.now() < deafUntil) { looks.unheard++; return Promise.resolve(false) }
    const rel = `${ECHO_DIR}/.~${process.pid}-${++written}.tmp-`, abs = path.join(root, rel)
    return new Promise((done) => {
      const end = (ok: boolean) => {
        clearTimeout(timer)
        if (!echoes.delete(rel)) return
        if (ok) rest = restFirst
        else { looks.unheard++; deafUntil = Date.now() + rest; rest = Math.min(rest * 2, Math.max(restFirst, ECHO_REST_MOST)) }
        fs.promises.rm(abs, { force: true }).catch(() => {})
        done(ok)
      }
      const timer = setTimeout(end, wait, false)
      echoes.set(rel, () => end(true))
      fs.promises.writeFile(abs, "").catch(() => { end(false); return fs.promises.mkdir(path.dirname(abs), { recursive: true }).catch(() => {}) })
    })
  }
  return { watcher, echo: tellsLate ? () => soon ??= Promise.resolve().then(() => { soon = null; return echo() }) : undefined }
}
