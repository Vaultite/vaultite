import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { check, exit, section, summary, tempDir } from "./test/lib.ts"
import { checkForUpdate, RESTART_EVERY, restartsIn } from "../core/update/updater.ts"
import { inPlace } from "../core/selfupdate.ts"
import { gitEnv } from "../core/gitenv.ts"
const t0 = Date.now()

const tmp = tempDir("vaultite-updatepace-test-")
const GH = "https://github.com/Alice/lighthouse.git"
const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=Alice Park", "-c", "user.email=alice@example.com", ...args], { cwd, encoding: "utf8", stdio: "pipe", env: gitEnv() }).trim()
const origin = path.join(tmp, "origin.git"), dev = path.join(tmp, "dev"), server = path.join(tmp, "server")
git(tmp, "init", "--quiet", "--bare", "-b", "main", origin)
git(tmp, "clone", "--quiet", origin, dev)
const commit = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(dev, file)), { recursive: true }); fs.writeFileSync(path.join(dev, file), text)
  git(dev, "add", "-A"); git(dev, "commit", "--quiet", "-m", `feat: ${file} ${text}`); git(dev, "push", "--quiet", "origin", "HEAD:main")
  return git(dev, "rev-parse", "HEAD")
}
commit("server.ts", "1")
git(tmp, "clone", "--quiet", origin, server)
git(server, "remote", "set-url", "origin", GH)
git(server, "config", `url.${origin}.insteadOf`, GH)
const head = () => git(server, "rev-parse", "HEAD")

let restarts = 0
const builds: string[] = [], stateFile = path.join(tmp, "state", "selfupdate.json")
const o = inPlace({ quietEvery: 10, log: () => {}, root: server, branch: "main", stateFile, restartEvery: RESTART_EVERY,
  busy: async () => null, restart: () => { restarts++ }, ci: async () => ({ ok: true, why: "CI passed" }), npm: async (args) => { builds.push(args.join(" ")) } })
const look = () => checkForUpdate(o)
const restartedAgo = (ms: number) => { const kept = JSON.parse(fs.readFileSync(stateFile, "utf8")); fs.writeFileSync(stateFile, JSON.stringify({ ...kept, restarted: Date.now() - ms })) }

section("how long an update waits for the last restart")
const MIN = 60_000, now = 100 * MIN
check("15 minutes between restarts", RESTART_EVERY === 15 * MIN)
check("one that restarts waits out what's left", restartsIn({ restarts: true, every: 15 * MIN, restarted: now - 4 * MIN, now }) === 11 * MIN)
check("none once that long passed, nor before any restart", restartsIn({ restarts: true, every: 15 * MIN, restarted: now - 15 * MIN, now }) === 0 && restartsIn({ restarts: true, every: 15 * MIN, now }) === 0)
check("the web app alone never waits, nor a host that sets no pace", restartsIn({ restarts: false, every: 15 * MIN, restarted: now, now }) === 0 && restartsIn({ restarts: true, restarted: now, now }) === 0)

await section("commits landing one after another restart the server once, onto the newest", async () => {
  const a = commit("core/a.ts", "1")
  const first = await look()
  check("the first goes in at once and restarts", first.state === "current" && head() === a && restarts === 1 && builds.length === 1, { first, builds })
  const b = commit("core/b.ts", "1")
  const held = await look()
  check("the next waits, saying for how long, with nothing fetched into the checkout or built", held.state === "waiting" && held.next === b && head() === a && restarts === 1 && builds.length === 1
    && /restarts the server, which an update restarted under 15 min ago: it goes in within 15 min/.test(held.why), { held, builds })
  const c = commit("core/c.ts", "1")
  check("… as does the one after, each look", (await look()).next === c && (await look()).state === "waiting" && head() === a && restarts === 1 && builds.length === 1, builds)
})

await section("the wait ends 15 minutes after the last restart", async () => {
  const a = git(server, "rev-parse", "HEAD"), c = git(dev, "rev-parse", "HEAD")
  restartedAgo(RESTART_EVERY - MIN)
  check("a minute short of 15 it still waits", (await look()).state === "waiting" && restarts === 1)
  restartedAgo(RESTART_EVERY)
  const took = await look()
  check("at 15 minutes one build and one restart take them all", took.state === "current" && head() === c && restarts === 2 && builds.length === 2 && took.last?.from === a && took.last.to === c, { took, builds })
  const web = commit("web/src/app.ts", "2")
  const live = await look()
  check("the web app alone never waits: live at once, no restart", live.state === "current" && head() === web && restarts === 2 && live.last?.restarted === false, live)
  check("… and doesn't count as a restart: the pace is kept from the last one", (commit("core/d.ts", "1"), (await look()).state === "waiting") && restarts === 2)
})

await exit(summary("updatepace", t0))
