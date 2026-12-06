import fs from "node:fs"

/** libuv's threads (its default: 4), sized from the environment at their first use: left there, every process started from here inherits it.
 *  A read iCloud holds keeps its thread: IN_FLIGHT of them at most read vault files (WORKER_READS per read worker), the rest stay free. */
export const POOL = 32, READS = 6, IN_FLIGHT = 16, WORKER_READS = 4, HELD_AFTER = 250

export async function sizePool(env: NodeJS.ProcessEnv = process.env) {
  if (env.UV_THREADPOOL_SIZE !== undefined) return
  env.UV_THREADPOOL_SIZE = String(POOL)
  await fs.promises.stat(".").catch(() => null)
  delete env.UV_THREADPOOL_SIZE
}

let prompt = 0, held = 0
const waiting: (() => void)[] = []
const room = () => prompt < READS && prompt + held < IN_FLIGHT
const next = () => waiting.shift()?.()
export async function reading<T>(read: () => Promise<T>): Promise<T> {
  while (!room()) await new Promise<void>((go) => waiting.push(go))
  prompt++
  let late = false
  const slow = setTimeout(() => { late = true; prompt--; held++; next() }, HELD_AFTER)
  try { return await read() } finally {
    clearTimeout(slow)
    if (late) held--; else prompt--
    next()
  }
}
