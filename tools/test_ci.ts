// What keeps main green across OSes: the OS-sensitive rule (osrisk.ts), main's red notice (mainci.ts), the try run's
// verdict and record (try.ts) and verify's passes (verify_passed.ts), on made-up runs and scratch repositories. No network. In npm test.
import { check, exit, section, summary, tempDir } from "./test/lib.ts"
import { spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { gitEnv } from "../core/gitenv.ts"
import { alsoTry, describe, osRisk, parseDiff } from "./osrisk.ts"
import { filesState, passes, workTree } from "./verify_passed.ts"
import { gateBudget, type Budget } from "./maingate_budget.ts"
import { failuresOf, mainRed, nightlyRed, notice, redStreaks, type Api, type Run } from "./mainci.ts"
import { ATTEMPT_MIN, checkPush, judge, loadTry, riskKey, startTry, sweep, tried, waitTry } from "./try.ts"
import { AWAY_MS, MACHINE_REF, STEPS, machinesOff, parseJob, patient, unfit, type Machine, type Os, type Part } from "./try_machines.ts"
import { room, vmStatFree } from "./verify_room.ts"
import { queued } from "./qa_slots.ts"
import { read as readTransfer, render } from "./perf/transfer_report.ts"
const t0 = Date.now()

section("osrisk")
const whys = (file: string, ...added: string[]) => osRisk([{ file, added }]).map((r) => r.why)
check("a path built in the server is OS-sensitive", whys("core/files.ts", "const p = path.resolve(dir, name)").includes("builds or compares paths"))
check("a process started is", whys("plugins/core/terminal/plugin.ts", "const child = spawn(shell, args)").includes("starts or stops a process"))
check("a tool run by name is", whys("core/agents.ts", 'execFileSync("which", ["git"])').includes("runs a tool one OS lacks"))
check("file times are", whys("core/live.ts", "if (st.mtimeMs > seen) changed.push(f)").includes("file system behaviour (modes, links, renames, watching, file times)"))
check("a regex's exec isn't a process", whys("core/links.ts", "const m = re.exec(text)").length === 0)
check("ordinary lines aren't", whys("core/links.ts", "const total = items.length + 1", "return { ok: true }").length === 0)
check("the browser's code isn't (no OS APIs there)", whys("web/src/core/paths.ts", "const p = path.resolve(a)").length === 0 && whys("web/qa/tabs.mjs", "spawn(x)").length === 0)
check("prose isn't", whys("CHANGELOG.md", "- spawn(x) path.resolve") .length === 0 && whys("core/docs/app.md", "spawn(") .length === 0)
check("the CLI's shims, CI and the packages are, whatever their lines", whys("bin/vau.cmd")[0] === "the CLI's shims" && whys(".github/workflows/ci.yml")[0] === "CI itself" && whys("package.json")[0] === "the packages (native builds, scripts)")
check("the native helpers are, their Swift too (CI's macOS has an older Xcode)", whys("electron/voice.swift")[0] === "the native helpers" && whys("tools/build_helpers.ts")[0] === "the native helpers")
check("how tests start is", whys("tools/test/lib.ts")[0] === "how tests and the app's runs start" && whys("core/runtime.ts")[0] === "how tests and the app's runs start")
const many = osRisk(["a", "b", "c", "d"].map((n) => ({ file: `core/${n}.ts`, added: ["path.relative(x, y)"] })))
check("described by reason, a few files each", describe(many) === "builds or compares paths (core/a.ts, core/b.ts, core/c.ts and 1 more)", describe(many))
check("what windows.yml's surfaces exercises is OS-sensitive whatever its lines, and its try runs surfaces too; elsewhere not",
  whys("electron/setup.ts", "const a = 1")[0] === "what vau, Set up, the service and the installer do on Windows" && alsoTry(osRisk([{ file: "electron/setup.ts", added: [] }, { file: "core/x.ts", added: ["path.resolve(a)"] }])).join() === "surfaces"
  && alsoTry(osRisk([{ file: "bin/vau.cmd", added: [] }])).join() === "surfaces" && alsoTry(osRisk([{ file: "core/x.ts", added: ["path.resolve(a)"] }])).length === 0)
const diff = ["diff --git a/core/x.ts b/core/x.ts", "--- a/core/x.ts", "+++ b/core/x.ts", "@@ -1 +1 @@", "-old", "+const p = path.resolve(a)",
  "diff --git a/web/src/y.tsx b/web/src/y.tsx", "+++ b/web/src/y.tsx", "+spawn()"].join("\n")
const parsed = parseDiff(diff)
check("a diff's files and their added lines", parsed.length === 2 && parsed[0].file === "core/x.ts" && parsed[0].added.join() === "const p = path.resolve(a)" && osRisk(parsed).length === 1, parsed)

section("mainci")
const run = (id: number, conclusion: string | null, o: Partial<Run> = {}): Run => ({ id, path: ".github/workflows/ci.yml", event: "push", head_branch: "main", status: conclusion ? "completed" : "in_progress",
  conclusion, head_sha: `${id}`.padStart(40, "0"), created_at: `2026-11-05T${String(id).padStart(2, "0")}:00:00Z`, html_url: `https://github.com/x/runs/${id}`, head_commit: { message: `feat(x): change ${id}\n\nbody` }, ...o })
const job = (id: number, name: string, conclusion: string) => ({ id, name, conclusion, steps: [{ name: "Run npm test", conclusion }] })
const failed = (title: string, message: string) => ({ annotation_level: "failure", title, message })
const fs1 = failuresOf(job(1, "test (windows-2025)", "failure"), [failed("test_vault.ts", "live: walks  -> 2"), { annotation_level: "failure", message: "Process completed with exit code 1." }, { annotation_level: "warning", title: "x", message: "Node 20" }])
check("a job's failures are its tests, without what they got", fs1.length === 1 && fs1[0].test === "test_vault.ts: live: walks", fs1)
check("a job failing outside its tests names the step", failuresOf(job(2, "demo", "failure"), [])[0].test === "step: Run npm test")
check("main green: no streak", redStreaks([run(3, "success"), run(2, "failure")]).length === 0)
const st = redStreaks([run(5, null), run(4, "failure"), run(3, "cancelled"), run(2, "failure"), run(1, "success"), run(9, "failure", { head_branch: "try/abc" })])
check("main red: the streak back to its last green run, cancelled and running runs aside, try runs not main's", st.length === 1 && st[0].streak.map((r) => r.id).join() === "4,2" && st[0].green, st)

/** A made-up GitHub: runs 1 (green) to 4, run 4 and 3 failing the same test, run 2 another; 6 pushes since run 3. */
function github(o: { runs?: Run[]; fail?: boolean } = {}) {
  const asked: string[] = []
  const runs = o.runs ?? [run(4, "failure"), run(3, "failure"), run(2, "failure"), run(1, "success")]
  const tests: Record<number, string> = { 4: "share: links (12 ms)  -> 403", 3: "share: links (15 ms)  -> 403", 2: "kept: written" }
  const api: Api = async <T>(p: string) => {
    asked.push(p)
    if (o.fail) return "GitHub answered 503 about CI"
    if (p.includes("/actions/runs?")) return { workflow_runs: runs } as T
    if (p.includes("/workflows/ci.yml/runs?")) return { total_count: 6 } as T
    const r = /runs\/(\d+)\/jobs/.exec(p)?.[1]
    if (r) return { jobs: [job(Number(r) * 10, "test (windows-2025)", "failure"), job(Number(r) * 10 + 1, "test (ubuntu-24.04)", "success")] } as T
    const j = /check-runs\/(\d+)\/annotations/.exec(p)?.[1]
    if (j) return [failed("test_vault.ts", tests[Number(j) / 10])] as T
    return "not found"
  }
  return { api, asked }
}
const g = github()
const reds = await mainRed(g.api)
const r0 = typeof reds === "string" ? null : reds[0]
check("red since the oldest run failing the same test (numbers in its name aside), and the pushes since", r0?.since.id === 3 && r0.sure && r0.onTop === 6 && r0.failures.length === 1, reds)
const said = notice(typeof reds === "string" ? [] : reds)
check("the notice: the job, the test, since which commit, pushes on top, the run", /test \(windows-2025\): test_vault\.ts: share: links \(12 ms\)/.test(said) && said.includes("red since 000000000 feat(x): change 3 (6 pushes on top)") && said.includes("https://github.com/x/runs/4"), said)
check("a green job isn't asked about", !g.asked.some((p) => p.includes("check-runs/41/")), g.asked)
const cache = new Map<number, import("./mainci.ts").Failure[]>()
const short = await mainRed(github().api, { walk: 0, cache })
check("a streak longer than it asks about says so", typeof short !== "string" && short[0].since.id === 4 && !short[0].sure && /red since at least .* \(at least 6 pushes on top\)/.test(notice(short)), short)
const again = github()
await mainRed(again.api, { cache, walk: 3 })
check("a finished run's failures are asked once", !again.asked.some((p) => p.includes("runs/4/jobs")), again.asked)
check("GitHub not answering: no notice", typeof await mainRed(github({ fail: true }).api) === "string")
const nightlyApi = (conclusion: string): Api => async <T>(p: string) => {
  if (p.includes("event=schedule")) return { workflow_runs: [run(9, null, { event: "schedule" }), run(8, conclusion, { event: "schedule", created_at: "2026-11-09T05:17:00Z" })] } as T
  if (p.includes("runs/8/jobs")) return { jobs: [job(80, "qa", "failure"), job(81, "test (macos-15)", "success")] } as T
  if (p.includes("check-runs/80/")) return [failed("qa counts", "budget: 41 requests, at most 30"), failed("qa requests", "a second fetch of the tree")] as T
  return "not found"
}
const night = await nightlyRed(nightlyApi("failure"))
const told = notice([], 3, typeof night === "string" ? null : night)
check("the nightly red: its date, the job and its scripts, said even when the pushes are green", /^main is red on its nightly run/.test(told) && told.includes("Nightly (11-09) red: qa: qa counts: budget: 41 requests, at most 30; qa requests: a second fetch of the tree") && told.includes("runs/8"), told)
check("the nightly green, or still running: nothing", await nightlyRed(nightlyApi("success")) === null)
check("main green: nothing said", notice([]) === "" && (await mainRed(github({ runs: [run(2, "success"), run(1, "failure")] }).api) as unknown[]).length === 0)

section("try")
const jobs = [job(1, "test (ubuntu-24.04)", "success"), job(2, "test (windows-2025)", "failure"), job(3, "demo", "skipped")]
const mine = [{ job: "test (windows-2025)", test: "test_vault.ts: live: walks" }]
check("a job failing on its own is the change's", !judge(jobs, mine, []).ok && judge(jobs, mine, []).rows.find((r) => r.job === "test (windows-2025)")?.state === "FAIL")
const asMain = judge(jobs, mine, [{ job: "test (windows-2025)", test: "test_vault.ts: live: walks" }])
check("failing only as main does isn't, and a skipped job isn't counted", asMain.ok && asMain.rows.length === 2 && asMain.rows[1].state === "main's", asMain)
check("a failure main has on another OS is still the change's", !judge(jobs, mine, [{ job: "test (macos-15)", test: "test_vault.ts: live: walks" }]).ok)
check("main's failure in the same OS's other part (or a machine's run of it) is main's, not the change's",
  judge([job(4, "test (ubuntu-24.04, rest)", "failure")], [{ job: "test (ubuntu-24.04, rest)", test: "test_vault.ts: live: walks" }], [{ job: "test (ubuntu-24.04)", test: "test_vault.ts: live: walks" }]).ok)
check("a job that failed with nothing said (cancelled, timed out) is a failure", !judge([job(2, "test (windows-2025)", "cancelled")], [], []).ok)

// A scratch repository: main, a branch with an OS-sensitive change, main moving on, the branch rebased.
const repo = tempDir("tryrepo-")
const git = (...a: string[]) => spawnSync("git", ["-c", "user.name=Alice Park", "-c", "user.email=alice@example.com", "-c", "commit.gpgsign=false", ...a], { cwd: repo, encoding: "utf8", env: gitEnv() }).stdout.trim()
const write = (f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), text) }
git("init", "-q", "-b", "main")
write("core/files.ts", "export const a = 1\n"); write("README.md", "# Lighthouse\n"); git("add", "-A"); git("commit", "-qm", "base")
const base = git("rev-parse", "HEAD")
git("checkout", "-qb", "change")
write("core/files.ts", "export const a = 1\nexport const p = (d: string) => path.resolve(d, 'x')\n"); write("CHANGELOG.md", "- a change\n"); git("add", "-A"); git("commit", "-qm", "change")
const before = riskKey(repo, base, "HEAD")
check("a change's OS-sensitive part has a key", !!before.key && before.risks.length === 1, before)
check("pre-push stops it untried", /OS-sensitive and hasn't passed a try run: builds or compares paths \(core\/files\.ts\)/.test(checkPush(repo, base, git("rev-parse", "HEAD")) ?? ""))
git("checkout", "-q", "main"); write("README.md", "# Lighthouse\n\nTides.\n"); write("CHANGELOG.md", "- another\n"); git("add", "-A"); git("commit", "-qm", "theirs")
const moved = git("rev-parse", "HEAD")
check("one not on top of main is left to the remote's refusal", checkPush(repo, moved, git("rev-parse", "change")) === null)
git("checkout", "-q", "change"); git("rebase", "-q", "-X", "theirs", "main")
const after = riskKey(repo, moved, "HEAD")
check("rebased (a CHANGELOG conflict too), its key is the same", after.key === before.key, { before, after })
const dir = path.join(repo, ".git", "vaultite", "tried")
fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, `${before.key}.json`), "{}")
check("tried, pre-push lets it go", tried(repo, before.key!) && checkPush(repo, moved, git("rev-parse", "HEAD")) === null)
write("README.md", "# Lighthouse\n\nTides and boats.\n"); git("commit", "-qam", "docs")
check("then a change elsewhere keeps it tried", checkPush(repo, moved, git("rev-parse", "HEAD")) === null)
write("core/files.ts", "export const a = 2\nexport const p = (d: string) => path.resolve(d, 'y')\n"); git("commit", "-qam", "more")
check("a new OS-sensitive change needs its own try", checkPush(repo, moved, git("rev-parse", "HEAD")) !== null)
write("core/other.ts", "export const b = 2\n"); git("add", "-A"); git("commit", "-qm", "plain")
check("nothing OS-sensitive: no key, nothing asked", riskKey(repo, git("rev-parse", "HEAD~1"), "HEAD").key === null && checkPush(repo, git("rev-parse", "HEAD~1"), git("rev-parse", "HEAD")) === null)

