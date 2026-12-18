import type { WebContents } from "electron"
import { AppWindow } from "./appwindow.ts"
import { pageHeld, watchedElsewhere } from "./browser/engine.ts"
import { shown, type Spot, type SpotEffect, type SpotEvent, spotStep } from "./pagespot.ts"
import type { WebRect } from "./webwire.ts"
import { type Page, pages } from "./webbase.ts"
import { addPage } from "./webstack.ts"

/** Off the window but shown: a hidden view stops drawing at its next cross-site load. */
const PARKED = { x: -40000, y: 0, width: 1280, height: 800 }
/** Its spot now (read again after a `move`, which narrowing doesn't see). */
const spotOf = (p: Page): Spot => p.spot
export function move(p: Page, e: SpotEvent) {
  if (p.card) return
  if (e.type !== "hide" && p.view.webContents.isDestroyed()) return
  const r = spotStep(p.spot, e)
  p.spot = r.to
  for (const d of r.do) SPOT_DOES[d](p)
}
const SPOT_DOES: Record<SpotEffect, (p: Page) => void> = {
  "show": (p) => p.view.setVisible(true),
  "hide": (p) => p.view.setVisible(false),
  "throttle": (p) => p.view.webContents.setBackgroundThrottling(true),
  "unthrottle": (p) => p.view.webContents.setBackgroundThrottling(false),
  "to-parked": (p) => p.view.setBounds(PARKED),
  "to-fill": (p) => {
    const [width, height] = (p.player ?? p.win).getContentSize()
    round(p, 0)
    p.view.setBounds({ x: 0, y: 0, width, height })
  },
  "to-tab": (p) => {
    if (!p.want) return
    if (keyboardFrom.get(p.win) === p.id) keyboardFrom.delete(p.win)
    // (the window's page may be zoomed, ⌘+: its CSS pixels are that many of the window's)
    const z = p.win.webContents.getZoomFactor(), rect = p.want
    // Snap shared edges once. Rounding the size separately can leave the far edge a whole point short.
    const x = Math.round(rect.x * z), y = Math.round(rect.y * z)
    const width = Math.round((rect.x + rect.width) * z) - x, height = Math.round((rect.y + rect.height) * z) - y
    round(p, Math.round((rect.radius ?? 0) * z))
    p.view.setBounds({ x, y, width, height })
  },
  "raise": (p) => addPage(p.win, p.view),
  "unfocus": (p) => { if (p.view.webContents.isFocused() && !p.win.isDestroyed()) p.win.webContents.focus() },
  "keys-out": (p) => {
    p.hadFocus = p.view.webContents.isFocused()
    if (p.hadFocus) { p.win.webContents.focus(); keyboardFrom.set(p.win, p.id) }
  },
  "see": (p) => void seeDraws(p),
}
export async function wake(p: Page) {
  if (p.spot.at === "resting") move(p, { type: "park", now: Date.now() })
  const left = (p.spot.at === "parked" ? p.spot.woke : 0) + 100 - Date.now()
  if (left > 0) await new Promise<void>((done) => setTimeout(done, left))
  if (p.spot.at === "parked" && Date.now() - (p.drew ?? 0) > SEEN_MS) await seeDraws(p)
}
const pageGone = (wc: WebContents | undefined) => !wc || wc.isDestroyed()
const mainFrameLoaded = (wc: WebContents, ms: number) => (!wc.isLoadingMainFrame() ? Promise.resolve(true) : new Promise<boolean>((done) => {
  const end = () => { clearTimeout(t); wc.removeListener("did-stop-loading", end); done(!wc.isDestroyed() && !wc.isLoadingMainFrame()) }
  const t = setTimeout(end, ms)
  wc.once("did-stop-loading", end)
}))
async function askPage(wc: WebContents | undefined, code: string, ms: number) {
  if (!wc || wc.isDestroyed()) return null
  const until = Date.now() + ms
  if (!await mainFrameLoaded(wc, ms) || wc.isDestroyed()) return null
  return Promise.race([new Promise<null>((done) => setTimeout(done, Math.max(0, until - Date.now()), null)), wc.executeJavaScriptInIsolatedWorld(1018, [{ code }]).catch(() => null)])
}
const frameIn = async (wc: WebContents | undefined, ms: number) => (await askPage(wc, "new Promise((done) => requestAnimationFrame(() => done(true)))", ms)) === true
const SEEN_MS = 5000
const seeDraws = (p: Page) => (p.seeing ??= drawing(p).finally(() => { p.seeing = undefined }))
const seenDrawing = (p: Page) => { p.drew = Date.now(); p.mayBeStale = false; p.drewOwnPage = true }
/** A page that stopped drawing for good (Electron on a Mac keeps its widget shown, not its compositor; one that came in out
 *  of sight or moved windows) shows its last picture, maybe the site before: it's hidden, then shown again, which shows both. */
