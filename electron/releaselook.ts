import { plainError, sentence } from "../core/plainerror.ts"
import type { ReleaseOutcome } from "./updatelogic.ts"

type Found = { isUpdateAvailable: boolean; updateInfo: { version: string }; downloadPromise?: Promise<unknown> | null } | null
type ReleaseUpdater = { checkForUpdates(): Promise<Found> }
type SquirrelVerdictEvents = {
  once(event: "update-downloaded", listener: () => void): void
  once(event: "error", listener: (error: Error) => void): void
  off(event: "update-downloaded", listener: () => void): void
  off(event: "error", listener: (error: Error) => void): void
}

const WAITS = { feed: 2 * 60_000, download: 30 * 60_000, squirrel: 10 * 60_000 }
const SQUIRREL_SILENT = "macOS's updater didn't finish preparing the new version (update.log says why)."

export function within<T>(p: Promise<T>, ms: number, why: string): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined
  return Promise.race([p, new Promise<never>((_ok, fail) => { t = setTimeout(() => fail(new Error(why)), ms) })]).finally(() => clearTimeout(t))
}

const squirrelWhy = (e: Error) => /signature|validation/i.test(e.message)
  ? "macOS didn't accept the new version's signature (update.log says why)."
  : "macOS's updater couldn't prepare the new version (update.log says why)."

function squirrelVerdict(s: SquirrelVerdictEvents) {
  let heard: string | null | undefined, settle: (why: string | null) => void = () => {}
  const said = new Promise<string | null>((done) => { settle = done })
  const hear = (why: string | null) => { if (heard === undefined) { heard = why; settle(why) } }
  const ready = () => hear(null), failed = (e: Error) => hear(squirrelWhy(e))
  s.once("update-downloaded", ready)
  s.once("error", failed)
  return { said, heard: () => heard, stop: () => { s.off("update-downloaded", ready); s.off("error", failed) } }
}

export async function lookRelease(updater: () => Promise<ReleaseUpdater>, squirrel: SquirrelVerdictEvents | null, h: { found(version: string): void; log(line: string): void },
  waits = WAITS): Promise<ReleaseOutcome> {
  let verdict: ReturnType<typeof squirrelVerdict> | null = null, timer: ReturnType<typeof setTimeout> | undefined
  try {
    const r = await within((await updater()).checkForUpdates(), waits.feed, "The update feed didn't answer")
    if (!r?.isUpdateAvailable) return { kind: "current" }
    h.found(r.updateInfo.version)
    verdict = squirrel && squirrelVerdict(squirrel)
    if (r.downloadPromise) await within(r.downloadPromise, waits.download, "The download stalled")
    const why = verdict ? await Promise.race([verdict.said, new Promise<string>((done) => { timer = setTimeout(() => done(SQUIRREL_SILENT), waits.squirrel) })]) : null
    if (why) h.log(`updates: the release check failed: ${why}`)
    return why ? { kind: "failed", why } : { kind: "downloaded" }
  } catch (e) {
    h.log(`updates: the release check failed: ${e instanceof Error ? e.message : String(e)}`)
    return { kind: "failed", why: verdict?.heard() ?? sentence(plainError(e).reason ?? "something went wrong while getting it") }
  } finally {
    clearTimeout(timer)
    verdict?.stop()
  }
}
