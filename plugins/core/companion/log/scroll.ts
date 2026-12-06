import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"
import { keepAnchored, type Virtual } from "@vaultite"

const END = 48, LATEST = 320, NEAR_TOP = 900, PILL_ROOM = 36

function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p
  return null
}
const boxOf = (root: HTMLElement | null) => (root ? scrollerOf(root) : null)
const below = (box: HTMLElement, root: HTMLElement) => root.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom
const above = (box: HTMLElement, root: HTMLElement) => box.getBoundingClientRect().top - root.getBoundingClientRect().top
const toEnd = (box: HTMLElement, root: HTMLElement) => box.scrollBy({ top: Math.max(0, below(box, root)) })

export function useAnchored(root: RefObject<HTMLElement | null>, list: RefObject<HTMLElement | null>, key: string, more: () => boolean, drawn: boolean) {
  const end = useRef(true), asks = useRef(more), [away, setAway] = useState(false), look = useRef(() => {})
  useLayoutEffect(() => { asks.current = more })
  useEffect(() => {
    const el = root.current, box = boxOf(el)
    if (!box || !el) return
    look.current = () => {
      const d = below(box, el)
      end.current = d < END
      setAway(d > LATEST)
      if (above(box, el) < NEAR_TOP) asks.current()
    }
    const on = () => look.current()
    box.addEventListener("scroll", on, { passive: true })
    const ro = new ResizeObserver(() => { if (end.current) toEnd(box, el) })
    ro.observe(box)
    ro.observe(el)
    return () => { box.removeEventListener("scroll", on); ro.disconnect() }
  }, [root])
  useEffect(() => (drawn && list.current ? keepAnchored(list.current, "[data-vi], [data-spacer]") : undefined), [list, drawn])
  useLayoutEffect(() => {
    const el = root.current, box = boxOf(el)
    if (box && el && end.current) toEnd(box, el)
  }, [key, root])
  const latest = () => { const el = root.current, box = boxOf(el); if (box && el) { end.current = true; box.scrollBy({ top: below(box, el), behavior: "smooth" }) } }
  return { away, latest, look: () => look.current() }
}

function pillAt(rows: HTMLElement[], at: number) {
  const first = rows.find((r) => r.getBoundingClientRect().bottom > at)
  if (!first || first.hasAttribute("data-day-row")) return ""
  const label = rows.find((r) => r.hasAttribute("data-day-row") && r.getBoundingClientRect().top >= at)
  if (label && label.getBoundingClientRect().top - at < PILL_ROOM) return ""
  return first.dataset.dayOf ?? ""
}

export function useDayInView(root: RefObject<HTMLElement | null>, top: number) {
  const [day, setDay] = useState("")
  useEffect(() => {
    const box = boxOf(root.current)
    if (!box) return
    let soon = 0
    const look = () => {
      soon = 0
      if (box.scrollTop <= 0) return setDay("")
      setDay(pillAt([...(root.current?.querySelectorAll<HTMLElement>("[data-vi]") ?? [])], box.getBoundingClientRect().top + top))
    }
    const on = () => { soon ||= requestAnimationFrame(look) }
    box.addEventListener("scroll", on, { passive: true })
    return () => { box.removeEventListener("scroll", on); cancelAnimationFrame(soon) }
  }, [root, top])
  return day
}

export function useRing(root: RefObject<HTMLElement | null>) {
  const [ringed, setRinged] = useState<string | undefined>(undefined)
  useEffect(() => {
    if (!ringed) return
    root.current?.querySelector<HTMLElement>(`[data-session="${CSS.escape(ringed)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" })
    const t = setTimeout(() => setRinged(undefined), 1200)
    return () => clearTimeout(t)
  }, [ringed, root])
  return { ringed, ring: setRinged }
}

function rangesOf(el: HTMLElement, q: string) {
  const ranges: Range[] = []
  for (const part of el.querySelectorAll(".lg-bubble, .lg-reply, .lg-title, .lg-q, .lg-w, .lg-r2")) {
    const walk = document.createTreeWalker(part, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const text = n.textContent?.toLowerCase() ?? ""
      for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) {
        const r = new Range()
        r.setStart(n, i)
        r.setEnd(n, i + q.length)
        ranges.push(r)
      }
    }
  }
  return ranges
}

export function useHighlight(root: RefObject<HTMLElement | null>, query: string, key: Virtual["slots"]) {
  useEffect(() => {
    const el = root.current, q = query.trim().toLowerCase()
    if (!("highlights" in CSS)) return
    if (!el || !q) { CSS.highlights.delete("log-search"); return }
    CSS.highlights.set("log-search", new Highlight(...rangesOf(el, q)))
    return () => { CSS.highlights.delete("log-search") }
  }, [root, query, key])
}
