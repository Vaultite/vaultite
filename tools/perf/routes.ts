import "../test/isolate.ts"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { performance } from "node:perf_hooks"
import { z } from "zod"
import { makeVault } from "./vault.ts"
import { vaultHarness } from "../test/vault/harness.ts"

const arg = (name: string, dflt = "") => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt }
const SCALE = Number(arg("scale", "10")), RUNS = Number(arg("runs", "9")), OUT = arg("out"), COMPARE = arg("compare")

const src = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "vaultite-routes-")), "vault")
makeVault(src, SCALE)
const $ = await vaultHarness(src)
const { VAULT, vault } = $
await vault.sync()

const notes = [...vault.entries.keys()].filter((p) => p.startsWith("Notes/")).sort()
const people = [...vault.entries.keys()].filter((p) => p.startsWith("People/")).sort()
const NOTE = notes[notes.length >> 1], PERSON = people[people.length >> 1]
const stem = (p: string) => p.slice(p.lastIndexOf("/") + 1).replace(/\.md$/, "")

type Asked = { name: string; route: string; query: Record<string, string> }
const asked = (name: string, route: string, query: Record<string, string> = {}): Asked => ({ name, route, query })
const ROUTES = [
  asked("graph", "graph"),
  asked("graph local", "graph", { path: NOTE, depth: "2" }),
  asked("graph match", "graph/match", { q: JSON.stringify(["type:person", "tag:#Product"]) }),
  asked("backlinks unlinked", "backlinks/unlinked", { path: PERSON }),
  asked("links panel", "file/linked", { path: PERSON }),
  asked("search", "search", { q: "light" }),
  asked("query", "query", { q: JSON.stringify({ from: "Notes/", type: "note", sort: ["-updated"], limit: 50 }) }),
  asked("notes", "notes"),
  asked("people", "people"),
  asked("properties", "properties"),
  asked("tags", "tags"),
  asked("files", "files"),
  asked("calendar", "calendar"),
  asked("logs", "logs"),
  asked("month of daily notes", "daily-notes/month", { month: "2026-09" }),
]
const only = arg("routes") ? new Set(arg("routes").split(",")) : null
const routes = ROUTES.filter((r) => !only || only.has(r.name))
const onlyChanges = arg("changes") ? new Set(arg("changes").split(",")) : null

async function timed({ route, query }: Asked): Promise<number | null> {
  const parts = route.split("/")
  const synced = vault.synced
  vault.synced = () => Promise.resolve(false)
  const t0 = performance.now()
  const res = await $.app.run("GET", parts, query, {})
  const ms = performance.now() - t0
  vault.synced = synced
  return res.status === 200 ? ms : null
}

let n = 0, moved = notes[3]
const file = (rel: string) => path.join(VAULT, rel)
const fresh = () => fs.writeFileSync(file(`Notes/Bench new ${n++}.md`), `About [[${stem(PERSON)}]] and [[${stem(NOTE)}]].\n`)
const removed = () => fs.rmSync(file(`Notes/Bench new ${--n}.md`))
type Change = { name: string; make: () => void; before?: () => void; after?: () => void }
const CHANGES: Change[] = [
  { name: "nothing changed", make: () => {} },
  { name: "a note's text edited", make: () => fs.appendFileSync(file(NOTE), `\nOne more line ${n++}.\n`) },
  { name: "a link added to a note", make: () => fs.appendFileSync(file(NOTE), `\nSee [[${stem(people[n++ % people.length])}]].\n`) },
  { name: "a new note", make: fresh, after: removed },
  { name: "a note removed", make: removed, before: fresh },
  { name: "a note renamed", make: () => { const to = `Notes/Bench moved ${n++}.md`; fs.renameSync(file(moved), file(to)); moved = to } },
].filter((c) => !onlyChanges || onlyChanges.has(c.name))

const median = (xs: number[]) => +[...xs].sort((a, b) => a - b)[xs.length >> 1].toFixed(2)
const result: Record<string, Record<string, number>> = {}
async function settle(make: (() => void) | undefined, r: Asked) {
  if (!make) return
  make()
  await vault.sync()
  await timed(r)
}
for (const r of routes) await timed(r)
for (const change of CHANGES) {
  for (const r of routes) {
    const ms: number[] = []
    for (let i = 0; i < RUNS; i++) {
      await settle(change.before, r)
      change.make()
      await vault.sync()
      const t = await timed(r)
      if (t === null) break
      ms.push(t)
      await settle(change.after, r)
    }
    if (ms.length) (result[r.name] ??= {})[change.name] = median(ms)
  }
}

const Result = z.record(z.string(), z.record(z.string(), z.number()))
const before = COMPARE ? Result.parse(JSON.parse(fs.readFileSync(COMPARE, "utf8"))) : null
const changes = CHANGES.map((c) => c.name)
console.log(`${vault.entries.size} notes, median of ${RUNS} (ms${before ? ", before > after" : ""})`)
console.log(["route".padEnd(20), ...changes.map((c) => c.padStart(24))].join(""))
for (const [name, row] of Object.entries(result)) {
  console.log([name.padEnd(20), ...changes.map((c) => (before?.[name]?.[c] !== undefined ? `${before[name][c]} > ${row[c]}` : String(row[c] ?? "")).padStart(24))].join(""))
}
if (OUT) fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n")
process.exit(0)
