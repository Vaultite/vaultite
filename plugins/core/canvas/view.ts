import { useEffect, useRef, useState, type RefObject } from "react"
import { onPinch } from "@vaultite"
import { smoothFlight, zoomAbout, type View } from "./geometry"

const TINY_K = 0.3, MANY = 100
export type Rect = { x0: number; y0: number; x1: number; y1: number }

function glide(from: View, to: View, w: number, h: number) {
  const c0 = { x: (w - from.x) / from.k, y: (h - from.y) / from.k }, c1 = { x: (w - to.x) / to.k, y: (h - to.y) / to.k }
  return { ms: 240, at: (p: number): View => {
    const e = 1 - Math.pow(1 - p, 3), k = from.k * Math.pow(to.k / from.k, e)
    return { k, x: w - (c0.x + (c1.x - c0.x) * e) * k, y: h - (c0.y + (c1.y - c0.y) * e) * k }
  } }
}

function journey(from: View, to: View, w: number, h: number) {
  const way = smoothFlight(from, to, w, h)
  return { ms: Math.max(450, Math.min(1100, 400 + 260 * way.length)), at: (p: number) => way.at(p < 0.5 ? 4 * p ** 3 : 1 - Math.pow(2 - 2 * p, 3) / 2) }
}

export function useView() {
  const box = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const inkLayer = useRef<SVGSVGElement>(null)
  const zoomLabel = useRef<HTMLSpanElement>(null)
  const viewRef = useRef<View>({ x: 0, y: 0, k: 1 })
  const [win, setWin] = useState<Rect | null>(null)
  const winRef = useRef(win)
  // oxlint-disable-next-line react/refs -- cull runs between renders and reads the window it just set
  winRef.current = win
  const cullFrame = useRef(0)
  const cull = () => {
    cullFrame.current = 0
    const el = box.current
    if (!el) return
    const v = viewRef.current, w = el.clientWidth / v.k, h = el.clientHeight / v.k
    const seen = { x0: -v.x / v.k, y0: -v.y / v.k, x1: -v.x / v.k + w, y1: -v.y / v.k + h }
    const cur = winRef.current
    if (cur && seen.x0 >= cur.x0 && seen.y0 >= cur.y0 && seen.x1 <= cur.x1 && seen.y1 <= cur.y1 && cur.x1 - cur.x0 < 4 * w) return
    const next = { x0: seen.x0 - w, y0: seen.y0 - h, x1: seen.x1 + w, y1: seen.y1 + h }
    winRef.current = next
    setWin(next)
  }
  const bar = useRef<HTMLDivElement>(null)
  const barAt = useRef<{ x: number; top: number; bottom: number; above?: number } | null>(null)
  const placeBar = () => {
    const el = bar.current, at = barAt.current, root = box.current
    if (!el || !at || !root) return
    const v = viewRef.current, w = el.offsetWidth, h = el.offsetHeight, gap = 10
    let y = at.top * v.k + v.y - h - gap - (at.above ?? 0)
    if (y < gap) y = at.bottom * v.k + v.y + gap
    if (y + h > root.clientHeight - gap) y = gap
    const x = Math.max(gap, Math.min(root.clientWidth - w - gap, at.x * v.k + v.x - w / 2))
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
  }
  // Setting --k restyles every element on the board, and moving it repaints them: with many cards, once it pauses.
  const restTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rest = () => {
    restTimer.current = null
    const el = box.current, k = viewRef.current.k
    stage.current?.style.removeProperty("will-change")
    if (!el || el.style.getPropertyValue("--k") === String(k)) return
    el.style.setProperty("--k", String(k))
    el.toggleAttribute("data-canvas-tiny", k < TINY_K)
  }
  const paint = () => {
    const v = viewRef.current, el = box.current, st = stage.current
    if (!el || !st) return
    st.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`
    const label = `${Math.round(v.k * 100)}%`
    if (zoomLabel.current && zoomLabel.current.textContent !== label) zoomLabel.current.textContent = label
    if (restTimer.current) clearTimeout(restTimer.current)
    if (st.childElementCount + (inkLayer.current?.childElementCount ?? 0) < MANY) rest()
    else {
      st.style.willChange = "transform"
      restTimer.current = setTimeout(rest, 120)
    }
    placeBar()
    if (!cullFrame.current) cullFrame.current = requestAnimationFrame(cull)
  }
  const anim = useRef(0)
  const stopAnimation = () => { if (anim.current) { cancelAnimationFrame(anim.current); anim.current = 0 } }
  const setView = (v: View) => { stopAnimation(); viewRef.current = v; paint() }
  const positionBar = (at: typeof barAt.current) => {
    barAt.current = at
    placeBar()
    const label = zoomLabel.current, value = `${Math.round(viewRef.current.k * 100)}%`
    if (label && label.textContent !== value) label.textContent = value
  }
  const animateTo = (to: View, travel = false) => {
    const el = box.current
    if (!el) return
    if (anim.current) cancelAnimationFrame(anim.current)
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setView(to)
    const move = travel ? journey(viewRef.current, to, el.clientWidth, el.clientHeight) : glide(viewRef.current, to, el.clientWidth / 2, el.clientHeight / 2)
    const t0 = performance.now()
    const tick = (t: number) => {
      const p = Math.max(0, Math.min(1, (t - t0) / move.ms))
      viewRef.current = p >= 1 ? to : move.at(p)
      paint()
      anim.current = p < 1 ? requestAnimationFrame(tick) : 0
    }
    anim.current = requestAnimationFrame(tick)
  }
  useEffect(() => () => { cancelAnimationFrame(anim.current); cancelAnimationFrame(cullFrame.current); if (restTimer.current) clearTimeout(restTimer.current) }, [])
  return { box, stage, inkLayer, zoomLabel, viewRef, win, winRef, cull, bar, positionBar, paint, stopAnimation, setView, animateTo }
}

export function useWheel(box: RefObject<HTMLDivElement | null>, embed: boolean, viewRef: RefObject<View>, setView: (v: View) => void) {
  useEffect(() => {
    const el = box.current
    if (!el || embed) return
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || (e.target instanceof Element && e.target.closest("[data-scrolls], [data-editing]"))) return
      e.preventDefault()
      const v = viewRef.current
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1
      const side = e.shiftKey && !e.deltaX
      setView({ ...v, x: v.x - (side ? e.deltaY : e.deltaX) * unit, y: v.y - (side ? 0 : e.deltaY) * unit })
    }
    el.addEventListener("wheel", wheel, { passive: false })
    const unpinch = onPinch(el, { zoom: (by, at) => {
      const v = viewRef.current, r = el.getBoundingClientRect()
      setView(zoomAbout(v, v.k * by, at.x - r.left, at.y - r.top))
    } })
    return () => { el.removeEventListener("wheel", wheel); unpinch() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embed])
}
