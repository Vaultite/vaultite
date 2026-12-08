import { execFile } from "node:child_process"
import path from "node:path"
import { promisify } from "node:util"
import { messageOf } from "../values.ts"

const exec = promisify(execFile)

import type { CiState } from "../contracts/version.ts"
export type CiResult = { ok: boolean | null; why: string; state?: CiState; elsewhere?: string[] }
export type Ci = (repo: string, sha: string, o?: { superseded?: boolean }) => Promise<CiResult>
export type CiRun = { id?: number; path?: string; event?: string; status?: string; conclusion?: string | null; head_sha?: string; head_branch?: string | null; run_attempt?: number }

export const CI_WORKFLOW = ".github/workflows/ci.yml"
export type CiJob = { name: string; status?: string; conclusion?: string | null }

export type Gate = { label: string; job: (name: string) => boolean }
const FAMILY: Partial<Record<NodeJS.Platform, [string, string]>> = { darwin: ["macos", "macOS"], linux: ["ubuntu", "Linux"], win32: ["windows", "Windows"] }
export function osGate(platform: NodeJS.Platform = process.platform): Gate | null {
  const f = FAMILY[platform]
  return f ? { label: `${f[1]} tests`, job: (name) => name.startsWith(`test (${f[0]}`) } : null
}

export const TRY_PREFIX = "try/"

export const githubRepo = (url: string) => /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url.trim())?.[1] ?? null

export type RunGh = (args: string[], timeout: number) => Promise<{ stdout: string }>
// (a branch's 100 runs are over 1 MB: execFile's default buffer failed every list through gh)
const runGh: RunGh = (args, timeout) => exec("gh", args, { timeout, maxBuffer: 64 * 1024 * 1024 })

function ghUnusable(e: unknown): boolean {
  const err = e as { code?: unknown; stderr?: unknown }
  if (err?.code === "ENOENT") return true
  return /gh auth login|not logged in|GH_TOKEN|HTTP 401|Bad credentials/i.test(String(err?.stderr ?? ""))
}

function ghWhy(e: unknown, timeout: number): string {
  const err = e as { killed?: boolean; signal?: string | null; stderr?: unknown; message?: string }
  if (err?.killed || err?.signal) return `GitHub didn't answer about CI (gh got no answer in ${Math.round(timeout / 1000)} s)`
  const status = /HTTP (\d{3})/.exec(String(err?.stderr ?? ""))?.[1]
  if (status) return `GitHub answered ${status} about CI`
  return `GitHub didn't answer about CI (gh: ${String(err?.stderr ?? "").trim().split("\n")[0] || err?.message || "failed"})`
}

export const LOGIN_RECHECK = 10 * 60_000
export const SIGNED_IN = ["api", "user", "--jq", ".login"]

export function githubClient(o: { gh?: RunGh; fetch?: typeof fetch; now?: () => number } = {}) {
  const gh = o.gh ?? runGh, get = o.fetch ?? fetch, now = o.now ?? Date.now
  let state: { signedIn: boolean | null; at: number } = { signedIn: null, at: -Infinity }
  let asking: Promise<boolean | null> | null = null
  const set = (signedIn: boolean | null) => { state = { signedIn, at: now() }; return signedIn }
  const login = (): Promise<boolean | null> => {
    if (state.signedIn === true || now() - state.at < LOGIN_RECHECK) return Promise.resolve(state.signedIn)
    return asking ??= gh(SIGNED_IN, 15_000)
      .then(() => set(true), (e) => set(ghUnusable(e) || typeof (e as { code?: unknown })?.code === "number" ? false : state.signedIn))
      .finally(() => { asking = null })
  }
  async function api<T>(path: string, timeout = 30_000): Promise<T | string> {
    if (await login()) {
      try {
        const body = JSON.parse((await gh(["api", path], timeout)).stdout) as T
        set(true)
        return body
      } catch (e) {
        if (!ghUnusable(e)) return e instanceof SyntaxError ? "GitHub's answer about CI wasn't JSON" : ghWhy(e, timeout)
        set(false)
      }
    }
    try {
      const r = await get(`https://api.github.com/${path}`, { headers: { accept: "application/vnd.github+json", "user-agent": "vaultite" }, signal: AbortSignal.timeout(timeout) })
      return r.ok ? await r.json() as T : `GitHub answered ${r.status} about CI`
    } catch (e) {
      return `GitHub didn't answer about CI (${messageOf(e)})`
    }
  }
  return { api, login, signedIn: () => state.signedIn }
}

