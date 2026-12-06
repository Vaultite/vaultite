import { lazy, Suspense, useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import { Arriving, dictationSource, useDictation } from "@vaultite"
import { type Agent, arrivedAt, getState, type Target, type Note, onBump, subscribe, tintOf, typing, viewOf } from "./live"
import { usePhone } from "./overlaykit"
import { IDLE_MS, home, lastShown, paneBox, placeKey, placeOf, screenSpot, spotOf, type Left, type Place, type Spot } from "./spots"
import { uiElement } from "./uidom"
import { Cursor } from "./Cursor"

const PhoneLayer = lazy(() => import("./Phone"))

const STYLE = `
.companion-bob { animation: companion-bob 1.1s ease-in-out infinite; }
@keyframes companion-bob { 50% { transform: translate(1px, -3px) rotate(-6deg); } }
.companion-dots { display: inline-flex; gap: 2px; }
.companion-dots i { width: 3px; height: 3px; border-radius: 9px; background: currentColor; animation: companion-dot 1s infinite ease-in-out; }
.companion-dots i:nth-child(2) { animation-delay: .15s } .companion-dots i:nth-child(3) { animation-delay: .3s }
@keyframes companion-dot { 0%, 80%, 100% { opacity: .35 } 40% { opacity: 1 } }
.companion-wave { display: inline-flex; align-items: center; gap: 1.5px; height: 9px; }
.companion-wave i { width: 2px; height: 100%; border-radius: 9px; background: currentColor; transform-origin: center; animation: companion-wave 1s infinite ease-in-out; }
.companion-wave i:nth-child(2) { animation-delay: .2s } .companion-wave i:nth-child(3) { animation-delay: .4s }
@keyframes companion-wave { 0%, 100% { transform: scaleY(.35) } 50% { transform: scaleY(1) } }
.companion-seen { animation: companion-seen .5s ease-out; }
@keyframes companion-seen { from { opacity: 0; scale: .4; } }
.companion-pop { animation: companion-pop .28s cubic-bezier(.2,.9,.3,1.25); transform-origin: top left; }
@keyframes companion-pop { from { opacity: 0; scale: .9; } }
.companion-fade { animation: companion-fade .25s ease-out; }
@keyframes companion-fade { from { opacity: 0; } }
.note-prose.companion-md { font-size: inherit; line-height: inherit; }
.note-prose.companion-md :where(p, ul, ol, pre, blockquote, table) { margin: 0 0 4px; }
.note-prose.companion-md > :last-child { margin-bottom: 0; }
.note-prose.companion-md :where(ul, ol) { padding-left: 16px; }
.note-prose.companion-md li + li { margin-top: 1px; }
.note-prose.companion-md :where(.h1, .h2, .h3, h1, h2, h3) { font-size: inherit; line-height: inherit; font-weight: 650; margin: 0 0 2px; }
html[data-drawer] .companion-overlay { visibility: hidden; }
@media (prefers-reduced-motion: reduce) { .companion-cursor, .companion-bob, .companion-pop, .companion-fade, .companion-dots i, .companion-wave i, .companion-seen { animation: none !important; transition: none !important; } }
`

let popOpen: ((name: string | null) => void) | null = null
export const showSaid = (name: string) => popOpen?.(name)

export function Overlay() {
  const s = useSyncExternalStore(subscribe, getState)
  const spokeAt = useDictation((d) => d?.spokeAt ?? 0)
  const heldBack = (n: Note) => spokeAt > 0 && arrivedAt(n.id) >= spokeAt
  const says = (a: Agent) => s.notes.filter((n) => n.kind === "say" && n.agent === a.name && !!n.text?.trim())
  const [, redraw] = useReducer((x: number) => x + 1, 0)
  const [popped, setPopped] = useState<string | null>(null)
  popOpen = setPopped
  const phone = usePhone()
  const holds = useRef(new Map<string, Place>()), drawn = useRef(new Map<string, Place>()), lastSpots = useRef(new Map<string, Spot>())
  const hold = (name: string, on: boolean, at?: { x: number; y: number }, text?: Target) => {
    if (!on) { if (!holds.current.get(name)?.left && holds.current.delete(name)) redraw(); return }
    const d = drawn.current.get(name)
    if (!d) return
    if (!at) { if (!holds.current.has(name)) holds.current.set(name, d); return }
    const a = getState().agents.find((x) => x.name === name)
    if (!a) return
    const left: Left = { last: placeKey(a), echo: Date.now() + 3000 }
    const there = text && { ...placeOf({}), ...text }, spot = there && spotOf({ ...a, ...there }, d.i, true)
    const over = document.elementsFromPoint(at.x, at.y).some((e) => !e.closest(".companion-overlay") && !!e.closest("[data-web-box]"))
    holds.current.set(name, there && spot && !spot.parked ? { at: there, i: d.i, shift: 0, dx: at.x - spot.x, dy: at.y - spot.y, left }
      : { ...d, shift: 0, dx: 0, dy: 0, screen: { ...at, over }, left })
    redraw()
  }
  const stays = (a: Agent, left: Left) => {
    if (typing?.agent === a.name) return false
    const k = placeKey(a)
    if (k === left.last) return true
    if (Date.now() > left.echo) return false
    Object.assign(left, { last: k, echo: 0 })
    return true
  }
  useEffect(() => {
    let frame = 0
    const placed = (n: Note) => !n.path || !!viewOf(n.path)
    const idle = () => { const st = getState(); return st.mode === "off" || (!st.agents.length && !st.notes.some(placed)) }
    let tick = 0, busy = false
    const later = () => { if (idle() && !busy) return; arm(); if (!frame) frame = requestAnimationFrame(() => { frame = 0; watch(); busy = !idle(); redraw() }) }
    const arm = () => { if (!tick && !idle()) tick = window.setInterval(() => { if (idle()) { clearInterval(tick); tick = 0; later() } else if (document.visibilityState === "visible") later() }, 1500) }
    const off = onBump(later)
    const resized = () => later()
    addEventListener("scroll", later, { capture: true, passive: true })
    addEventListener("resize", resized)
    const ro = new ResizeObserver(later), watch = () => { for (const el of document.querySelectorAll("[data-pane], #main-scroll")) ro.observe(el) }
    watch()
    const unsub = subscribe(arm)
    arm()
    return () => { off(); unsub(); ro.disconnect(); removeEventListener("scroll", later, { capture: true }); removeEventListener("resize", resized); clearInterval(tick); cancelAnimationFrame(frame) }
  }, [])
  const off = s.mode === "off"
  if (off) return null

  const cursors = s.agents.map((a, i) => {
    if (dictationSource && !a.path && (a.app || a.sx !== undefined)) {
      const was = lastSpots.current.get(a.name)
      return { a, i, spot: was ? { ...was, away: true } : null, said: null, waiting: false, with: new Array<Agent>(), under: false, shift: 0, held: undefined }
    }
    if (s.riding === a.name) {
      const at = spotOf(a, i)
      return { a, i, spot: at && !at.docked ? { ...at, away: true } : null, said: null, waiting: false, with: new Array<Agent>(), under: false, shift: 0, held: undefined }
    }
    const mine = says(a), said = mine.findLast((n) => !heldBack(n)) ?? null, waiting = mine.some(heldBack)
    let h = holds.current.get(a.name)
    if (h?.left && !stays(a, h.left)) { holds.current.delete(a.name); h = undefined }
    const quiet = !h && !said && !waiting && !a.asks && typing?.agent !== a.name && a.state === "watching"
    const idle = quiet && (!!a.rests || Date.now() - a.t > IDLE_MS)
    let at = h?.screen ? screenSpot(h.screen) : h ? spotOf({ ...a, ...h.at }, h.i, true) : idle ? home(a, i) : spotOf(a, i)
    if (quiet && at?.out && Date.now() - a.t >= 3000) at = { ...at, parked: true, docked: true, faded: true }
    const off = !!h?.left && !h.screen && !(h.at.path && viewOf(h.at.path))
    return { a, i, spot: at && h && !h.screen && !off ? { ...at, x: at.x + h.dx, y: at.y + h.dy } : at, said, waiting, with: new Array<Agent>(), under: false, shift: 0, held: h }
  })
  for (const c of cursors) {
    const top = c.spot && !c.spot.docked && !c.spot.away && cursors.find((o) => o !== c && o.spot && !o.spot.docked && !o.spot.away && !o.under && Math.abs(o.spot.x - c.spot!.x) < 14 && Math.abs(o.spot.y - c.spot!.y) < 10 && cursors.indexOf(o) < cursors.indexOf(c))
    if (top) { c.under = true; top.with.push(c.a); c.shift = top.with.length }
  }
  for (const c of cursors) if (c.held) c.shift = c.held.shift
  for (const c of cursors) if (c.spot && !c.spot.away) { lastSpots.current.set(c.a.name, c.spot); if (!c.spot.docked) lastShown.set(c.a.name, c.spot) }
  drawn.current = new Map(cursors.map((c) => [c.a.name, c.held ?? { at: placeOf(c.a), i: c.i, shift: c.shift, dx: 0, dy: 0 }]))
  return createPortal(
    <div className="companion-overlay" data-companion={s.connected ? "on" : "off"}>
      <style>{STYLE}</style>
      {s.notes.filter((n) => n.kind === "highlight" && !n.path && (n.pane || n.ui)).map((n) => <PaneMark key={n.id} n={n} />)}
      {phone && <Suspense fallback={<Arriving />}><PhoneLayer agents={s.agents} popped={popped} setPopped={setPopped}
        sayOf={(a) => { const mine = says(a); return { said: mine.findLast((n) => !heldBack(n)) ?? null, waiting: mine.some(heldBack) } }} /></Suspense>}
      {!phone && cursors.map(({ a, spot, said, waiting, with: others, under, shift }) => spot && <Cursor key={a.name} a={a} spot={spot} said={said} waiting={waiting} others={others} under={under} shift={shift}
        age={Date.now() - a.t < 3000 ? 0 : Date.now() - a.t <= 4000 ? 1 : Date.now() - a.t <= 8000 ? 2 : 3} typed={typing?.agent === a.name}
        open={popped === a.name} setOpen={(o) => setPopped((was) => (o ? a.name : was === a.name ? null : was))} pop={setPopped} hold={(on, at, text) => hold(a.name, on, at, text)} />)}
    </div>,
    document.body,
  )
}

function PaneMark({ n }: { n: Note }) {
  const el = n.ui ? uiElement(n.ui) : null, b = el ? el.getBoundingClientRect() : paneBox(n)
  if (!b || !b.width) return null
  const over = !el && "over" in b && !!b.over, tint = tintOf(n.agent)
  return (
    <div data-companion-highlight={n.id} data-floats={over ? "" : undefined} data-under-pages={over ? undefined : ""} className="companion-fade pointer-events-none fixed rounded-[5px] z-(--z-page-float)"
      style={{ left: b.left - 3, top: b.top - 2, width: b.width + 6, height: b.height + 4, boxShadow: `0 0 0 2px ${tint}`, background: `color-mix(in srgb, ${tint} 14%, transparent)` }} />
  )
}
