import { useEffect, useLayoutEffect, useReducer, useRef, useState, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import { share, useFocusedFile } from "@vaultite"
import type { EditorView } from "@codemirror/view"
import { type Comment, connect, getState, onBump, pick, posIn, subscribe, viewOf, views } from "./client"
import { offerComments } from "./showing"
import { coarse, DRAFT } from "./kit"
import { AddComment, Card, Gutter } from "./Card"

const MARGIN = 228

const STYLE = `
.comments-dots { display: inline-flex; gap: 2px; }
.comments-dots i { width: 3px; height: 3px; border-radius: 9px; background: currentColor; animation: comments-dot 1s infinite ease-in-out; }
.comments-dots i:nth-child(2) { animation-delay: .15s } .comments-dots i:nth-child(3) { animation-delay: .3s }
@keyframes comments-dot { 0%, 80%, 100% { opacity: .35 } 40% { opacity: 1 } }
.comments-pop { animation: comments-pop .28s cubic-bezier(.2,.9,.3,1.25); transform-origin: top left; }
@keyframes comments-pop { from { opacity: 0; scale: .9; } }
.comments-fade { animation: comments-fade .25s ease-out; }
@keyframes comments-fade { from { opacity: 0; } }
.comments-more { mask-image: linear-gradient(to bottom, #000 55%, transparent); }
.note-prose.comments-md { font-size: inherit; line-height: inherit; }
.note-prose.comments-md :where(p, ul, ol, pre, blockquote, table) { margin: 0 0 4px; }
.note-prose.comments-md > :last-child { margin-bottom: 0; }
.note-prose.comments-md :where(ul, ol) { padding-left: 16px; }
.note-prose.comments-md li + li { margin-top: 1px; }
.note-prose.comments-md :where(.h1, .h2, .h3, h1, h2, h3) { font-size: inherit; line-height: inherit; font-weight: 650; margin: 0 0 2px; }
html[data-drawer] .comments-margin { visibility: hidden; }
@media (prefers-reduced-motion: reduce) { .comments-pop, .comments-fade, .comments-dots i { animation: none !important; transition: none !important; } }
`

type Placed = { n: Comment; v: EditorView; x: number; y: number; folded: boolean; nudge: number; open?: boolean }
type Dot = { n: Comment; x: number; y: number }
type Pane = { id: number; top: number; bottom: number; under: number; cards: Placed[]; dots: Dot[]; add?: { x: number; y: number } }
const paneIds = new WeakMap<Element, number>()
let lastPane = 0
let insets = new WeakMap<Element, { top: number; foot: number }>()
const roomy = new Set<EditorView>()
let adding = false
function selecting() {
  if (coarse.matches || (share && share.role === "read")) return null
  for (const v of views.keys()) {
    const sel = v.state.selection.main
    if (v.hasFocus && !sel.empty && (share?.role === "comment" || v.contentDOM.contentEditable === "true") && v.state.sliceDoc(sel.from, sel.to).trim()) return v
  }
  return null
}

function shownOf(el: Element) {
  let i = insets.get(el)
  if (!i) {
    const probe = document.createElement("div")
    probe.style.cssText = "position:absolute;visibility:hidden;height:var(--vau-panel-top,0px);width:var(--vau-panel-bottom,0px)"
    el.append(probe)
    i = { top: probe.offsetHeight, foot: probe.offsetWidth }
    probe.remove()
    insets.set(el, i)
  }
  const r = el.matches("[data-pane]") ? el.getBoundingClientRect() : { top: 0, bottom: innerHeight }, bar = document.querySelector("[data-phone-bar]")?.getBoundingClientRect()
  const bottom = Math.min(bar?.height ? bar.top : innerHeight, innerHeight, r.bottom - i.foot)
  return { top: Math.max(0, r.top + i.top), bottom, under: r.bottom - bottom }
}

function topOf(v: EditorView, pos: number) {
  try { const c = v.coordsAtPos(pos); if (c && c.bottom > c.top) return c.top } catch {}
  return v.documentTop + v.lineBlockAt(pos).top
}

function useOffer() {
  const { path } = useFocusedFile()
  useEffect(() => { if (path && getState().comments.some((c) => c.path === path)) offerComments() }, [path])
  useEffect(() => {
    let known = new Set<string>()
    return subscribe(() => {
      const s = getState()
      const fresh = s.comments.some((c) => !known.has(c.id) && !!c.path && !!viewOf(c.path))
      known = new Set(s.comments.map((c) => c.id))
      if (fresh) offerComments()
    })
  }, [])
}

function Offer() {
  useOffer()
  return null
}

export function Layer({ margin }: { margin: boolean }) {
  useEffect(() => connect(), [])
  return <><Offer /><Margin margin={margin} /></>
}

function Margin({ margin }: { margin: boolean }) {
  const s = useSyncExternalStore(subscribe, getState)
  const [, redraw] = useReducer((x: number) => x + 1, 0)
  const [hovered, setHovered] = useState<string | null>(null)
  const heights = useRef(new Map<string, number>())
  const rooms = useRef(new Map<EditorView, number>())
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target instanceof Element ? e.target : null, mark = t?.closest<HTMLElement>("[data-comment-mark]")
      if (mark) pick(mark.dataset.commentMark!)
      else if (!t?.closest("[data-comment], [data-comment-dot], [data-comment-gutter], [data-comment-card], [data-comment-add]")) pick(null)
    }
    addEventListener("pointerdown", down, true)
    return () => removeEventListener("pointerdown", down, true)
  }, [])
  useEffect(() => {
    let frame = 0
    const placed = (n: Comment) => !n.path || !!viewOf(n.path)
    const idle = () => { const st = getState(); return !st.draft && !roomy.size && !adding && !st.comments.some(placed) && !selecting() }
    let busy = false
    const later = () => { if (idle() && !busy) return; if (!frame) frame = requestAnimationFrame(() => { frame = 0; watch(); busy = !idle(); redraw() }) }
    const tick = window.setInterval(() => { if (document.visibilityState === "visible") later() }, 60_000)
    const off = onBump(later)
    const resized = () => { insets = new WeakMap(); later() }
    addEventListener("scroll", later, { capture: true, passive: true })
    addEventListener("resize", resized)
    const ro = new ResizeObserver(later), watch = () => { for (const el of document.querySelectorAll("[data-pane], #main-scroll")) ro.observe(el) }
    watch()
    return () => { off(); ro.disconnect(); removeEventListener("scroll", later, { capture: true }); removeEventListener("resize", resized); clearInterval(tick); cancelAnimationFrame(frame) }
  }, [])
  useLayoutEffect(() => {
    for (const v of roomy) if (!rooms.current.has(v)) { v.contentDOM.style.marginBottom = ""; roomy.delete(v) }
    for (const [v, px] of rooms.current) {
      const m = px > 0 ? `${Math.ceil(px)}px` : ""
      if (v.contentDOM.style.marginBottom !== m) v.contentDOM.style.marginBottom = m
      if (m) roomy.add(v); else roomy.delete(v)
    }
  })
  rooms.current = new Map()
  const list = [...s.comments, ...(s.draft ? [{ ...s.draft, id: DRAFT, kind: "comment", agent: "", by: share ? "guest" : "user", t: Date.now() } satisfies Comment] : [])]
  const sv = s.draft ? null : selecting()
  adding = false
  if (!list.length && !sv) return null

  const panes = new Map<Element, Pane>()
  const perLine = new Map<string, number>()
  let caret: string | null = null
  const paneOf = (v: EditorView) => {
    const el = v.dom.closest("[data-pane]") ?? v.dom.closest("#main-scroll")
    if (!el?.getClientRects().length) return null
    let p = panes.get(el)
    if (!p) {
      if (!paneIds.has(el)) paneIds.set(el, ++lastPane)
      panes.set(el, p = { id: paneIds.get(el)!, ...shownOf(el), cards: [], dots: [] })
    }
    return { el, p }
  }
  for (const n of list) {
    const v = n.path ? viewOf(n.path) : null
    const pos = v ? posIn(v, n) : null
    if (!v || pos === null) continue
    const at = paneOf(v)
    if (!at) continue
    const { el, p } = at
    const box = el.getBoundingClientRect(), text = v.contentDOM.getBoundingClientRect()
    if (!margin && n.id !== DRAFT) {
      const line = v.state.doc.lineAt(pos).number, k = `${paneIds.get(el)}:${views.get(v)}:${line}`, i = perLine.get(k) ?? 0
      perLine.set(k, i + 1)
      const gutter = text.left - box.left >= 18
      const x = gutter ? text.left - 15 - i * 9 : Math.min(text.right + 2 + i * 9, box.right - 22)
      p.dots.push({ n, x, y: topOf(v, pos) + v.defaultLineHeight / 2 })
      continue
    }
    const edge = box.right, right = text.right
    const folded = edge - right < MARGIN
    p.cards.push({ n, v, x: folded ? Math.min(right + 4, edge - 26) : right + 10, y: topOf(v, pos), folded, nudge: Math.max(0, Math.min(12, edge - right - MARGIN)) })
    if (!caret && v.hasFocus) {
      const doc = v.state.doc, head = doc.lineAt(v.state.selection.main.head).number
      if (head >= doc.lineAt(pos).number && head <= doc.lineAt(Math.min(doc.length, pos + (n.find?.length ?? 0))).number) caret = n.id
    }
  }
  const open = s.picked ?? caret
  const hOf = (c: Placed) => heights.current.get(c.n.id) ?? (c.folded && !c.open ? 20 : 80)
  for (const p of panes.values()) {
    const lo = p.top + 8, hi = p.bottom - 8
    const fit = (c: Placed) => { if (c.y < hi && c.y + hOf(c) > hi) c.y = Math.max(lo, hi - hOf(c)) }
    p.cards.sort((a, b) => a.y - b.y)
    for (const c of p.cards) {
      c.open = c.n.id === open
      if (c.folded && c.open) { c.x -= 198; c.y += 24; fit(c) }
      if (!c.open) c.x += c.nudge
    }
    const stack = p.cards.filter((c) => !c.folded), f = stack.findIndex((c) => c.open)
    if (f >= 0) fit(stack[f])
    for (let i = Math.max(0, f) + (f >= 0 ? 1 : 0), bottom = f >= 0 ? stack[f].y + hOf(stack[f]) : -Infinity; i < stack.length; i++) {
      stack[i].y = Math.max(stack[i].y, bottom + 8); bottom = stack[i].y + hOf(stack[i])
    }
    for (let i = f - 1; i >= 0; i--) stack[i].y = Math.min(stack[i].y, stack[i + 1].y - 8 - hOf(stack[i]))
    for (const c of p.cards) {
      const need = c.y + hOf(c) + 16 + p.under - c.v.contentDOM.getBoundingClientRect().bottom
      rooms.current.set(c.v, Math.max(rooms.current.get(c.v) ?? 0, need))
    }
  }
  const sp = sv && paneOf(sv)
  if (sv && sp) {
    const sel = sv.state.selection.main, box = sp.el.getBoundingClientRect(), right = sv.contentDOM.getBoundingClientRect().right
    const head = sel.head === sel.to && sv.state.doc.lineAt(sel.to).from === sel.to ? sel.to - 1 : sel.head, y = topOf(sv, head)
    if (y >= sp.p.top && y <= sp.p.bottom - 28) { sp.p.add = { x: box.right - right < MARGIN ? Math.min(right + 4, box.right - 30) : right + 10, y: y - 2 }; adding = true }
  }
  const lit = [...new Set([open, hovered])].filter((x): x is string => !!x).map((id) => `.cm-content .cm-comment-anchor[data-comment-mark="${CSS.escape(id)}"]`).join(", ")
  const minute = Math.floor(Date.now() / 60000)
  const measured = (id: string, h: number) => { if (heights.current.get(id) !== h) { heights.current.set(id, h); requestAnimationFrame(redraw) } }
  return createPortal(
    <div className="comments-margin" data-comments={s.connected ? "on" : "off"}>
      <style>{STYLE}</style>
      {lit && <style>{`${lit} { background-color: color-mix(in srgb, var(--c) 38%, transparent); box-shadow: 0 1.5px 0 color-mix(in srgb, var(--c) 85%, transparent); }`}</style>}
      {[...panes.values()].map((p) => (
        <div key={p.id} className="pointer-events-none fixed inset-x-0 z-(--z-page-float) overflow-hidden" style={{ top: p.top, height: Math.max(0, p.bottom - p.top) }}>
          {p.cards.map((c) => <Card key={c.n.id} n={c.n} x={c.x} y={c.y - p.top} folded={c.folded} open={!!c.open} cap={Math.max(120, p.bottom - p.top - 16)}
            minute={minute} onHeight={(h) => measured(c.n.id, h)} onOpen={(o) => pick(o ? c.n.id : null)} onHover={(on) => setHovered((h) => (on ? c.n.id : h === c.n.id ? null : h))} />)}
          {p.add && <AddComment x={p.add.x} y={p.add.y - p.top} />}
          {p.dots.map((d) => <Gutter key={d.n.id} n={d.n} x={d.x} y={d.y - p.top} picked={s.picked === d.n.id} />)}
        </div>
      ))}
    </div>,
    document.body,
  )
}
