import { useState, type RefObject } from "react"
import { edgeScroller, useDropHit, useDropTarget, type DragItem } from "@/core/drag"
import { pointIn, useSlide } from "@/core/slide"

function laneAt(box: HTMLElement, items: HTMLElement[], x: number, y: number) {
  const p = pointIn(box, x, y)
  const off = (at: number, from: number, size: number) => Math.max(from - at, 0, at - from - size)
  const away = items.map((e) => Math.hypot(off(p.x, e.offsetLeft, e.offsetWidth), off(p.y, e.offsetTop, e.offsetHeight)))
  return away.indexOf(Math.min(...away))
}

type LaneMove = { key: string; to: number; before: string | null; order: string[] }

export type LaneOrder = { id: string; of: (item: DragItem) => string | undefined; drop: (m: LaneMove) => void; hint?: (m: LaneMove) => string; first?: number }

export function useLaneOrder(box: RefObject<HTMLElement | null>, { id, of, drop, hint, first = 0 }: LaneOrder) {
  const [edge] = useState(() => edgeScroller())
  useDropTarget<LaneMove>(id, (item, x, y) => {
    const root = box.current, key = of(item)
    if (!root || key === undefined) return null
    const lanes = [...root.querySelectorAll<HTMLElement>(":scope > [data-slide]")], keys = lanes.map((e) => e.dataset.slide!)
    const from = keys.indexOf(key), b = root.getBoundingClientRect()
    if (from < 0) return null
    edge.over(root, x, y)
    if (x < b.left - 20 || x > b.right + 20 || y < b.top - 40 || y > b.bottom + 40) return null
    const to = Math.max(first, laneAt(root, lanes, x, y))
    if (to === from) return null
    const order = keys.filter((k) => k !== key)
    order.splice(to, 0, key)
    return { key, to, before: order[to + 1] ?? null, order }
  }, (_item, m) => drop(m), { hint, weak: () => true, end: edge.stop })
  useSlide(box, useDropHit<LaneMove>(id)?.order ?? null, "wrap")
}