// A whole try against a made-up GitHub, its origin a bare repository here: pushed, waited for, judged, deleted.
const origin = tempDir("tryorigin-"), work = tempDir("trywork-")
const at = (cwd: string) => (...a: string[]) => spawnSync("git", ["-c", "user.name=Alice Park", "-c", "user.email=alice@example.com", "-c", "commit.gpgsign=false", ...a], { cwd, encoding: "utf8", env: gitEnv() })
at(origin)("init", "-q", "--bare", "-b", "main")
const w = at(work)
w("init", "-q", "-b", "main"); w("remote", "add", "origin", origin)
fs.mkdirSync(path.join(work, "core")); fs.writeFileSync(path.join(work, "core/files.ts"), "export const a = 1\n"); w("add", "-A"); w("commit", "-qm", "base"); w("push", "-q", "origin", "main")
w("checkout", "-qb", "change"); fs.writeFileSync(path.join(work, "core/files.ts"), "export const p = (d: string) => path.resolve(d)\n"); w("commit", "-qam", "change")
/** A made-up GitHub for one try: its jobs running until `done`, the Windows one failing (`second`: then, run again). */
function fake(sc: { second?: "ok" | "FAIL"; surfaces?: "ok" | "FAIL" } = {}) {
  let attempt = 1, clock = 1_800_000_000_000
  const g = { done: false, asked: [] as string[], ghAsked: [] as string[] }
  const windows = { id: 88, path: ".github/workflows/windows.yml", html_url: "https://github.com/x/runs/88" }
  const jobsOf = () => attempt === 1 ? [{ id: 1, name: "test (ubuntu-24.04)", status: "completed", conclusion: "success", run_attempt: 1 }, { id: 2, name: "test (windows-2025)", status: g.done ? "completed" : "in_progress", conclusion: g.done ? "failure" : null, run_attempt: 1 }]
    : [{ id: 1, name: "test (ubuntu-24.04)", status: "completed", conclusion: "success", run_attempt: 1 }, { id: 3, name: "test (windows-2025)", status: "completed", conclusion: sc.second === "ok" ? "success" : "failure", run_attempt: 2 }]
  const api: Api = async <T>(p: string) => {
    g.asked.push(p)
    if (p.includes("/actions/runs?branch=try")) return { workflow_runs: [{ id: 77, path: ".github/workflows/ci.yml", html_url: "https://github.com/x/runs/77" }, ...p.includes("-surfaces") ? [windows] : []] } as T
    if (p.includes("/runs/88/jobs")) return { jobs: [{ id: 9 + attempt * 10, name: "surfaces", status: "completed", conclusion: sc.surfaces === "FAIL" ? "failure" : "success", run_attempt: attempt }, { id: 10, name: "arm64", status: "completed", conclusion: "skipped" }] } as T
    if (p.includes("/runs/77/jobs")) return { jobs: jobsOf() } as T
    if (p.includes("check-runs/")) return [failed("test_vault.ts", "terminal: teleport finds the checkout  -> C:/x")] as T
    if (p.includes("/actions/runs?")) return { workflow_runs: [] } as T
    return "not found"
  }
  const gh = (args: string[]) => { g.ghAsked.push(args.join(" ")); if (args.at(-1)?.endsWith("rerun-failed-jobs")) attempt = 2; return true }
  const logs: string[] = []
  const o = { api, gh, log: (l: string) => logs.push(l), now: () => clock, pause: async (ms: number) => { clock += ms }, precheck: () => null }
  return { g, o, logs, text: () => logs.join("\n"), last: () => logs.at(-1) ?? "", tick: (ms: number) => { clock += ms } }
}
const branches = () => at(origin)("for-each-ref", "--format=%(refname)", "refs/heads/try").stdout.trim()
const forget = () => fs.rmSync(path.join(work, ".git", "vaultite"), { recursive: true, force: true })
const sensitive = riskKey(work, w("merge-base", "main", "HEAD").stdout.trim(), "HEAD").key!
const head = () => w("rev-parse", "HEAD").stdout.trim()

