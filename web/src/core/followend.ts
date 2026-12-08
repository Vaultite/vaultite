// Chat apps' rule: only the user's own input lets go of the end; a scroll the page makes (rows measured) is undone.
import { useEffect, useMemo, useRef, useState, type RefObject } from "react"
import { moves } from "@/core/animation"

const END = 48, MEANT_MS = 400, FAR = 1.5
const UP_KEYS = new Set(["ArrowUp", "PageUp", "Home", "Tab"])
const LET_GO = ["pointerup", "pointercancel", "touchend", "touchcancel"]

type Follow = {
  latest: () => void
  stickFromNextChange: () => void
  followNow: () => void
  holdGrowthFor: (ms: number) => void
  leaveForAbove: () => void
  following: () => boolean
  stop: () => void
}
type EndOf = "box" | "sharedBoxContent"
type Options = { away?: number; onAway?: (away: boolean) => void; glide?: () => boolean; end?: EndOf }

const scrollsUpItself = (t: EventTarget | null, box: HTMLElement) => {
  for (let el = t instanceof Element ? t : null; el && el !== box; el = el.parentElement)
    if (el.scrollTop > 0 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true
  return false
}

function userInput(box: HTMLElement, wheeledUp: () => void) {
  let meantAt = 0, pressed = false
  const mark = () => { meantAt = performance.now() }
  const onWheel = (e: WheelEvent) => { mark(); if (e.deltaY < 0 && box.scrollTop > 0 && !scrollsUpItself(e.target, box)) wheeledUp() }
  const onKey = (e: KeyboardEvent) => { if (UP_KEYS.has(e.key) || (e.key === " " && e.shiftKey)) mark() }
  const onDown = (e: PointerEvent) => { if (e.target === box || e.button === 1) { mark(); pressed = true } }
  const onTouch = () => { mark(); pressed = true }
  const onUp = () => { if (pressed) mark(); pressed = false }
  box.addEventListener("wheel", onWheel, { passive: true })
  box.addEventListener("keydown", onKey, true)
  box.addEventListener("pointerdown", onDown, true)
  box.addEventListener("touchstart", onTouch, { passive: true })
  for (const t of LET_GO) addEventListener(t, onUp, true)
  return {
    meant: () => pressed || performance.now() - meantAt < MEANT_MS,
    forget: () => { meantAt = 0 },
    stop: () => {
      box.removeEventListener("wheel", onWheel); box.removeEventListener("keydown", onKey, true); box.removeEventListener("pointerdown", onDown, true)
      box.removeEventListener("touchstart", onTouch)
      for (const t of LET_GO) removeEventListener(t, onUp, true)
    },
  }
}

function followEnd(box: HTMLElement, content: HTMLElement, { away = 320, onAway, glide: glides, end = "box" }: Options): Follow {
  let on = true, last = box.scrollTop, heldTill = 0, frame = 0, wasAway = false
  const gap = () => Math.max(0, end === "box" ? box.scrollHeight - box.scrollTop - box.clientHeight
    : content.getBoundingClientRect().bottom - (box.getBoundingClientRect().top + box.clientTop + box.clientHeight))
  const atMost = () => box.scrollTop + box.clientHeight >= box.scrollHeight - 1
  const tell = () => { const a = !on && gap() > away; if (a !== wasAway) { wasAway = a; onAway?.(a) } }
  const set = (top: number) => { box.scrollTop = top; last = box.scrollTop }
  const letGo = () => { on = false; cancelAnimationFrame(frame); frame = 0 }
  const input = userInput(box, letGo)
  const look = () => {
    const top = box.scrollTop, up = top < last - 1
    last = top
    if (up && input.meant()) { if (gap() >= END) letGo() } else if (up && on) set(top + gap())
    if (gap() < END || atMost()) on = true
    tell()
  }
  const step = () => {
    frame = 0
    const d = gap()
    if (!on || d < 1) return
    set(box.scrollTop + (d > box.clientHeight * FAR || !moves() ? d : Math.max(1, Math.ceil(d * 0.2))))
    if (!atMost()) frame = requestAnimationFrame(step)
  }
  const glide = () => { frame ||= requestAnimationFrame(step) }
  const pin = () => {
    look()
    if (!on || performance.now() < heldTill) return
    if (glides?.()) glide()
    else set(box.scrollTop + gap())
  }
  const sized = new ResizeObserver(pin)
  sized.observe(box)
  sized.observe(content)
  box.addEventListener("scroll", look, { passive: true })
  return {
    latest: () => { on = true; heldTill = 0; input.forget(); tell(); glide() },
    stickFromNextChange: () => { on = true; heldTill = 0 },
    followNow: pin,
    holdGrowthFor: (ms) => { heldTill = performance.now() + ms },
    leaveForAbove: () => { letGo(); tell() },
    following: () => on,
    stop: () => { sized.disconnect(); cancelAnimationFrame(frame); box.removeEventListener("scroll", look); input.stop() },
  }
}

export function useFollowEnd(box: () => HTMLElement | null, content: RefObject<HTMLElement | null>, drawn: boolean, options: Omit<Options, "onAway"> = {}) {
  const [away, setAway] = useState(false)
  const made = useRef<Follow | null>(null), opts = useRef(options)
  useEffect(() => { opts.current = options })
  useEffect(() => {
    const b = box(), c = content.current
    if (!drawn || !b || !c) return
    const f = made.current = followEnd(b, c, { away: opts.current.away, end: opts.current.end, glide: () => opts.current.glide?.() ?? false, onAway: setAway })
    return () => { f.stop(); made.current = null; setAway(false) }
  }, [drawn]) // eslint-disable-line react-hooks/exhaustive-deps -- box and content are found again when drawn changes
  const fns = useMemo(() => ({
    latest: () => made.current?.latest(),
    stickFromNextChange: () => made.current?.stickFromNextChange(),
    followNow: () => made.current?.followNow(),
    holdGrowthFor: (ms: number) => made.current?.holdGrowthFor(ms),
    leaveForAbove: () => made.current?.leaveForAbove(),
    following: () => made.current?.following() ?? true,
  }), [])
  return useMemo(() => ({ ...fns, away }), [fns, away])
}
