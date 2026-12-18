import { useLayoutEffect, useRef, useState } from "react"
import type { CanvasNode } from "./codec"
import type { Rect } from "./view"

const FIRST = 40, FEW = 12

export function useDrawn(cards: CanvasNode[], win: Rect | null): ReadonlySet<string> {
  const [drawn, setDrawn] = useState<ReadonlySet<string>>(() => new Set())
  if (drawn.size > cards.length) setDrawn(new Set(cards.flatMap((n) => (drawn.has(n.id) ? n.id : []))))
  const pace = useRef({ many: FIRST, last: 0 })
  useLayoutEffect(() => {
    const waiting = win ? cards.filter((n) => !drawn.has(n.id)) : []
    if (!win || !waiting.length) return
    const x = (win.x0 + win.x1) / 2, y = (win.y0 + win.y1) / 2
    const away = (n: CanvasNode) => Math.hypot(n.x + n.width / 2 - x, n.y + n.height / 2 - y)
    const take = (many: number) => {
      const next = waiting.sort((a, b) => away(a) - away(b)).slice(0, many)
      setDrawn(new Set([...cards.filter((n) => drawn.has(n.id)), ...next].map((n) => n.id)))
    }
    if (!drawn.size || waiting.length <= FEW) return take(FIRST)
    const frame = requestAnimationFrame((now) => {
      const p = pace.current, gap = now - p.last
      p.many = gap > 200 ? FIRST : gap > 28 ? Math.max(20, Math.round(p.many / 2)) : Math.min(80, Math.round(p.many * 1.5))
      p.last = now
      take(p.many)
    })
    return () => cancelAnimationFrame(frame)
  }, [cards, drawn, win])
  return drawn
}