const pre = fake()
check("try: what fails at once anyway (tsc, check) fails here first, nothing pushed", !(await startTry(work, { ...pre.o, precheck: () => "npm run check fails here" })) && /^try: NOT STARTED: npm run check fails/.test(pre.last()) && branches() === "")
const a = fake({ second: "ok" })
check("try: started, it returns at once: HEAD on its try branch, kept as this checkout's try", (await startTry(work, a.o)) && /^try: STARTED [0-9a-f]{9} on try\/[0-9a-f]{12}: about 6 min\. Wait: node tools\/try\.ts --wait$/.test(a.last())
  && branches().startsWith("refs/heads/try/") && loadTry(work, head())?.ref === branches().slice("refs/heads/".length), [a.logs, branches()])
check("try: started again while it runs: said, not pushed again", (await startTry(work, a.o)) && /STARTED already/.test(a.last()))
check("pre-push, meanwhile: its try is running, wait for it", /Its try is running: node tools\/try\.ts --wait/.test(checkPush(work, w("merge-base", "main", "HEAD").stdout.trim(), head()) ?? ""))
const w1 = await waitTry(work, { ...a.o, seconds: 0 })
check("try --wait, not done: still running, how far, and what to run again; nothing ended", w1.status === "running" && /^try: STILL RUNNING [0-9a-f]{9}: 1 of 2 jobs done; keep waiting: node tools\/try\.ts --wait$/.test(w1.line) && branches() !== "", [w1, a.logs])
a.g.done = true
const w2 = await waitTry(work, { ...a.o, seconds: 300 })
check("try --wait again: a failure runs again once, passes: PASSED with the flaky test in its last line, kept for pre-push, branch deleted",
  w2.status === "passed" && /^try: PASSED [0-9a-f]{9} on test \(ubuntu-24\.04\), test \(windows-2025\) in .* min; flaky \(failed once, then passed\): test \(windows-2025\): test_vault\.ts: terminal: teleport/.test(w2.line)
  && a.last() === w2.line && a.logs.filter((l) => l === w2.line).length === 1 && a.g.ghAsked.some((x) => x.endsWith("rerun-failed-jobs")) && tried(work, sensitive) && branches() === "", [w2, a.logs])
