import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { POOL, READS, sizePool } from "../../core/threadpool.ts"

await sizePool()
const { readSoon } = await import("../../core/vault.ts")
const dir = process.argv[2], real = path.join(dir, "real.md")
fs.writeFileSync(real, "here\n")
const env = process.env.UV_THREADPOOL_SIZE ?? null, read = (await readSoon(real))?.toString() ?? null
const child = execFileSync(process.execPath, ["-e", "process.stdout.write(String(process.env.UV_THREADPOOL_SIZE))"], { encoding: "utf8" })
const threads = process.platform === "linux" ? fs.readdirSync("/proc/self/task").length : 0
let statMs = 0, late = false, meanwhile: string | null = null
if (process.platform !== "win32" && process.argv[3] === "held") {
  const held = Array.from({ length: POOL * 2 }, (_, i) => path.join(dir, `held-${i}`))
  for (const p of held) execFileSync("mkfifo", [p])
  const some = held.slice(0, READS + 1).map((p) => readSoon(p, 300))
  meanwhile = (await readSoon(real))?.toString() ?? null
  const reads = [...some, ...held.slice(READS + 1).map((p) => readSoon(p, 300))]
  await Promise.all(reads)
  const t0 = performance.now()
  await fs.promises.stat(dir)
  statMs = Math.round(performance.now() - t0)
  late = (await Promise.all([...reads, readSoon(real, 300)])).every((b) => b === null)
}
const endNowAsHeldReadsKeepAPlainExitWaiting = () => process.kill(process.pid, "SIGKILL")
process.stdout.write(JSON.stringify({ env, read, child, threads, statMs, late, meanwhile }), endNowAsHeldReadsKeepAPlainExitWaiting)
