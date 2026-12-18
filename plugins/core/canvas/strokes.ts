import type { RefObject } from "react"
import { hiddenIn, newId, type CanvasDoc } from "./codec"
import { inkNear, inkThrough, isInk, simplify, type InkPt, type Pen } from "./ink"
import { inkPath } from "./inkpath"
import { inkLook } from "./look"
import type { Pt, View } from "./geometry"

const FOLLOW = 0.6, LOOSE_PX = 0.5, STEP_PX = 0.5, REACH_PX = 6, FINGER_PX = 12

export type Sheet = {
  box: RefObject<HTMLDivElement | null>; wet: RefObject<SVGSVGElement | null>
  viewRef: RefObject<View>; docRef: RefObject<CanvasDoc>
}
type Under = { pointer: number; type: string; left: number; top: number }
type Line = Under & { kind: "line"; pen: Pen; pts: InkPt[]; tip: InkPt }
type Rub = Under & { kind: "rub"; gone: Set<string>; last: Pt }
export type Underway = Line | Rub

function at({ viewRef: { current: v } }: Sheet, s: Under, e: { clientX: number; clientY: number }): Pt {
  return { x: (e.clientX - s.left - v.x) / v.k, y: (e.clientY - s.top - v.y) / v.k }
}
function under(sheet: Sheet, e: PointerEvent): Under {
  const r = sheet.box.current!.getBoundingClientRect()
  return { pointer: e.pointerId, type: e.pointerType, left: r.left, top: r.top }
}

export const dry = ({ wet }: Sheet) => wet.current?.querySelector("path")?.setAttribute("d", "")
function paint({ wet, viewRef: { current: v } }: Sheet, s: Line) {
  const path = wet.current?.querySelector("path")
  if (!path) return
  const { d, filled } = inkPath([...s.pts, s.tip], s.pen.size), { color, opacity } = inkLook(s.pen)
  path.parentElement!.setAttribute("transform", `translate(${v.x} ${v.y}) scale(${v.k})`)
  path.setAttribute("d", d)
  path.style.cssText = `opacity:${opacity};` + (filled ? `fill:${color};stroke:none` : `fill:none;stroke:${color};stroke-width:${s.pen.size}`)
}

export function startLine(sheet: Sheet, e: PointerEvent, pen: Pen): Line {
  const s = under(sheet, e), tip: InkPt = at(sheet, s, e)
  if (e.pointerType === "pen" && pen.tool !== "highlighter") tip.p = e.pressure
  const line: Line = { ...s, kind: "line", pen, pts: [tip], tip }
  paint(sheet, line)
  return line
}

export function followLine(sheet: Sheet, s: Line, e: PointerEvent) {
  const burst = e.getCoalescedEvents?.() ?? [], ease = (a: number, b: number) => a + (b - a) * FOLLOW
  for (const one of burst.length ? burst : [e]) {
    const last = s.pts[s.pts.length - 1], p = at(sheet, s, one)
    const next: InkPt = { x: ease(last.x, p.x), y: ease(last.y, p.y) }
    s.tip = p
    if (last.p !== undefined) s.tip.p = next.p = ease(last.p, one.pressure)
    if (Math.hypot(next.x - last.x, next.y - last.y) * sheet.viewRef.current.k >= STEP_PX) s.pts.push(next)
  }
  paint(sheet, s)
}

export function withLine({ viewRef, docRef: { current: doc } }: Sheet, s: Line): CanvasDoc {
  const pts = simplify(s.pts.length > 1 ? [...s.pts, s.tip] : s.pts, LOOSE_PX / viewRef.current.k, s.pen.size)
  const taken = new Set([...doc.nodes, ...doc.edges].map((x) => x.id))
  return { ...doc, nodes: [...doc.nodes, inkThrough(newId(taken), pts, s.pen)] }
}

const drawnAs = ({ box }: Sheet, id: string) => box.current?.querySelector(`[data-canvas-ink] [data-canvas-node="${CSS.escape(id)}"]`)

export function startRub(sheet: Sheet, e: PointerEvent): Rub {
  const s = under(sheet, e), rub: Rub = { ...s, kind: "rub", gone: new Set(), last: at(sheet, s, e) }
  followRub(sheet, rub, e)
  return rub
}

export function followRub(sheet: Sheet, s: Rub, e: PointerEvent) {
  const doc = sheet.docRef.current, hidden = hiddenIn(doc), to = at(sheet, s, e)
  const reach = (s.type === "touch" ? FINGER_PX : REACH_PX) / sheet.viewRef.current.k
  for (const n of doc.nodes) {
    if (!isInk(n) || s.gone.has(n.id) || hidden.has(n.id) || !inkNear(n, s.last, to, reach)) continue
    s.gone.add(n.id)
    drawnAs(sheet, n.id)?.setAttribute("data-erasing", "")
  }
  s.last = to
}

export function unrub(sheet: Sheet, s: Rub) {
  for (const id of s.gone) drawnAs(sheet, id)?.removeAttribute("data-erasing")
}
