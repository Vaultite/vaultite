import { useCallback, useEffect, useId, useRef, type RefObject } from "react"
import { cell } from "@vaultite"
import { seated, type Waiting } from "./cardseats"

type Card = Omit<Waiting, "live"> & { el: HTMLElement; inSight: boolean }
const LEAST_WIDTH = 160, LOOK_MS = 700
const cards = new Map<string, Card>()
const live = cell<ReadonlySet<string>>(new Set())
let timer = 0

function look() {
  const now = Date.now()
  for (const c of cards.values()) {
    const seen = c.inSight && c.el.getBoundingClientRect().width >= LEAST_WIDTH
    c.outOfSightSince = seen ? 0 : c.outOfSightSince || now
  }
  const was = live.get(), next = seated([...cards.values()].map((c) => ({ ...c, live: was.has(c.key) })), now)
  if (next.size !== was.size || [...next].some((k) => !was.has(k))) live.set(next)
}

const sight = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
  for (const e of entries) for (const c of cards.values()) if (c.el === e.target) c.inSight = e.isIntersecting
  look()
})

export function useSeat(box: RefObject<HTMLElement | null>, { active, unseen }: Pick<Waiting, "active" | "unseen">) {
  const key = useId(), now = useRef({ active, unseen })
  useEffect(() => {
    const el = box.current
    if (!el) return
    cards.set(key, { key, el, inSight: false, busy: false, used: 0, outOfSightSince: Date.now(), ...now.current })
    sight?.observe(el)
    if (!timer) timer = window.setInterval(look, LOOK_MS)
    return () => {
      sight?.unobserve(el)
      cards.delete(key)
      if (!cards.size) { clearInterval(timer); timer = 0 }
      look()
    }
  }, [box, key])
  useEffect(() => {
    now.current = { active, unseen }
    const c = cards.get(key)
    if (!c) return
    if (active || c.active) c.used = Date.now()
    Object.assign(c, now.current)
    look()
  }, [key, active, unseen])
  const setBusy = useCallback((busy: boolean) => { const c = cards.get(key); if (c) c.busy = busy }, [key])
  return { seat: live.use((s) => s.has(key)), setBusy }
}
