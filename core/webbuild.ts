import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { buildName, type Stamp, stampIn } from "./buildstamp.ts"
import { logger } from "./log.ts"

const log = logger("webbuild")

export type WebBuild = { entry: string | null; stamp: Stamp | null }
const NONE: WebBuild = { entry: null, stamp: null }

const ENTRY = /<script type="module"[^>]*\ssrc="[^"]*\/([^"/]+\.js)"/
const IMPORT_MAP = /<script type="importmap"[^>]*>([\s\S]*?)<\/script>/

function watchedAndLookedAt(at: () => { dist: string; index: string }, changed: () => void, ms: number) {
  let watcher: fs.FSWatcher | null = null, looker: ReturnType<typeof setInterval> | undefined, looked = ""
  const statKey = () => { try { const st = fs.statSync(at().index); return `${st.ino}:${st.mtimeMs}:${st.size}` } catch { return "" } }
  const unwatch = () => { watcher?.close(); watcher = null; clearInterval(looker) }
  const hear = () => {
    watcher?.close()
    try {
      watcher = fs.watch(at().dist, { persistent: false }, changed)
      watcher.on("error", () => { watcher?.close(); watcher = null })
    } catch { watcher = null }
  }
  function watch() {
    unwatch()
    looked = statKey()
    hear()
    looker = setInterval(() => {
      const now = statKey()
      if (now === looked) return
      looked = now
      hear()
      changed()
    }, ms)
    looker.unref?.()
  }
  return { watch, unwatch }
}

export function webBuilds(first: string, ms = 10_000) {
  let dist = first, index = path.join(dist, "index.html")
  let seen = "", built = NONE
  function read(): WebBuild {
    try {
      const st = fs.statSync(index), key = `${st.mtimeMs}:${st.size}`
      if (key !== seen) {
        const html = fs.readFileSync(index, "utf8")
        const entry = ENTRY.exec(html)?.[1]
        built = { entry: entry ? buildName(entry, IMPORT_MAP.exec(html)?.[1]) : null, stamp: stampIn(html) }
        seen = key
      }
    } catch { seen = ""; built = NONE }
    return built
  }

  const subs = new Set<(b: WebBuild) => void>()
  let told: string | null = null, settle: ReturnType<typeof setTimeout> | undefined
  const changed = () => {
    clearTimeout(settle)
    // (a build being written reads as none, or half: told once it's whole and new)
    settle = setTimeout(() => {
      const b = read()
      if (!b.entry || b.entry === told) return
      told = b.entry
      for (const f of [...subs]) try { f(b) } catch (e) { log.error("a listener of the new build failed", e) }
    }, 300)
    settle.unref?.()
  }
  const { watch, unwatch } = watchedAndLookedAt(() => ({ dist, index }), changed, ms)
  function on(fn: (b: WebBuild) => void) {
    if (!subs.size) { told = read().entry; watch() }
    subs.add(fn)
    return () => {
      subs.delete(fn)
      if (!subs.size) { unwatch(); clearTimeout(settle) }
    }
  }
  function adopt(to: string) {
    if (path.resolve(to) === dist) return
    dist = path.resolve(to); index = path.join(dist, "index.html"); seen = ""
    if (subs.size) { watch(); changed() }
  }
  return { get dist() { return dist }, read, on, adopt }
}

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
export const served = webBuilds(process.env.VAULTITE_WEB_DIST || path.join(ROOT, "web", "dist"))
