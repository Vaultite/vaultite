import type { WebContents } from "electron"
import { z } from "zod"
import { cdp } from "./cdp.ts"
import { eachPage, type EnginePage, handle } from "./engine.ts"
import { inWorld } from "./pagetree.ts"

const SHADE = z.object({
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  alpha: z.number().min(0).max(1),
  ms: z.number().min(0).max(1000).catch(0),
}).nullable().catch(null)
type Shade = z.infer<typeof SHADE>

const UNKNOWN = -1
type State = { p: EnginePage; wc: WebContents; want: Shade; full: boolean; picturing: number; drawn: number; on: boolean; queue: Promise<void> }
const byPage = new Map<number, State>()
const byContents = new Map<number, State>()

const ANY_VIEWPORT = { x: 0, y: 0, width: 1e5, height: 1e5 }
const STEP_MS = 30

const target = (s: State) => (s.want && !s.full && !s.picturing ? s.want.alpha : 0)
const rgb = (hex: string) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) })

async function draw(s: State, alpha: number) {
  if (alpha <= 0) {
    if (!s.on) return
    s.on = false
    await cdp(s.wc, "Overlay.hideHighlight")
    await cdp(s.wc, "Overlay.disable")
    await cdp(s.wc, "DOM.disable")
    return
  }
  if (!s.on) {
    await cdp(s.wc, "DOM.enable")
    await cdp(s.wc, "Overlay.enable")
    s.on = true
  }
  await cdp(s.wc, "Overlay.highlightRect", { ...ANY_VIEWPORT, color: { ...rgb(s.want?.color ?? "#000000"), a: +alpha.toFixed(3) } })
}

async function settle(s: State, eased: boolean) {
  if (s.wc.isDestroyed()) return
  const to = target(s), from = s.drawn
  if (to === from) return
  const steps = eased && from >= 0 && s.want ? Math.min(8, Math.floor(s.want.ms / STEP_MS)) : 0
  try {
    for (let i = 1; i <= steps; i++) {
      if (target(s) !== to) return settle(s, true)
      const between = from + (to - from) * (i / (steps + 1))
      await draw(s, between)
      s.drawn = between
      await new Promise((done) => setTimeout(done, STEP_MS))
    }
    await draw(s, to)
    s.drawn = to
  } catch {
    s.drawn = UNKNOWN
    s.on = false
  }
}
const tell = (s: State, eased = true) => (s.queue = s.queue.then(() => settle(s, eased)))

eachPage((p) => {
  const s: State = { p, wc: p.wc, want: null, full: false, picturing: 0, drawn: 0, on: false, queue: Promise.resolve() }
  const wcId = p.wc.id
  byPage.set(p.id, s)
  byContents.set(wcId, s)
  p.wc.once("destroyed", () => { byPage.delete(p.id); byContents.delete(wcId) })
  p.wc.on("did-navigate", () => { if (s.drawn !== 0) { s.drawn = UNKNOWN; void tell(s, false) } })
  p.wc.on("enter-html-full-screen", () => { s.full = true; void tell(s, false) })
  p.wc.on("leave-html-full-screen", () => { s.full = false; void tell(s, false) })
  p.wc.debugger.on("detach", () => { s.on = false; if (s.drawn !== 0) s.drawn = UNKNOWN })
})

handle("shade:set", (win, id, shade) => {
  const s = byPage.get(Number(id))
  if (!s || s.p.win !== win || s.wc.isDestroyed()) return
  const want = SHADE.parse(shade)
  if (JSON.stringify(want) === JSON.stringify(s.want)) return
  s.want = want
  void tell(s)
})

const twoFramesDrawn = (wc: WebContents) => Promise.race([
  inWorld(wc, "new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))").catch(() => undefined),
  new Promise((done) => setTimeout(done, 150)),
])

export async function pictureOf<T>(wc: WebContents, take: () => Promise<T>): Promise<T> {
  const s = byContents.get(wc.id)
  if (!s || (!s.on && s.drawn === 0)) return take()
  s.picturing++
  try {
    await tell(s, false)
    await twoFramesDrawn(wc)
    return await take()
  } finally {
    s.picturing--
    void tell(s, false)
  }
}
