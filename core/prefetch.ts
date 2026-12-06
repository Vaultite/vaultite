import module from "node:module"
import path from "node:path"
import { Worker } from "node:worker_threads"

const READS_AT_ONCE_OVERLAPPING_DEFENDERS_FIRST_SCANS = 32
const READER_JS = `
const { workerData: w } = process.getBuiltinModule("node:worker_threads"), fs = process.getBuiltinModule("node:fs"), path = process.getBuiltinModule("node:path")
const walk = (dir, files, every) => {
  let names
  try { names = fs.readdirSync(dir, { withFileTypes: true }) } catch { return files }
  for (const d of names) {
    const p = path.join(dir, d.name)
    if (d.isDirectory()) { if (!/^(\\.|test|docs)/.test(d.name)) walk(p, files, every) } else if (every || (/\\.(ts|js|mjs|cjs|json)$/.test(d.name) && !d.name.endsWith(".d.ts"))) files.push(p)
  }
  return files
}
const caches = () => { try { return fs.readdirSync(w.cache).filter((n) => n.startsWith(w.thisNodesFolder)).map((n) => walk(path.join(w.cache, n), [], true)) } catch { return [] } }
const lists = [...(w.cache ? caches() : []), ...w.dirs.map((d) => walk(d, [], false))]
const files = []
for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) files.push(l[i])
let next = 0
const lane = () => { if (next < files.length) fs.readFile(files[next++], lane) }
for (let i = 0; i < ${READS_AT_ONCE_OVERLAPPING_DEFENDERS_FIRST_SCANS}; i++) lane()
`
const SERVER = ["core", "plugins/core", "node_modules/zod", "node_modules/yaml/dist", "node_modules/ws/lib", "node_modules/marked/lib",
  "node_modules/lib0", "node_modules/yjs/dist", "node_modules/y-protocols", "node_modules/@noble/hashes", "node_modules/ical.js/dist"]

export function prefetchCode(root: string, also: string[] = []) {
  const cache = module.getCompileCacheDir?.(), thisNodesFolder = `v${process.versions.node}-${process.arch}-`
  new Worker(READER_JS, { eval: true, workerData: { dirs: [...SERVER, ...also].map((d) => path.join(root, d)), cache, thisNodesFolder } }).unref()
}
