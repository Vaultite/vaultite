import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { Any, VaultTest } from "./harness.ts"
import { POOL, READS, reading } from "../../../core/threadpool.ts"

export default async ($: VaultTest) => {
  const { check } = $
  let now = 0, most = 0
  const ends: (() => void)[] = []
  const all = Array.from({ length: READS * 3 }, () => reading(async () => { most = Math.max(most, ++now); await new Promise<void>((ok) => ends.push(ok)); now-- }))
  await $.sleep(20)
  const started = ends.length
  while (ends.length) { ends.shift()!(); await new Promise((r) => setImmediate(r)) }
  await Promise.all(all)
  check("threadpool: vault files are read a few at once, the rest in turn, each once", most === READS && started === READS && now === 0, { most, started, now })

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pool-")), child = path.join($.TOOLS, "test", "poolchild.ts")
  const run = (size?: string): Any => {
    const env = { ...process.env }
    if (size) env.UV_THREADPOOL_SIZE = size; else delete env.UV_THREADPOOL_SIZE
    const r = spawnSync(process.execPath, [child, fs.mkdtempSync(path.join(dir, "run-")), size ? "" : "held"], { encoding: "utf8", env, timeout: 30_000 })
    return JSON.parse(r.stdout || "{}")
  }
  try {
    const own = run(), given = run("4")
    check("threadpool: the server sizes its pool and leaves the variable out of its environment: a process it starts (a terminal, an agent) has none",
      own.env === null && own.child === "undefined" && own.read === "here\n", own)
    check("threadpool: one set by whoever started the server is theirs: kept, and passed on", given.env === "4" && given.child === "4", given)
    if (process.platform === "linux") check(`threadpool: its pool has ${POOL} threads`, own.threads - given.threads === POOL - 4, [own.threads, given.threads])
    if (process.platform !== "win32") check(`threadpool: ${READS + 1} reads a cloud-synced folder holds don't keep a note from being read`, own.meanwhile === "here\n", own)
    if (process.platform !== "win32") check(`threadpool: ${POOL * 2} held don't take the pool: other files are asked about at once, and a note's read is late, not stuck`,
      own.late === true && own.statMs < 200, own)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