const asked = a.g.asked.length, w3 = await waitTry(work, { ...a.o, seconds: 300 })
check("try --wait once it ended: the verdict again, GitHub not asked", w3.status === "passed" && w3.line === w2.line && a.g.asked.length === asked)
forget()
const b = fake({ second: "FAIL" }); b.g.done = true
await startTry(work, b.o)
const wb = await waitTry(work, { ...b.o, seconds: 300 })
check("try: failing again is the change's: FAILED naming the job and its test, not kept", wb.status === "failed" && /^try: FAILED [0-9a-f]{9} on test \(windows-2025\): test_vault\.ts: terminal: teleport/.test(wb.line) && !tried(work, sensitive) && branches() === "", [wb, b.logs])
forget()
const c = fake()
await startTry(work, c.o)
await waitTry(work, { ...c.o, seconds: 0 })
c.tick((ATTEMPT_MIN + 1) * 60_000)
sweep(work, c.o)
const wc = await waitTry(work, { ...c.o, seconds: 0 })
check("try: one nobody came back to is ended by the next try command: cancelled, its branch deleted, TIMED OUT", wc.status === "failed" && /^try: TIMED OUT [0-9a-f]{9}: not done 25 min after it started \(cancelled\)$/.test(wc.line)
  && c.g.ghAsked.some((x) => x.endsWith("/cancel")) && branches() === "", [wc, c.logs])