const github = githubClient()
export const githubApi = <T>(api: string, timeout?: number) => github.api<T>(api, timeout)

/** GitHub's API allows 60 calls an hour without a login, per address, shared by every machine behind it: the updates
 *  ask at most this many in any hour, whatever the looks or check-nows (two hosts on one network still leave a third). */
export const CI_CALLS_PER_HOUR = 20
/** Signed in, GitHub allows 5000 an hour per account (every gh on it, every machine): the updates take a small share. */
export const CI_CALLS_SIGNED_IN = 300
const HOUR = 3_600_000

export const ciCallsPerHour = (viaGh: boolean | null = github.signedIn()) => viaGh ? CI_CALLS_SIGNED_IN : CI_CALLS_PER_HOUR

export function callBudget(limit: number | (() => number) = CI_CALLS_PER_HOUR, now = Date.now) {
  const at: number[] = [], max = typeof limit === "number" ? () => limit : limit
  return {
    max,
    take() {
      while (at.length && now() - at[0] >= HOUR) at.shift()
      if (at.length >= max()) return false
      at.push(now())
      return true
    },
    used: () => at.filter((t) => now() - t < HOUR).length,
  }
}
type CallBudget = ReturnType<typeof callBudget>
const hourly = callBudget(() => ciCallsPerHour())

const LIST_FOR = 15_000
export const redRecheck = (budget: CallBudget) => Math.max(LIST_FOR, (2 * HOUR) / budget.max())
const sameRuns = (a: CiRun[], b: CiRun[]) => a.length === b.length && a.every((r, i) => r.id === b[i].id && r.run_attempt === b[i].run_attempt && r.status === b[i].status && r.conclusion === b[i].conclusion)

export function githubCi(branch: string, get: (api: string) => Promise<unknown> = githubApi, o: { budget?: CallBudget; now?: () => number; gate?: Gate | null; login?: () => Promise<unknown> } = {}): Ci {
  const budget = o.budget ?? hourly, now = o.now ?? Date.now, gate = o.gate === undefined ? osGate() : o.gate, login = o.login ?? (get === githubApi ? github.login : null)
  const ask = async <T>(api: string) => {
    await login?.()
    return (budget.take() ? get(api) : `GitHub's API was asked ${budget.max()} times this hour, the most the updates ask: CI is asked again later`) as T | string
  }
  const runsOf = (body: { workflow_runs?: CiRun[] } | string) => typeof body === "string" ? body : body.workflow_runs ?? []
  const known = new Map<string, { r: CiResult; at: number }>(), seen = new Map<string, CiRun[]>(), ended = new Map<string, CiJob[]>()
  let list: { at: number; runs: Promise<CiRun[] | string> } | null = null
  return async (repo, sha, { superseded = false } = {}) => {
    const k = known.get(sha)
    if (k && (k.r.ok === true || (k.r.ok === false && now() - k.at < redRecheck(budget)))) return k.r
    const was = k ? seen.get(sha) : undefined
    if (was) seen.delete(sha)
    let runs = gate && !seen.get(sha)?.some((r) => waiting(r) || r.status === "completed" || ended.has(attemptOf(r))) ? seen.get(sha) : undefined
    if (!runs?.length) {
      if (!list || now() - list.at >= LIST_FOR) list = { at: now(), runs: ask<{ workflow_runs?: CiRun[] }>(`repos/${repo}/actions/workflows/${path.basename(CI_WORKFLOW)}/runs?branch=${branch}&per_page=100`).then(runsOf) }
      const all = await list.runs
      if (typeof all === "string") return { ok: null, why: all }
      runs = all.filter((r) => r.head_sha === sha)
      if (!runs.length && !seen.has(sha) && !superseded) {
        const theirs = runsOf(await ask<{ workflow_runs?: CiRun[] }>(`repos/${repo}/actions/runs?head_sha=${sha}&per_page=50`))
        if (typeof theirs === "string") return { ok: null, why: theirs }
        runs = theirs
      }
      seen.set(sha, runs = ours(runs))
    }
    if (k && was && sameRuns(runs, was)) return (k.at = now(), k.r)
    if (k) { known.delete(sha); for (const r of was ?? []) ended.delete(attemptOf(r)) }
    const jobs = new Map<number, CiJob[] | string>()
    for (const run of runs) {
      if (!run.id || !needsJobs(run, gate)) continue
      const done = ended.get(attemptOf(run))
      if (done) { jobs.set(run.id, done); continue }
      const got = await ask<{ jobs?: CiJob[] }>(`repos/${repo}/actions/runs/${run.id}/jobs?per_page=50`)
      const js = typeof got === "string" ? got : got.jobs ?? []
      jobs.set(run.id, js)
      if (typeof js !== "string" && js.length && js.every((j) => j.status === "completed")) ended.set(attemptOf(run), js)
      if (typeof js !== "string" && verdictOf(run, js, gate).state === "passed") break
    }
    const r = ciOf(runs, { gate, jobs: (run) => (run.id ? jobs.get(run.id) ?? ended.get(attemptOf(run)) : undefined) })
    if (r.ok !== null) known.set(sha, { r, at: now() })
    if (known.size + seen.size + ended.size > 1500) { known.clear(); seen.clear(); ended.clear() }
    return r
  }
}

