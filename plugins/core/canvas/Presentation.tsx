import { useId, useRef, useState } from "react"
import { ChevronLeft, ChevronRight, Eye, EyeOff, Maximize, Play, X } from "lucide-react"
import { cn, edgeScroller, reorder, slotAt, startDrag, useDropHit, useDropTarget, useSlide, type DragItem } from "@vaultite"
import { Tool } from "./Controls"
import { colorOf } from "./codec"
import { tint } from "./look"
import type { Slide } from "./present"

const button = "grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground canvas-hover hover:text-foreground disabled:cursor-default disabled:opacity-40 max-md:size-11"

type ListProps = {
  slides: Slide[]; editable: boolean; onChange: (next: Slide[]) => void
  onStart: (id: string) => void; onClose: () => void; onLocate: (s: Slide) => void
}

type RowDrag = DragItem & { canvasSlide: string }
const dragged = (item: DragItem) => ("canvasSlide" in item ? String(item.canvasSlide) : null)

export function SlideList({ slides, editable, onChange, onStart, onClose, onLocate }: ListProps) {
  const rows = useRef<HTMLDivElement>(null), droppedAt = useRef(0), target = `canvas-slides:${useId()}`
  const [edge] = useState(() => edgeScroller())
  const arrange = (keys: string[]) => onChange(keys.flatMap((id) => slides.find((s) => s.node.id === id) ?? []))
  useDropTarget<string[]>(target, (item, x, y) => {
    const el = rows.current, id = dragged(item)
    if (!el || !id) return null
    edge.over(el, x, y)
    const b = el.getBoundingClientRect()
    if (x < b.left - 40 || x > b.right + 40 || y < b.top - 40 || y > b.bottom + 40) return null
    const list = [...el.querySelectorAll<HTMLElement>(":scope > [data-slide]")], keys = list.map((e) => e.dataset.slide!)
    if (!keys.includes(id)) return null
    const { order, same } = reorder(keys, [id], slotAt(el, list, x, y, "y"))
    return same ? null : order
  }, (_, order) => { droppedAt.current = Date.now(); arrange(order) }, { end: edge.stop })
  useSlide(rows, useDropHit<string[]>(target), "y")
  const step = (id: string, by: number) => {
    const keys = slides.map((s) => s.node.id), i = keys.indexOf(id), to = i + by
    if (to < 0 || to >= keys.length) return
    keys.splice(to, 0, ...keys.splice(i, 1))
    arrange(keys)
    requestAnimationFrame(() => rows.current?.querySelector<HTMLElement>(`[data-slide="${CSS.escape(id)}"] button`)?.focus())
  }
  const numbers = new Map(slides.filter((s) => !s.hidden).map((s, i) => [s, i + 1]))
  return <section data-canvas-toolbar="slides" aria-label="Presentation order" data-scrolls
    className="glass-strong absolute top-3 canvas-playlist flex flex-col rounded-[14px] p-1.5 text-[13px] shadow-xl">
    <header className="flex items-center justify-between pl-2 text-[14px] font-semibold">Presentation order
      <button type="button" className={button} aria-label="Close" onClick={onClose}><X size={16} /></button>
    </header>
    <p className="px-2 pb-2 text-muted-foreground">{editable ? "Drag to reorder." : "Play from any group."}</p>
    <div ref={rows} className="relative min-h-0 overflow-y-auto overscroll-contain">
      {slides.map((s) => <Row key={s.node.id} slide={s} number={numbers.get(s)} editable={editable}
        step={(by) => step(s.node.id, by)} start={() => onStart(s.node.id)}
        locate={() => { if (Date.now() - droppedAt.current > 400) onLocate(s) }}
        toggle={() => onChange(slides.map((x) => (x === s ? { ...s, hidden: !s.hidden } : x)))} />)}
    </div>
  </section>
}

function Row({ slide: s, number, editable, step, start, locate, toggle }: {
  slide: Slide; number?: number; editable: boolean; step: (by: number) => void; start: () => void; locate: () => void; toggle: () => void
}) {
  const c = colorOf(s.node.color), item: RowDrag = { from: "row", canvasSlide: s.node.id, label: s.label }
  return <div data-canvas-slide={s.node.id} data-slide={s.node.id} className="group/slide flex items-center rounded-lg canvas-hover">
    <button type="button" className={cn("flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg p-1.5 text-left", s.hidden && "opacity-50")}
      aria-keyshortcuts={editable ? "Alt+ArrowUp Alt+ArrowDown" : undefined} data-tip={s.label} data-tip-trunc
      onPointerDown={(e) => { if (editable) startDrag(e, item, { touch: true }) }} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation() }} onClick={locate}
      onKeyDown={(e) => {
        if (!editable || !e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return
        e.preventDefault()
        e.stopPropagation()
        step(e.key === "ArrowUp" ? -1 : 1)
      }}>
      <span className="grid h-6 w-8 shrink-0 place-items-center rounded-md border text-[12px] font-semibold tabular-nums"
        style={{ background: tint(c, 16), borderColor: c ?? "var(--border)" }}>{number ?? "–"}</span>
      <span className="truncate font-medium">{s.label}</span>
    </button>
    {editable && <button type="button" className={cn(button, !s.hidden && "canvas-quiet")} aria-label={s.hidden ? "Include" : "Skip"} data-tip={s.hidden ? "Include" : "Skip"} onClick={toggle}>
      {s.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
    </button>}
    <button type="button" className={cn(button, "canvas-quiet")} aria-label="Present from here" data-tip="Present from here" disabled={s.hidden} onClick={start}><Play size={14} /></button>
  </div>
}

export function SlideControls({ slide, index, count, jump, end, fullScreen }: {
  slide: Slide; index: number; count: number; jump: (i: number) => void; end: () => void; fullScreen: () => void
}) {
  return <div data-canvas-toolbar="present" className="glass absolute bottom-3 left-1/2 border border-border canvas-foot z-[5] flex -translate-x-1/2 items-center gap-0.5 rounded-[12px] p-1 text-[13px]">
    <Tool icon={ChevronLeft} label="Previous" disabled={!index} onClick={() => jump(index - 1)} />
    <span className="min-w-12 text-center text-muted-foreground tabular-nums">{index + 1} / {count}</span>
    <Tool icon={ChevronRight} label="Next" disabled={index === count - 1} onClick={() => jump(index + 1)} />
    <span className="mx-1 h-5 w-px shrink-0 bg-border" />
    {document.fullscreenEnabled && <Tool icon={Maximize} label="Full screen" onClick={fullScreen} />}
    <Tool icon={X} label="End presentation" onClick={end} />
    <span className="sr-only" aria-live="polite">{slide.label}</span>
  </div>
}