forget()
w("checkout", "-qb", "setup", "main"); fs.mkdirSync(path.join(work, "electron")); fs.writeFileSync(path.join(work, "electron/setup.ts"), "export const bin = (d: string) => path.join(d, 'vau.cmd')\n"); w("add", "-A"); w("commit", "-qm", "setup")
const s1 = fake({ surfaces: "FAIL", second: "FAIL" }); s1.g.done = true
await startTry(work, s1.o)
const ws = await waitTry(work, { ...s1.o, seconds: 300 })
check("try: a change to what surfaces exercises runs windows.yml's surfaces too (not arm64), and its failure counts", /on try\/[0-9a-f]{12}-surfaces \(surfaces too/.test(s1.text()) && ws.status === "failed"
  && /^try: FAILED .* surfaces/.test(ws.line) && s1.g.asked.some((p) => p.includes("/runs/88/jobs")) && !/arm64/.test(s1.text()) && branches() === "", [ws, s1.logs])
fs.writeFileSync(path.join(work, "electron/setup.ts"), "export const b = 2\n")
const d1 = fake()
check("try: uncommitted work isn't tried, nothing pushed", !(await startTry(work, d1.o)) && /NOT STARTED: HEAD is what's tried: commit first/.test(d1.last()) && !d1.g.asked.length && branches() === "")
w("checkout", "-q", "--", "."); w("checkout", "-q", "main")
const n1 = fake()
check("try --wait with none started: says so, with what to run", (await waitTry(work, { ...n1.o, seconds: 0 })).status === "none" && /^try: NONE of [0-9a-f]{9} \(HEAD\) started: node tools\/try\.ts$/.test(n1.last()))

section("try on machines")
{
  const yml = fs.readFileSync(path.join(import.meta.dirname, "..", ".github/workflows/ci.yml"), "utf8")
  const job = /\n {2}test:\n(?:(?! {2}[\w-]+:\n).*\n)*/.exec(yml)?.[0] ?? ""
  const runs = [...job.matchAll(/^\s+(?:- )?run: (.+)$/gm)].map((m) => m[1].replace(/\$\{\{[^}]*\}\}\s*/g, "").trim()).filter((r) => !r.startsWith("sudo "))
  const whole = runs.join().replace(/node tools\/test_vault\.ts --jobs[^,]*,npm test -- --except test_vault/, "npm test")
  check("a machine runs ci.yml's test job, step by step, its two parts at once (but what needs sudo on a runner)", whole === STEPS.map((x) => x.cmd).join(), { runs, steps: STEPS.map((x) => x.cmd) })
  const r = parseJob(["== npm test", "try-job: step FAIL 3.0 npm test", "try-job: summary", "try-job: result ok 20.5 npm ci", "try-job: result FAIL 61.2 npm test",
    "try-job: fail npm test: test_vault.ts: terminal: teleport", "try-job: flaky npm test: test_vault.ts: live: walks", "try-job: log /home/alice/.vaultite-try/logs/a.log", "try-job: done FAIL 90.0"].join("\r\n"))
  check("a job's summary, read: its steps, failures, flaky tests and log", !r.ok && r.steps?.length === 2 && r.steps[1].ok === false && r.failures?.join() === "test_vault.ts: terminal: teleport"
    && r.flaky?.join() === "test_vault.ts: live: walks" && r.log === "/home/alice/.vaultite-try/logs/a.log", r)
  check("a job cut before its summary says so", parseJob("try-job: step ok 1.0 npm ci").why === "it ended without its summary")
  check("machines off: VAULTITE_TRY_MACHINES=off", machinesOff(work, { VAULTITE_TRY_MACHINES: "off" }) && !machinesOff(work, {}))

  // Linux and Windows on made-up machines (the part files their runners would write), macOS on a made-up GitHub.
  w("checkout", "-qb", "machines", "main"); fs.writeFileSync(path.join(work, "core/files.ts"), "export const q = (d: string) => path.relative(d, 'x')\n"); w("commit", "-qam", "machines")
  const offered: Os[][] = [], parts = new Map<string, Part>()
  const ms = (oses: Os[]) => { offered.push(oses); return Promise.resolve([{ id: "studio", label: "Studio", os: "linux" as Os, reach: { kind: "here" as const } }, { id: "lab", label: "Lab VM", os: "win32" as Os, reach: { kind: "ssh" as const, dest: "lab" } }].filter((m: Machine) => oses.includes(m.os))) }
  const put = (file: string, p: Part) => { parts.set(file, p); fs.writeFileSync(file, JSON.stringify(p)) }
  let clock = 1_800_000_000_000
  const asked: string[] = []
  const api: Api = async <T>(p: string) => {
    asked.push(p)
    if (p.includes("/actions/runs?branch=try")) return { workflow_runs: [{ id: 70, path: ".github/workflows/ci.yml", html_url: "https://github.com/x/runs/70" }] } as T
    if (p.includes("/runs/70/jobs")) return { jobs: [{ id: 5, name: "test (macos-15)", status: "completed", conclusion: "success", run_attempt: 1 }] } as T
    if (p.includes("/actions/runs?")) return { workflow_runs: [] } as T
    return "not found"
  }
  const logs: string[] = []
  const o = { api, gh: () => true, log: (l: string) => logs.push(l), now: () => clock, pause: async (ms: number) => { clock += ms }, precheck: () => null, machines: ms, startPart: put }
  const started = await startTry(work, o)
  const t = loadTry(work, head())
  check("try: Linux and Windows go to the machines that have them, macOS to GitHub with the others left out of ci.yml's matrix", started && /-skip-linux-skip-windows$/.test(t?.ref ?? "")
    && t?.parts?.map((x) => x.os).join() === "linux,win32" && /on try\/[0-9a-f]{12}-skip-linux-skip-windows \(GitHub: macOS\), Studio \(Linux\), Lab VM \(Windows\)/.test(logs.at(-1) ?? ""), [logs, t])
  check("… the commit on a hidden ref for the remote machine, fetched from GitHub there, from this checkout here", at(origin)("rev-parse", MACHINE_REF(head())).stdout.trim() === head()
    && [...parts.values()].map((p) => p.source.startsWith("https://github.com/") ? "github" : "here").join() === "here,github")
  const w1 = await waitTry(work, { ...o, seconds: 0 })
  check("try --wait: GitHub done, the machines still running: still running", w1.status === "running" && /1 of 3 jobs done/.test(w1.line), w1)
  const end = (file: string, more: Partial<Part>) => put(file, { ...parts.get(file)!, ended: clock, ok: true, steps: [{ name: "npm test", ok: true, s: 60 }], log: "/x/part.log", ...more })
  const [lin, win] = [...parts.keys()]
  end(lin, {}); end(win, { flaky: ["test_vault.ts: terminal: teleport"] })
  const w2 = await waitTry(work, { ...o, seconds: 60 })
  check("try --wait: PASSED naming where each ran, a machine's flaky test said; kept for pre-push with its machines; refs deleted",
    w2.status === "passed" && /^try: PASSED [0-9a-f]{9} on test \(macos-15\), test \(ubuntu-24\.04\) on Studio, test \(windows-2025\) on Lab VM in .*; flaky \(failed once, then passed\): test \(windows-2025\) on Lab VM: test_vault\.ts: terminal: teleport$/.test(w2.line)
    && tried(work, riskKey(work, w("merge-base", "main", "HEAD").stdout.trim(), "HEAD").key!) && branches() === "" && !at(origin)("rev-parse", "-q", "--verify", MACHINE_REF(head())).stdout.trim(), [w2, logs])
  forget()

  // Every OS on a machine: nothing on GitHub; a machine's failure as main's isn't the change's, one of its own is.
  const all = (oses: Os[]) => Promise.resolve((["linux", "darwin", "win32"] as Os[]).filter((x) => oses.includes(x)).map((os) => ({ id: os, label: `Box ${os}`, os, reach: { kind: "here" as const } })))
  const o2 = { ...o, machines: all }
  asked.length = 0
  await startTry(work, o2)
  const t2 = loadTry(work, head())!
  check("try: every OS on a machine, nothing pushed to GitHub, nothing asked of it", t2.ref === "" && t2.wants.length === 0 && branches() === "" && !asked.length, t2)
  for (const x of t2.parts!) end(x.file, x.os === "win32" ? { ok: false, failures: ["test_vault.ts: terminal: lost"], steps: [{ name: "npm test", ok: false, s: 9 }] } : {})
  const w3 = await waitTry(work, { ...o2, seconds: 60 })
  check("try: a machine's own failure fails it, naming the machine and where its output is", w3.status === "failed" && /^try: FAILED [0-9a-f]{9} on test \(windows-2025\) on Box win32: test_vault\.ts: terminal: lost$/.test(w3.line)
    && logs.some((l) => /its output: \/x\/part\.log/.test(l)), [w3, logs])
  forget()

  // What the machines can't run as CI does stays on GitHub: CI's own change everywhere, the helpers' Swift on macOS.
  offered.length = 0
  w("checkout", "-qb", "swift", "main"); fs.mkdirSync(path.join(work, "electron"), { recursive: true }); fs.writeFileSync(path.join(work, "electron/voice.swift"), "let a = 1\n"); w("add", "-A"); w("commit", "-qm", "swift")
  await startTry(work, o)
  forget()
  w("checkout", "-qb", "ci", "main"); fs.mkdirSync(path.join(work, ".github"), { recursive: true }); fs.writeFileSync(path.join(work, ".github/x.yml"), "a: 1\n"); w("add", "-A"); w("commit", "-qm", "ci")
  await startTry(work, o)
  check("try: a change to the helpers' Swift keeps macOS on GitHub (its older Xcode), one to CI itself every OS", offered.map((x) => x.join("+")).join() === "linux+win32,", offered)
  forget()
  w("checkout", "-q", "main")
}

section("verify passes")
{
  const r = tempDir("passrepo-")
  const g = (...a: string[]) => spawnSync("git", ["-c", "user.name=Alice Park", "-c", "user.email=alice@example.com", "-c", "commit.gpgsign=false", ...a], { cwd: r, encoding: "utf8", env: gitEnv() }).stdout.trim()
  const put = (f: string, text: string) => fs.writeFileSync(path.join(r, f), text)
  g("init", "-q", "-b", "main"); put(".gitignore", "out/\n"); put("a.ts", "export const a = 1\n"); g("add", "-A"); g("commit", "-qm", "base")
  const clean = workTree(r)
  check("a clean checkout's files are HEAD's tree", clean === g("rev-parse", "HEAD^{tree}"), clean)
  put("a.ts", "export const a = 2\n")
  const edited = workTree(r)
  check("an edit not staged changes them", !!edited && edited !== clean)
  check("and leaves the checkout's own index alone", g("diff", "--cached", "--name-only") === "" && g("status", "--porcelain") === "M a.ts")
  g("add", "a.ts")
  check("staged or not, the same files are the same", workTree(r) === edited)
  g("commit", "-qm", "two")
  check("committed, still the same", workTree(r) === edited)
  put("b.ts", "export const b = 1\n")
  check("a new file not yet added counts", workTree(r) !== edited)
  fs.rmSync(path.join(r, "b.ts")); fs.mkdirSync(path.join(r, "out")); put("out/built.js", "1")
  check("what's ignored doesn't", workTree(r) === edited)
  let now = 1_000_000
  const kept = passes(r, { now: () => now }), state = filesState(r)!, cmd = ["node", "tools/test_vault.ts", "jobs"]
  check("nothing passed yet", kept.passedAt(state, cmd) === null)
  kept.pass(state, cmd, 12)
  check("a pass is kept for its files and command", kept.passedAt(state, cmd) === now && kept.passedAt(state, ["npm", "run", "check"]) === null)
  put("a.ts", "export const a = 3\n")
  check("other files: not passed", kept.passedAt(filesState(r)!, cmd) === null)
  now += 8 * 86_400_000
  check("a week on, it's forgotten", passes(r, { now: () => now }).passedAt(state, cmd) === null)
  check("outside a checkout, nothing is told", workTree(tempDir("nogit-")) === null)
}

section("the launch budget in main's gate")
function budget(o: { reaches?: boolean; passed?: boolean; builds?: boolean; over?: "web" | "main" } = {}) {
  const did: string[] = []
  const b: Budget = {
    reaches: () => o.reaches ?? false, passed: () => o.passed ?? false,
    build: () => { did.push("build"); return o.builds ?? true },
    check: (web) => { did.push(web ? "check all" : "check main"); const over = o.over === "main" || (web && o.over === "web"); return { ok: !over, fails: over ? ["FAIL webEagerJsKB: 3061 (limit 3053)"] : [] } },
    keep: () => did.push("keep"), say: (line) => did.push(`say ${line}`),
  }
  return { ok: (files: string[] | null) => gateBudget(files, b), did }
}
const off = budget()
check("a push that doesn't reach the web app checks the main process alone, no build", off.ok(["tools/qa.ts"]) && off.did.join() === "check main", off.did)
const over = budget({ reaches: true, over: "web" })
check("one that reaches it is built and checked whole: over a web limit, refused, the limit named, nothing kept",
  !over.ok(["web/src/App.tsx"]) && over.did.filter((d) => !d.startsWith("say main's gate: building")).join() === "build,check all,say FAIL webEagerJsKB: 3061 (limit 3053)", over.did)
const within = budget({ reaches: true })
check("within its limits: let through, the pass kept for verify", within.ok(["web/src/App.tsx"]) && within.did.slice(-3).join() === "build,check all,keep", within.did)
const verified = budget({ reaches: true, passed: true })
check("verify's pass on the same files: no build", verified.ok(["web/src/App.tsx"]) && verified.did.join() === "check main", verified.did)
for (const f of ["package-lock.json", "tools/perf/startup.json"]) {
  const b = budget()
  check(`${f} changing (a package's size, a limit) is checked whole too`, b.ok([f]) && b.did.includes("check all"), b.did)
}
const unknown = budget()
check("a push whose files can't be told is checked whole", unknown.ok(null) && unknown.did.includes("check all"), unknown.did)
const broken = budget({ reaches: true, builds: false })
check("a web app that doesn't build is refused", !broken.ok(["web/src/App.tsx"]) && !broken.did.includes("check all"), broken.did)
const mainOver = budget({ over: "main" })
check("the main process over its limit is refused, as before", !mainOver.ok(["electron/main.ts"]), mainOver.did)

section("verify room")
{
  const GB = 2 ** 30, dir = tempDir("verifyslots-"), logs: string[] = []
  let clock = 0, free: number | null = 8 * GB, onPause = () => {}
  const o = { dir, slots: 2, floor: 4 * GB, waitMs: 60_000, free: () => free, now: () => clock, log: (l: string) => logs.push(l),
    pause: async (ms: number) => { clock += ms; onPause() } }
  const slots = () => fs.readdirSync(dir).sort().map((f) => `${f}=${fs.readFileSync(path.join(dir, f), "utf8")}`).join()
  const a = await room("verify: a", o), b = await room("verify: b", o)
  check("room: a free slot and enough memory, taken at once and nothing said, each naming its taker", a.release && b.release && !logs.length && slots() === `0=${process.pid} verify: a,1=${process.pid} verify: b`, [logs, slots()])
  let pauses = 0
  onPause = () => { if (++pauses === 3) a.release?.() }
  const c = await room("verify: c", o)
  check("room: every slot running, it waits, says so once, and takes the one freed, saying how long it waited", !!c.release
    && logs.join("|") === "verify: c: waiting for a verify slot (all 2 on this machine are running tests; VAULTITE_VERIFY_SLOTS)|verify: c: room after waiting 6 s", logs)
  b.release?.(); c.release?.(); logs.length = 0
  const gone = spawnSync(process.execPath, ["-e", "0"]).pid ?? 0, sleeper = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"])
  fs.writeFileSync(path.join(dir, "0"), String(gone)); fs.writeFileSync(path.join(dir, "1"), String(sleeper.pid))
  const d = await room("verify: d", o)
  check("room: a slot whose process is gone is freed and taken", !!d.release && !logs.length && slots() === `0=${process.pid} verify: d,1=${sleeper.pid}`, [logs, slots()])
  fs.writeFileSync(path.join(dir, "0"), String(sleeper.pid)); d.release?.()
  const e = await room("verify: e", o)
  check("room: none freed in its time: busy, why said, the wait said once", !e.release && e.busy === "no room on this machine in 60 s: still waiting for a verify slot"
    && logs.length === 1, [e, logs])
  fs.rmSync(path.join(dir, "0")); logs.length = 0; free = 1 * GB; pauses = 0
  onPause = () => { if (++pauses === 2) free = 6 * GB }
  const f = await room("verify: f", o)
  check("room: a slot, then free memory waited for, said with how much there is", !!f.release
    && logs.join("|") === "verify: f: waiting for 4.0 GB of free memory (1.0 GB now; VAULTITE_VERIFY_FREE_GB)|verify: f: room after waiting 4 s", logs)
  f.release?.(); free = 1 * GB; onPause = () => {}
  const g = await room("verify: g", o)
  check("room: memory never freed: busy, and the slot it held let go", g.busy === "no room on this machine in 60 s: still waiting for 4.0 GB of free memory" && slots() === `1=${sleeper.pid}`, [g, slots()])
  free = null
  const h = await room("verify: h", o)
  check("room: where the OS doesn't say its free memory, a slot is enough", !!h.release)
  h.release?.(); sleeper.kill()
}

section("qa slots, in line")
{
  const dir = tempDir("qaslots-"), logs: string[] = [], got: string[] = []
  const sleeper = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"])
  const o = { pause: () => new Promise<void>((r) => setImmediate(r)), log: (l: string) => logs.push(l) }
  const settle = async () => { for (let i = 0; i < 50; i++) await o.pause() }
  const take = (label: string, want: number, count = 1, deadline = Infinity) =>
    queued(dir, count, want, label, "a slot", deadline, o).then((r) => { got.push(label); return r })
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, "0"), `${sleeper.pid} screendraw`)
  const a = take("a", 1), b = take("b", 1)
  await settle()
  check("qa slots: while one's held, the waiters wait, each saying who holds it", !got.length && /^a: waiting for a slot; held by screendraw \d+ s$/.test(logs[0]) && /^b: .*; 1 wanted before this one$/.test(logs[1]), logs)
  fs.rmSync(path.join(dir, "0"))
  await settle()
  check("qa slots: freed, the first in line takes it, not the one after", got.join() === "a", got)
  ;(await a)?.()
  await settle()
  check("qa slots: then the next", got.join() === "a,b", got)
  ;(await b)?.(); got.length = 0
  fs.writeFileSync(path.join(dir, "0"), `${sleeper.pid} screendraw`)
  const all = take("all", 2, 2), one = take("one", 1, 2)
  await settle()
  check("qa slots: one wanting every slot isn't passed by a later one wanting the slot that's free", !got.length, got)
  fs.rmSync(path.join(dir, "0"))
  await settle()
  ;(await all)?.()
  await settle()
  check("qa slots: it goes once all are free, then the later one", got.join() === "all,one", got)
  ;(await one)?.()
  fs.writeFileSync(path.join(dir, "0"), `${sleeper.pid} screendraw`)
  const late = await take("late", 1, 1, Date.now() + 50)
  check("qa slots: none freed by its deadline: null, and its ticket gone", late === null && fs.readdirSync(`${dir}.queue`).length === 0)
  sleeper.kill()
  const qa = spawnSync(process.execPath, [path.join(import.meta.dirname, "qa.ts"), "counts", "--repeat", "2"], { encoding: "utf8", env: { ...process.env, VAULTITE_QA_BUDGET: "1" } })
  check("qa: what its budget can't fit isn't started, it says how to run it, exit 3", qa.status === 3
    && qa.stdout.includes("qa: NOT DONE: 2 not run in its 1 s (too little time left for it; VAULTITE_QA_BUDGET): run them: node tools/qa.ts counts --repeat 2"), qa.stdout + qa.stderr)
}

