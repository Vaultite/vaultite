import { type ChildProcess, execFile } from "node:child_process"
import { promisify } from "node:util"
import { atExit } from "../exit.ts"
import { codeOf } from "../values.ts"
import { awakeClock } from "./awake.ts"

const exec = promisify(execFile)
const MINUTE = 60_000

type RunOptions = { cwd: string; env?: NodeJS.ProcessEnv; timeout?: number }
export type Exec = (cmd: string, args: string[], o: RunOptions) => Promise<string>
export class Stopped extends Error {}

const running = new Set<ChildProcess>()
export const tracked = <C extends ChildProcess>(c: C) => { running.add(c); c.once("exit", () => running.delete(c)); return c }
export function stopRuns(signal: NodeJS.Signals = "SIGTERM") {
  for (const c of running) c.kill(signal)
  return running.size
}
atExit(() => stopRuns("SIGKILL"))

function stopWithPipes(c: ChildProcess) {
  c.stdout?.destroy()
  c.stderr?.destroy()
  c.kill()
}

export const execIn: Exec = async (cmd, args, o) => {
  const awakeLimit = o.timeout ?? 30 * MINUTE
  const run = exec(cmd, args, { cwd: o.cwd, env: o.env ?? process.env, maxBuffer: 64 << 20 }), child = tracked(run.child)
  let over = false
  const clock = awakeClock(Date.now, (awake) => {
    if (over || awake < awakeLimit) return
    over = true
    stopWithPipes(child)
  }, Math.min(awakeLimit, 5000))
  try { return (await run).stdout } catch (e) {
    const x = e as { stdout?: string; stderr?: string; message: string; killed?: boolean; signal?: string | null }
    const all = `${x.stdout ?? ""}\n${x.stderr ?? ""}`.split("\n").map((l) => l.replace(/\x1b\[[0-9;]*m/g, "").trim()).filter(Boolean)
    const errors = all.filter((l) => /\berror\b|\bERR!|failed|FAIL\b/i.test(l))
    const said = (errors.length ? errors : all).slice(-3).join(" ")
    const killed = (x.killed || x.signal) && codeOf(e) !== "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"
    if (over || killed) {
      const why = over ? `timed out after ${Math.round(awakeLimit / MINUTE)} min` : `was stopped (${x.signal ?? "killed"})`
      throw new Stopped(`${why}${said ? `: ${said}` : ""}`.slice(0, 500), { cause: e })
    }
    throw new Error(said.slice(0, 500) || x.message, { cause: e })
  } finally { clock.stop() }
}
