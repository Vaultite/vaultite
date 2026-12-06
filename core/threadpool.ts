import fs from "node:fs"

/** libuv's threads (its default: 4), sized from the environment at their first use: left there, every process started from here inherits it.
 *  A read iCloud holds keeps its thread, so only READS of them read vault files (WORKER_READS in the read worker). */
export const POOL = 16, READS = 6, WORKER_READS = 8

export async function sizePool(env: NodeJS.ProcessEnv = process.env) {
  if (env.UV_THREADPOOL_SIZE !== undefined) return
  env.UV_THREADPOOL_SIZE = String(POOL)
  await fs.promises.stat(".").catch(() => null)
  delete env.UV_THREADPOOL_SIZE
}

let busy = 0
const waiting: (() => void)[] = []
export async function reading<T>(read: () => Promise<T>): Promise<T> {
  if (busy >= READS) await new Promise<void>((go) => waiting.push(go)); else busy++
  try { return await read() } finally {
    const next = waiting.shift()
    if (next) next(); else busy--
  }
}