const attemptOf = (run: CiRun) => `${run.id}:${run.run_attempt ?? 1}`
const ours = (runs: CiRun[]) => runs.filter((r) => (r.path ?? "").startsWith(CI_WORKFLOW) && (r.event === "push" || r.event === "schedule") && !r.head_branch?.startsWith(TRY_PREFIX))

const WAITING = new Set(["queued", "pending", "waiting", "requested"])
const waiting = (run: CiRun) => WAITING.has(run.status ?? "")
const needsJobs = (run: CiRun, gate: Gate | null) => !(run.status === "completed" && run.conclusion === "success") && !waiting(run) && (!!gate || run.status === "completed")

const RED = new Set(["failure", "timed_out", "startup_failure"])
type RunVerdict = { state: CiState | "unknown"; why?: string; elsewhere: string[] }
function verdictOf(run: CiRun, jobs: CiJob[] | string | undefined, gate: Gate | null): RunVerdict {
  if (run.status === "completed" && run.conclusion === "success") return { state: "passed", elsewhere: [] }
  if (typeof jobs === "string" && gate) return { state: "unknown", why: jobs, elsewhere: [] }
  if (jobs === undefined || typeof jobs === "string" || !jobs.length) {
    if (run.status !== "completed") return { state: "running", elsewhere: [] }
    if (!gate) return { state: run.conclusion === "cancelled" ? "cancelled" : "failed", elsewhere: [] }
    return { state: "unknown", why: "GitHub didn't say which of its jobs failed", elsewhere: [] }
  }
  const mine = gate ? jobs.filter((j) => gate.job(j.name)) : jobs
  const elsewhere = jobs.filter((j) => !mine.includes(j) && j.status === "completed" && RED.has(j.conclusion ?? "")).map((j) => j.name)
  if (!mine.length) return { state: run.status === "completed" ? "none" : "running", elsewhere }
  if (mine.some((j) => j.status === "completed" && RED.has(j.conclusion ?? ""))) return { state: "failed", elsewhere }
  if (mine.some((j) => j.status !== "completed")) return { state: "running", elsewhere }
  if (mine.every((j) => j.conclusion === "success" || j.conclusion === "skipped") && mine.some((j) => j.conclusion === "success")) return { state: "passed", elsewhere }
  return { state: mine.every((j) => j.conclusion === "cancelled") ? "cancelled" : "failed", elsewhere }
}

export function ciOf(runs: CiRun[], o: { gate?: Gate | null; jobs?: (run: CiRun) => CiJob[] | string | undefined } = {}): CiResult {
  const gate = o.gate ?? null, what = gate ? `CI's ${gate.label}` : "CI"
  const vs = ours(runs).map((r) => verdictOf(r, o.jobs?.(r), gate))
  const pass = vs.find((v) => v.state === "passed")
  if (pass) return { ok: true, why: `${what} passed`, state: "passed", ...(pass.elsewhere.length ? { elsewhere: pass.elsewhere } : {}) }
  const elsewhere = [...new Set(vs.flatMap((v) => v.elsewhere))], more = elsewhere.length ? { elsewhere } : {}
  if (!vs.length || vs.every((v) => v.state === "none")) return { ok: null, why: `${what} hasn't run on it yet`, state: "none" }
  if (vs.some((v) => v.state === "running")) return { ok: null, why: `${what} ${gate ? "are" : "is"} running on it`, state: "running", ...more }
  const unknown = vs.find((v) => v.state === "unknown")
  if (unknown) return { ok: null, why: unknown.why ?? "GitHub didn't say", ...more }
  if (vs.every((v) => v.state === "cancelled")) return { ok: null, why: "CI's run on it was cancelled", state: "cancelled" }
  return { ok: false, why: `${what} failed on it`, state: "failed", ...more }
}
