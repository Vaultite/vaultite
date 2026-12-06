import fs from "node:fs"
import path from "node:path"
import { z } from "zod"
import { COPY } from "./precompressed.ts"
import { codeOf } from "./values.ts"

export const KEEP_DAYS = 3
const DAY = 86_400_000
const SEEN = "seen.json", SERVING = "serving.json"
const VITE_CONTENT_HASHED_NAME = /^[\w.~-]+-[\w-]{8}\.[a-z0-9]+$/i
const LastServed = z.record(z.string(), z.number()).catch({})
const Serving = z.array(z.string()).catch([])
type Seen = z.infer<typeof LastServed>

function readSeen(dir: string): Seen {
  try { return LastServed.parse(JSON.parse(fs.readFileSync(path.join(dir, SEEN), "utf8"))) } catch { return {} }
}

async function keepOne(from: string, to: string) {
  try { await fs.promises.link(from, to) } catch (e) {
    if (codeOf(e) === "EEXIST") return
    await fs.promises.copyFile(from, to, fs.constants.COPYFILE_FICLONE)
  }
}

const assetOf = (name: string) => name.replace(COPY, "")

export async function keepAssets(dist: string, dir: string, now = Date.now()) {
  let names: string[]
  try { names = (await fs.promises.readdir(path.join(dist, "assets"))).filter((n) => VITE_CONTENT_HASHED_NAME.test(assetOf(n))) } catch { return }
  await fs.promises.mkdir(dir, { recursive: true })
  const seen = readSeen(dir), have = new Set(await fs.promises.readdir(dir))
  servedUntil(dir, seen, now)
  for (const n of names) {
    const copy = COPY.test(n)
    if (!copy) seen[n] = now
    if (!have.has(n)) await keepOne(path.join(dist, "assets", n), path.join(dir, n)).catch(() => { if (!copy) delete seen[n] })
  }
  for (const n of have) {
    if (n === SEEN || n === SERVING || n.endsWith(".tmp")) continue
    const asset = assetOf(n)
    if (!(asset in seen) || now - seen[asset] > KEEP_DAYS * DAY) await fs.promises.rm(path.join(dir, n), { force: true })
  }
  for (const n of Object.keys(seen)) if (now - seen[n] > KEEP_DAYS * DAY) delete seen[n]
  await writeJson(path.join(dir, SEEN), seen)
  await writeJson(path.join(dir, SERVING), names.filter((n) => !COPY.test(n)))
}

function servedUntil(dir: string, seen: Seen, now: number) {
  let serving: string[]
  try { serving = Serving.parse(JSON.parse(fs.readFileSync(path.join(dir, SERVING), "utf8"))) } catch { return }
  for (const n of serving) if (n in seen) seen[n] = now
}

async function writeJson(file: string, value: Seen | string[]) {
  const tmp = `${file}.${process.pid}.tmp`
  await fs.promises.writeFile(tmp, JSON.stringify(value))
  await fs.promises.rename(tmp, file)
}

export function keptAsset(dir: string, name: string): { file: string; st: fs.Stats } | null {
  if (!VITE_CONTENT_HASHED_NAME.test(name)) return null
  const file = path.join(dir, name)
  try {
    const st = fs.statSync(file)
    return st.isFile() ? { file, st } : null
  } catch { return null }
}
