// main's gate's launch budget (maingate.sh <from> <to>): the web app's too when the push reaches it, built unless verify passed on these files.
import { spawnSync } from "node:child_process"
import path from "node:path"
import { gitEnv } from "../core/gitenv.ts"
import { diskTree, graphOf } from "../core/update/closure.ts"
import { filesState, passes } from "./verify_passed.ts"
export const BUDGET_STAGE_AND_KEPT_PASS = ["node", "tools/perf/startup.ts"]
const SIZES_REST_ON = /^(package(-lock)?\.json|tools\/perf\/startup\.(json|ts))$/

export type Budget = {
  reaches: (files: string[]) => boolean
  passed: () => boolean
  build: () => boolean
  check: (web: boolean) => { ok: boolean; fails: string[] }
  keep: () => void
  say: (line: string) => void
}
export function gateBudget(files: string[] | null, b: Budget): boolean {
  const web = files === null || files.some((f) => SIZES_REST_ON.test(f)) || b.reaches(files)
  if (!web || b.passed()) return told(b.check(false), b)
  b.say("main's gate: building the web app for its launch budget (about 20 s; npm run verify on these files first, and it's kept)")
  if (!b.build()) { b.say("main's gate: the web app doesn't build (npm run build)"); return false }
  const ok = told(b.check(true), b)
  if (ok) b.keep()
  return ok
}
function told(r: { ok: boolean; fails: string[] }, b: Budget) {
  for (const line of r.fails) b.say(line)
  return r.ok
}

if (import.meta.main) {
  const ROOT = path.resolve(import.meta.dirname, "..")
  const [from, to] = process.argv.slice(2)
  const node = (...args: string[]) => spawnSync(process.execPath, args, { cwd: ROOT, encoding: "utf8" })
  const diff = spawnSync("git", ["diff", "--name-only", from, to], { cwd: ROOT, encoding: "utf8", env: gitEnv() })
  const state = filesState(ROOT), kept = passes(ROOT), t0 = Date.now()
  const ok = gateBudget(diff.status === 0 ? diff.stdout.split("\n").filter(Boolean) : null, {
    reaches: (files) => !!graphOf(diskTree(ROOT)).hit("web", files),
    passed: () => !!state && kept.passedAt(state, BUDGET_STAGE_AND_KEPT_PASS) !== null,
    build: () => node("node_modules/vite/bin/vite.js", "build", "--logLevel", "error").status === 0,
    check: (web) => {
      const r = node(...BUDGET_STAGE_AND_KEPT_PASS.slice(1), ...(web ? [] : ["--main"]))
      return { ok: r.status === 0, fails: r.stdout.split("\n").filter((l) => l.startsWith("FAIL")) }
    },
    keep: () => { if (state && filesState(ROOT) === state) kept.pass(state, BUDGET_STAGE_AND_KEPT_PASS, (Date.now() - t0) / 1000) },
    say: (line) => console.error(line),
  })
  process.exit(ok ? 0 : 1)
}