async function drawing(p: Page) {
  const wc: WebContents | undefined = p.view.webContents
  if (pageGone(wc)) return
  if (await frameIn(wc, p.drawn ? 300 : 2000)) return seenDrawing(p)
  if ((!p.drawn && !p.mayBeStale) || p.player || p.spot.at === "resting" || p.spot.at === "hidden" || !p.view.getVisible() || pageGone(wc)) return
  const parked = p.spot.at === "parked", throttled = wc.getBackgroundThrottling()
  if (parked) move(p, { type: "rest" })
  else { p.view.setVisible(false); wc.setBackgroundThrottling(true) }
  for (const until = Date.now() + 1000; Date.now() < until;) {
    if (await askPage(wc, "document.visibilityState", 200) === "hidden") break
    await new Promise((done) => setTimeout(done, 30))
  }
  if (pageGone(wc)) return
  if (parked && spotOf(p).at === "resting") move(p, { type: "park", now: Date.now() })
  else if (!parked && shown(p.spot) && !p.view.getVisible() && !p.player) { wc.setBackgroundThrottling(throttled); p.view.setVisible(true) }
  if (await frameIn(wc, 1000)) seenDrawing(p)
  else p.drew = Date.now()
}
export function docCameIn(p: Page) {
  if (p.card) return
  p.drew = undefined
  p.drewOwnPage = false
  if (shown(p.spot) && p.view.getVisible() && !p.win.isDestroyed() && p.win.isFocused()) return
  p.mayBeStale = true
  if (shown(p.spot)) setTimeout(() => { if (p.mayBeStale && shown(p.spot)) void seeDraws(p) }, STALE_CHECK_MS).unref()
}
const STALE_CHECK_MS = 1500
export const seeShown = (win: AppWindow) => { for (const p of pages.values()) if (p.win === win && (p.drawn || p.mayBeStale) && shown(p.spot)) void seeDraws(p) }
export const keysBackIfUnseen = (p: Page) => { if (!shown(p.spot) && !p.player) SPOT_DOES.unfocus(p) }
const keepsDrawing = (p: Page) => !!p.drawn || watchedElsewhere(p.id)
export const stow = (p: Page) => move(p, { type: "stow", drawn: keepsDrawing(p), now: Date.now() })

export const keyboardFrom = new WeakMap<AppWindow, number>()

export function place(p: Page, rect: WebRect | null) {
  p.want = rect && rect.width >= 2 && rect.height >= 2 ? rect : null
  fit(p)
}

export function fit(p: Page) {
  const fill = p.player ?? (p.full ? p.win : null)
  if (fill?.isDestroyed()) return
  const held = pageHeld(p.id)
  if (held) p.drawn = true
  move(p, { type: "fit", fill: !!fill, rect: !p.agent && !held && !!p.want, drawn: keepsDrawing(p), mayBeStale: !!p.mayBeStale, now: Date.now() })
}
const round = (p: Page, r: number) => { if ((p.radius ?? 0) !== r) { p.radius = r; p.view.setBorderRadius(r) } }
