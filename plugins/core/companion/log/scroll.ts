import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"

const END = 48, LATEST = 320, NEAR_TOP = 900, PILL_ROOM = 28

function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p
  return null
}
const boxOf = (root: HTMLElement | null) => (root ? scrollerOf(root) : null)
const below = (box: HTMLElement, root: HTMLElement) => root.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom
const above = (box: HTMLElement, root: HTMLElement) => box.getBoundingClientRect().top - root.getBoundingClientRect().top
const toEnd = (box: HTMLElement, root: HTMLElement) => box.scrollBy({ top: Math.max(0, below(box, root)) })

type Held = { key: string; top: number }
function holdFirst(root: HTMLElement): Held | null {
  const anchor = root.querySelector<HTMLElement>("[data-entry]")
  return anchor ? { key: anchor.dataset.entry ?? "", top: anchor.getBoundingClientRect().top } : null
}

export function useAnchored(root: RefObject<HTMLElement | null>, key: string, first: string, more: () => boolean) {
  const end = useRef(true), held = useRef<Held | null>(null), asks = useRef(more), [away, setAway] = useState(false)
  useLayoutEffect(() => { asks.current = more })
  const look = useRef(() => {})
  useEffect(() => {
    const el = root.current, box = boxOf(el)
    if (!box || !el) return
    look.current = () => {
      const d = below(box, el)
      end.current = d < END
      setAway(d > LATEST)
      if (above(box, el) < NEAR_TOP && asks.current()) held.current = holdFirst(el)
    }
    const on = () => look.current()
    box.addEventListener("scroll", on, { passive: true })
    const ro = new ResizeObserver(() => { if (end.current) toEnd(box, el) })
    ro.observe(box)
    ro.observe(el)
    return () => { box.removeEventListener("scroll", on); ro.disconnect() }
  }, [root])
  useLayoutEffect(() => {
    const el = root.current, box = boxOf(el), h = held.current
    if (!box || !el) return
    if (h && first !== h.key) {
      const was = el.querySelector<HTMLElement>(`[data-entry="${CSS.escape(h.key)}"]`)
      if (was) box.scrollBy({ top: was.getBoundingClientRect().top - h.top })
      held.current = null
    } else if (end.current) toEnd(box, el)
  }, [key, first, root])
  const latest = () => { const el = root.current, box = boxOf(el); if (box && el) { end.current = true; box.scrollBy({ top: below(box, el), behavior: "smooth" }) } }
  return { away, latest, look: () => look.current() }
}

export function useDayInView(root: RefObject<HTMLElement | null>, top: number) {
  const [day, setDay] = useState("")
  useEffect(() => {
    const box = boxOf(root.current)
    if (!box) return
    let soon = 0
    const look = () => {
      soon = 0
      const at = box.getBoundingClientRect().top + top, labels = [...(root.current?.querySelectorAll<HTMLElement>("[data-day]") ?? [])]
      const next = labels.find((l) => l.getBoundingClientRect().bottom >= at), close = !!next && next.getBoundingClientRect().top - at < PILL_ROOM
      setDay(close ? "" : labels.filter((l) => l.getBoundingClientRect().bottom < at).at(-1)?.textContent ?? "")
    }
    const on = () => { soon ||= requestAnimationFrame(look) }
    box.addEventListener("scroll", on, { passive: true })
    return () => { box.removeEventListener("scroll", on); cancelAnimationFrame(soon) }
  }, [root, top])
  return day
}

export function useRing(root: RefObject<HTMLElement | null>) {
  const [ringed, setRinged] = useState<string | undefined>(undefined)
  useEffect(() => { if (!ringed) return; const t = setTimeout(() => setRinged(undefined), 1200); return () => clearTimeout(t) }, [ringed])
  const ring = (id: string) => {
    const card = root.current?.querySelector<HTMLElement>(`[data-session="${CSS.escape(id)}"]`)
    if (!card) return
    card.scrollIntoView({ block: "center", behavior: "smooth" })
    setRinged(id)
  }
  return { ringed, ring }
}

function roomLeft(log: HTMLElement): number | null {
  const panel = log.closest<HTMLElement>("[data-panel]"), body = panel?.parentElement, box = panel?.querySelector<HTMLElement>("[data-panel-scroll]")
  if (!panel || !body || !box) return null
  const cs = getComputedStyle(body), others = [...body.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c !== panel)
  const taken = others.reduce((n, c) => n + c.getBoundingClientRect().height, 0), chrome = panel.getBoundingClientRect().height - box.getBoundingClientRect().height
  return Math.floor(body.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - taken - chrome)
}

export function useFill(root: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const log = root.current?.closest<HTMLElement>("[data-log]"), body = log?.closest("[data-panel]")?.parentElement
    if (!on || !log || !body) return
    const fit = () => { const h = roomLeft(log); log.style.minHeight = h && h > 0 ? `${h}px` : "" }
    const ro = new ResizeObserver(fit)
    ro.observe(body)
    for (const c of body.children) if (!c.contains(log)) ro.observe(c)
    fit()
    return () => { ro.disconnect(); log.style.minHeight = "" }
  }, [root, on])
}
