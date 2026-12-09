// The vault's watcher doesn't follow a symlink (FSEvents, inotify, Windows' watcher). On macOS libuv keeps every
// recursive watch in one FSEvents stream, so the vault's echo (vaultwatch.ts) comes after what these heard before it.
import fs from "node:fs"
import path from "node:path"
import { logger } from "./log.ts"
import { watchTree } from "./treewatch.ts"
import { messageOf } from "./values.ts"
import type { Vault } from "./vault.ts"

const log = logger("live")
const RETRY_FAILED_MS = 60_000
const linux = process.platform === "linux"

type Watch = { close(): void; on(event: "error", fn: (e: Error) => void): void }
type Told = (rel: string | null) => void

function watchFileByItsFolder(target: string, rel: string, told: Told): Watch {
  const name = path.basename(target)
  return fs.watch(path.dirname(target), { recursive: !linux }, (_event, n) => { if (n === null || n === undefined || String(n) === name) told(rel) })
}

function watchFolder(target: string, rel: string, unwatched: (rel: string) => boolean, told: Told): Watch {
  const under = (r: string | null) => (r === null ? null : r ? `${rel}/${r}` : rel)
  if (linux) return watchTree(target, (r) => unwatched(`${rel}/${r}`), (r) => told(under(r)))
  return fs.watch(target, { recursive: true }, (_event, n) => told(n === null || n === undefined ? null : under(String(n).split(path.sep).join("/"))))
}

export function watchLinks(vault: Vault, unwatched: (rel: string) => boolean, told: Told) {
  const watchers = new Map<string, Watch>(), failed = new Set<string>()
  let retry: ReturnType<typeof setTimeout> | null = null, closed = false
  const heard = () => vault.hearingSymlinks(new Set(watchers.keys()))
  const lost = (rel: string, why: string) => {
    if (!failed.has(rel)) log.warn(`watching ${rel}, a link out of the vault, failed (${why}): requests look at the whole vault till it works`)
    failed.add(rel)
    retry ??= setTimeout(() => { retry = null; follow(vault.symlinks) }, RETRY_FAILED_MS)
    retry.unref?.()
  }
  const watch = (rel: string) => {
    const target = fs.realpathSync(vault.abs(rel))
    const w = fs.statSync(target).isDirectory() ? watchFolder(target, rel, unwatched, told) : watchFileByItsFolder(target, rel, told)
    w.on("error", (e) => { if (watchers.get(rel) !== w) return; w.close(); watchers.delete(rel); lost(rel, e.message); heard() })
    return w
  }
  function follow(links: string[]) {
    if (closed) return
    const want = new Set(links)
    for (const [rel, w] of watchers) if (!want.has(rel)) { w.close(); watchers.delete(rel) }
    for (const rel of links.filter((r) => !watchers.has(r))) {
      try { watchers.set(rel, watch(rel)); failed.delete(rel) } catch (e) { lost(rel, messageOf(e)) }
    }
    heard()
  }
  const unfollow = vault.onSymlinks(follow)
  follow(vault.symlinks)
  return {
    close() {
      closed = true
      unfollow()
      if (retry) clearTimeout(retry)
      for (const w of watchers.values()) w.close()
      watchers.clear()
      heard()
    },
  }
}
