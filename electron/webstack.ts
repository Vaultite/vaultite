import { type BaseWindow, screen, type View, type WebContents, WebContentsView } from "electron"
import { z } from "zod"
import { AppWindow } from "./appwindow.ts"
import { cdp, cdpAnswer } from "./browser/cdp.ts"
import type { FocusEvent } from "./focusstep.ts"
import { QUIET } from "./quiet.ts"
import { NO_POINTER, pageHearsUser, type Passed, type Pointer, type PointerEvent, pointerStep, protocolAt, type Raise, type Role, stackOrder } from "./stack.ts"
import { MAC, type Page, pages } from "./webbase.ts"

const pointers = new WeakMap<AppWindow, Pointer>()
const pointerOf = (win: AppWindow) => pointers.get(win) ?? NO_POINTER

const pageViews = new WeakSet<WebContentsView>()

export function addPage(win: AppWindow, view: Page["view"]) {
  if (!(view instanceof WebContentsView)) return
  pageViews.add(view)
  restack(win, view)
}
export const putOn = (w: BaseWindow, view: Page["view"]) => { if (view instanceof WebContentsView) w.contentView.addChildView(view) }
export const takeOff = (win: BaseWindow, view: Page["view"]) => { if (view instanceof WebContentsView) win.contentView.removeChildView(view) }

export function restack(win: AppWindow, top?: WebContentsView) {
  if (win.isDestroyed()) return
  const full = new Set<Page["view"]>()
  for (const p of pages.values()) if (p.win === win && p.full && !p.player) full.add(p.view)
  const roleOf = (v: View): Role => v === win.view ? "window" : v instanceof WebContentsView && pageViews.has(v) ? (full.has(v) ? "full" : "page") : "chrome"
  const want = stackOrder(win.contentView.children, roleOf, pointerOf(win).raise, top)
  for (const [i, v] of want.entries()) if (win.contentView.children[i] !== v) win.contentView.addChildView(v, i)
}

export const userOver = (win: AppWindow) => pageHearsUser(pointerOf(win))

export const raise = (win: AppWindow, how: Raise) => { if (!win.isDestroyed()) run(win, { type: "raise", how }) }

export const pointer = (p: Page, e: Passed) => run(p.win, { type: "pass", page: p.id, kind: e.kind, button: e.button }, p, e)

let focusing: Promise<typeof import("./webfocus.ts")> | undefined
const focus = (win: AppWindow, e: FocusEvent) => void (focusing ??= import("./webfocus.ts")).then((f) => f.focusOn(win, e))

export function run(win: AppWindow, e: PointerEvent, p?: Page, m?: Passed) {
  if (e.type === "raise" || e.type === "gone") focus(win, e)
  else if (e.kind === "mouseDown" && pointerOf(win).raise === "through") focus(win, { type: "press", page: e.page })
  const r = pointerStep(pointerOf(win), e)
  pointers.set(win, r.to)
  for (const x of r.do) {
    if (x.do === "restack") restack(win)
    else if (x.do === "pinch") { if (MAC && !win.isDestroyed()) void import("./gestures.ts").then((g) => g.passPinch(win, x.on)) }
    else if (x.do === "hover") hover(win)
    else if (p && m) send(p, m, x.do === "send" ? x.buttons : null)
  }
}

/** The pointer resting over a page as the window goes over it (fingers leaving the trackpad) is told to the window's
 *  page, which then says what's under it. A quiet copy's pointer isn't the user's (quiet.ts). */
function hover(win: AppWindow) {
  if (!MAC || QUIET) return
  const at = screen.getCursorScreenPoint(), b = win.getContentBounds()
  if (at.x >= b.x && at.y >= b.y && at.x < b.x + b.width && at.y < b.y + b.height) win.webContents.sendInputEvent({ type: "mouseMove", x: at.x - b.x, y: at.y - b.y })
}

const CDP_TYPE = { mouseMove: "mouseMoved", mouseDown: "mousePressed", mouseUp: "mouseReleased", mouseWheel: "mouseWheel" } as const
const KEY_BITS = { alt: 1, control: 2, meta: 4, shift: 8 }

function send(p: Page, m: Passed, buttons: number | null) {
  const wc = p.view.webContents, zoom = p.win.webContents.getZoomFactor()
  const x = Math.round(m.x * zoom), y = Math.round(m.y * zoom)
  // (the click landed on the window's view, which macOS gave the keyboard: a press in the page takes it, as a real one does)
  if (m.kind === "mouseDown" && !wc.isFocused()) wc.focus()
  const direct = () => {
    if (m.kind === "mouseWheel") wc.sendInputEvent({ type: "mouseWheel", x, y, deltaX: -m.dx, deltaY: -m.dy, canScroll: true, modifiers: m.keys })
    else wc.sendInputEvent({ type: m.kind, x, y, button: m.button, clickCount: m.clickCount, modifiers: m.keys })
  }
  if (buttons === null || m.kind === "mouseLeave") return direct()
  // Over the DevTools protocol, which finds the frame under the pointer as the Mac's input does (sendInputEvent never
  // reaches a frame from another site, a captcha); it counts the page's CSS pixels, which its zoom and pinch multiply.
  const type = CDP_TYPE[m.kind], modifiers = m.keys.reduce((n, k) => n | KEY_BITS[k], 0)
  inOrder(wc, async () => {
    const { k, ...at } = protocolAt(m, zoom, wc.getZoomFactor(), await pinchOf(wc))
    const params = type === "mouseWheel" ? { type, ...at, modifiers, deltaX: m.dx * k, deltaY: m.dy * k }
      : type === "mouseMoved" ? { type, ...at, modifiers, button: buttons ? (buttons & 1 ? "left" : buttons & 2 ? "right" : "middle") : "none", buttons }
      : { type, ...at, modifiers, button: m.button, buttons, clickCount: m.clickCount }
    void cdp(wc, "Input.dispatchMouseEvent", params).catch(direct)
  })
}

const queued = new WeakMap<WebContents, Promise<void>>()
function inOrder(wc: WebContents, send: () => Promise<void>) {
  queued.set(wc, (queued.get(wc) ?? Promise.resolve()).then(send).catch(() => {}))
}

const METRICS = z.object({ cssVisualViewport: z.object({ scale: z.number().catch(1) }) })
const PINCH_MS = 250
const pinches = new WeakMap<WebContents, { scale: number; at: number }>()
async function pinchOf(wc: WebContents) {
  const had = pinches.get(wc)
  if (had && Date.now() - had.at < PINCH_MS) return had.scale
  const scale = await cdpAnswer(wc, METRICS, "Page.getLayoutMetrics").then((r) => r.cssVisualViewport.scale || 1, () => had?.scale ?? 1)
  pinches.set(wc, { scale, at: Date.now() })
  return scale
}