section("a machine's room for a try")
{
  const GB = 2 ** 30, idle = { platform: "darwin", node: "26.1.0", load: 0.2, running: 0, free: 6 * GB }
  check("an idle machine with room takes a try", unfit(idle, 26) === null)
  check("one short of memory doesn't, saying how much it has", unfit({ ...idle, free: 0.4 * GB }, 26) === "low memory: 0.4 GB free, a try needs 5" && unfit({ ...idle, free: undefined }, 26)?.startsWith("low memory"))
  check("one running a try doesn't: one at a time", unfit({ ...idle, running: 1 }, 26) === "busy: another try runs there")
  const vm = "Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:                               3000.\nPages active:                           200000.\nPages inactive:                          60000.\nPages speculative:                        1000.\n"
  check("macOS' free memory: its free, inactive and speculative pages", vmStatFree(vm) === 64_000 * 16384 && vmStatFree("") === null)
  const job = path.join(import.meta.dirname, "try_job.cjs"), home = tempDir("tryhome-")
  const probe = /try-job: probe (\{.*\})/.exec(spawnSync(process.execPath, [job], { encoding: "utf8" }).stdout)?.[1]
  check("a machine's probe says its free memory", Number(JSON.parse(probe ?? "{}").free) > 0, probe)
  const spec = { mode: "run", sha: "a".repeat(40), source: path.join(home, "none.git"), ref: "refs/x", steps: [], again: [], jobMin: 1, deadlineMin: 1 }
  const run = () => spawnSync(process.execPath, [job, `try-job-args=${Buffer.from(JSON.stringify(spec)).toString("base64")}`], { encoding: "utf8", env: { ...process.env, HOME: home, USERPROFILE: home } }).stdout
  const sleeper = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"]), lock = path.join(home, ".vaultite-try", "lock")
  fs.mkdirSync(path.dirname(lock), { recursive: true }); fs.writeFileSync(lock, String(sleeper.pid))
  const busy = run()
  check("a try job while another runs there: not run, saying so", /try-job: setup busy: another try runs on this machine/.test(busy) && fs.readFileSync(lock, "utf8") === String(sleeper.pid), busy)
  sleeper.kill(); fs.writeFileSync(lock, String(spawnSync(process.execPath, ["-e", "0"]).pid))
  const after = run()
  check("… one whose process is gone: it runs, and lets go at its end", /try-job: setup can't fetch/.test(after) && !fs.existsSync(lock), after)

  const tries = path.dirname(lock), dead = spawnSync(process.execPath, ["-e", "0"]).pid, live = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"])
  const leftover = (pid: number, ageDays = 0, c = "b") => {
    const dir = path.join(tries, `w-${c.repeat(12)}-${pid}`), sub = path.join(dir, "node_modules", "x")
    fs.mkdirSync(sub, { recursive: true }); fs.writeFileSync(path.join(sub, "ro.txt"), "x"); fs.chmodSync(path.join(sub, "ro.txt"), 0o444); fs.chmodSync(sub, 0o555)
    const t = new Date(Date.now() - ageDays * 86_400_000)
    fs.utimesSync(dir, t, t)
    return dir
  }
  const killed = leftover(dead), stale = leftover(live.pid!, 2, "c"), current = leftover(live.pid!), other = path.join(tries, "logs-keep")
  fs.mkdirSync(other)
  const swept = run()
  check("a try job sweeps the worktrees of tries killed before their end, read-only files and all", !fs.existsSync(killed) && /try-job: sweep w-b{12}-/.test(swept), swept)
  check("… one a day old whose pid lives on with no try of it running: swept too", !fs.existsSync(stale))
  check("… one of a try that may still run, and what isn't a try's worktree: kept", fs.existsSync(current) && fs.existsSync(other))
  live.kill()

  const source = path.join(home, "src"), g = (...a: string[]) => spawnSync("git", ["-C", source, ...a], { encoding: "utf8", env: gitEnv() })
  fs.mkdirSync(source); g("init", "-q"); fs.writeFileSync(path.join(source, "a.txt"), "a"); g("add", "."); g("-c", "user.name=Alice Park", "-c", "user.email=alice@example.com", "commit", "-qm", "a")
  const head = g("rev-parse", "HEAD").stdout.trim(), worktrees = () => fs.readdirSync(tries).filter((f) => f.startsWith(`w-${head.slice(0, 12)}-`))
  Object.assign(spec, { sha: head, source, ref: "HEAD", steps: [{ name: "ro", cmd: "chmod a-w a.txt" }] })
  const done = run()
  check("a try job's worktree is gone at its end", /try-job: done ok/.test(done) && worktrees().length === 0, done + worktrees())
  if (process.platform !== "win32") {
    Object.assign(spec, { steps: [{ name: "long", cmd: "echo started; sleep 60" }] })
    const p = spawn(process.execPath, [job, `try-job-args=${Buffer.from(JSON.stringify(spec)).toString("base64")}`], { env: { ...process.env, HOME: home, USERPROFILE: home } })
    const t = Date.now()
    await new Promise<void>((resolve) => { p.stdout.on("data", (d: Buffer) => { if (d.toString().includes("started")) resolve() }); p.on("close", () => resolve()) })
    const during = worktrees().length
    p.kill("SIGTERM")
    await new Promise((resolve) => p.exitCode !== null ? resolve(0) : p.on("close", resolve))
    check("… and when it's stopped mid-step (SIGTERM): its step killed, its worktree and lock gone", during === 1 && worktrees().length === 0 && !fs.existsSync(lock) && Date.now() - t < 30_000, [during, worktrees()])
  }
}

section("a machine away mid-try")
{
  let clock = 0, calls = 0
  const o = { now: () => clock, pause: async (ms: number) => { clock += ms } }
  const flaky = (fails: number) => () => { calls++; return calls <= fails ? Promise.reject(new Error("the server answered 502, with no reason")) : Promise.resolve("exit") }
  check("a machine's server restarting: asked again till it answers", await patient(flaky(3), 25 * 60_000, o) === "exit" && calls === 4 && clock === 30_000, [calls, clock])
  calls = 0; clock = 0
  const lost = await patient(flaky(1000), 25 * 60_000, o).catch((e: Error) => e.message)
  check("… away longer than AWAY_MS: its error", lost === "the server answered 502, with no reason" && clock >= AWAY_MS && clock < AWAY_MS + 20_000, [lost, clock])
  calls = 0; clock = 0
  const late = await patient(flaky(1000), 60_000, o).catch((e: Error) => e.message)
  check("… never past the part's deadline", late === "the server answered 502, with no reason" && clock >= 60_000 && clock < 80_000, clock)
}

section("transfer")
{
  const kinds = { js: 0, css: 0, api: 0, html: 0, media: 0, other: 0, socket: 0 }
  const side = (commit: string, serial: number) => ({ commit, profiles: { cellular: { "phone-cold": { wire: 1000, down: 900, up: 100, requests: 81, api: 9, serial, socketMsgs: 15, ms: 3000, sent: kinds, decoded: kinds } } } })
  const report = (main: number, commit: number) => render(readTransfer(JSON.stringify({ version: 1, runs: 2, idleS: 30, profiles: { cellular: { rttMs: 150, downKbps: 8000, upKbps: 2000 } },
    results: [side("aaaaaaa", main), side("bbbbbbb", commit)] }), "cellular"), { profile: "cellular", flows: { "phone-cold": { wire: 2000, requests: 90, serial: 5 } } })
  check("round trips in a row over their ceiling, when main counts as many on the same runner (a slow one), are the runner's: not over", report(6, 6).includes("Transfer stays within every ceiling"), report(6, 6))
  check("… more than main's there, and over the ceiling: over", report(6, 7).includes("Over its ceiling: Phone: cold start: round trips in a row"), report(6, 7))
  check("… and over on a runner where main keeps to it: over", report(5, 6).includes("Over its ceiling"), report(5, 6))
}

await exit(summary("ci", t0))
