import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import type { VaultTest } from "./harness.ts"
import { freePort } from "../lib.ts"

type Check = VaultTest["check"]
const MIN = 60_000, T0 = 1_000_000_000

async function agentsHold(check: Check) {
  const { browserHold } = await import("../../../electron/updatelogic.ts")
  const { agentBusy, askHolds, HOLD_AT_MOST } = await import("../../../electron/browser/agentbusy.ts")
  const unansweredAsks = 1, polledMsAgo = 3000
  const alwaysOn = (now: number, calling: boolean) => (heldFor: number) =>
    askHolds(unansweredAsks, heldFor) ?? agentBusy("app", { calls: calling ? 1 : 0, lastStep: now - polledMsAgo, seen: { calls: 0, lastStep: 0 }, now }, heldFor)
  const weighEachMinute = (calling: (minute: number) => boolean) => {
    const gaveUp: string[] = []
    let now = T0
    const held = browserHold((ms) => alwaysOn(now, calling((now - T0) / MIN))(ms), (why) => gaveUp.push(why))
    for (; now <= T0 + 120 * MIN; now += MIN) if (held.after(null, now) === null) return { at: (now - T0) / MIN, gaveUp }
    return { at: null, gaveUp }
  }
  const between = weighEachMinute((m) => m % 2 === 0), calling = weighEachMinute(() => true)
  check("updates: an always-on agent holds a ready restart at most HOLD_AT_MOST.quiet, then it restarts between two of its calls, the log saying what held it",
    between.at === HOLD_AT_MOST.quiet / MIN + 1 && between.gaveUp.length === 1 && between.gaveUp[0] === "a page waits on the user for an agent", between)
  check("updates: ...one whose calls never end (a wait after a wait) at most HOLD_AT_MOST.call", calling.at === HOLD_AT_MOST.call / MIN, calling)
  const held = browserHold(alwaysOn(T0, true), () => {})
  held.after(null, T0)
  const person = held.after("the user is at the computer", T0 + HOLD_AT_MOST.call), afterPerson = held.after(null, T0 + 2 * HOLD_AT_MOST.call)
  held.drop()
  check("updates: a person at the computer starts the hold over (only the browser's own wait counts), and so does an offer gone",
    person === "the user is at the computer" && afterPerson !== null && held.after(null, T0 + 3 * HOLD_AT_MOST.call) !== null)
  check("updates: the browser idle restarts at once", browserHold(() => null, () => {}).after(null, T0) === null)
}

type Updater = { branch: string | null; state: string; why: string; checked: number | null; running?: string }
async function pinned(check: Check) {
  const { serverCommit } = await import("../../../electron/attached.ts")
  const STARTED = "1".repeat(40), TAKEN = "2".repeat(40)
  const serve = async (updates: Updater) => {
    const port = await freePort()
    const s = http.createServer((_q, r) => r.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ commit: STARTED, updates })))
    await new Promise<void>((ok) => s.listen(port, "127.0.0.1", ok))
    return { port, close: () => { s.closeAllConnections(); s.close() } }
  }
  const following = await serve({ branch: "main", state: "current", why: "up to date", checked: 1, running: TAKEN })
  const off = await serve({ branch: null, state: "off", why: "not a service", checked: null })
  const log = () => {}
  check("updates: Main pins its build to the commit its server took, one that didn't restart it (only the app's files changed) too",
    await serverCommit(following.port, log, "its updater took") === TAKEN && await serverCommit(following.port, log) === STARTED)
  check("updates: ...a server following nothing: the commit it runs", await serverCommit(off.port, log, "its updater took") === STARTED)
  following.close(); off.close()
}

async function shipItLeft(check: Check) {
  const { removeShipItLeftovers } = await import("../../../electron/shipitleft.ts")
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vaultite-shipit-")), caches = path.join(root, "Caches"), tmp = path.join(root, "T")
  const own = path.join(caches, "app.example.ShipIt")
  const readOnlyCopy = (dir: string) => {
    const cache = path.join(dir, "Vaultite.app", "Contents", "Resources", "app", ".compile-cache")
    fs.mkdirSync(cache, { recursive: true })
    fs.writeFileSync(path.join(cache, "a1b2"), "")
    fs.chmodSync(path.join(cache, "a1b2"), 0o444)
    fs.chmodSync(cache, 0o555)
    return dir
  }
  const failed = readOnlyCopy(path.join(own, "update.Old1")), staged = readOnlyCopy(path.join(own, "update.Next2"))
  fs.writeFileSync(path.join(own, "ShipItState.plist"), `<string>file://${own}/update.Next2/Vaultite.app/</string>`)
  const asideLongAgo = readOnlyCopy(path.join(tmp, "app.example.ShipIt.aB3"))
  const asideNow = readOnlyCopy(path.join(tmp, "app.example.ShipIt.cD4")), anotherApp = readOnlyCopy(path.join(tmp, "com.other.ShipIt.eF5"))
  const twoHoursAgo = new Date(Date.now() - 2 * MIN * 60)
  fs.utimesSync(asideLongAgo, twoHoursAgo, twoHoursAgo)
  fs.utimesSync(anotherApp, twoHoursAgo, twoHoursAgo)
  const gone = await removeShipItLeftovers({ appId: "app.example", caches, tmp, now: Date.now() })
  check("updates: a release removes Squirrel.Mac's leftovers with read-only folders: failed staged updates and copies set aside over an hour ago",
    !fs.existsSync(failed) && !fs.existsSync(asideLongAgo) && gone.length === 2, gone)
  check("updates: ...never the update staged now, a copy an install may still use, nor another app's",
    fs.existsSync(staged) && fs.existsSync(asideNow) && fs.existsSync(anotherApp))
  for (const d of [staged, asideNow, anotherApp]) fs.chmodSync(path.join(d, "Vaultite.app", "Contents", "Resources", "app", ".compile-cache"), 0o755)
  fs.rmSync(root, { recursive: true, force: true })
}

export default async ($: VaultTest) => {
  for (const t of [agentsHold, pinned, shipItLeft]) await t($.check)
}
