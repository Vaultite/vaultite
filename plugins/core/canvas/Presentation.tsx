import { useLayoutEffect, useRef, useState, type CSSProperties } from "react"
import { Card, Group, type CardEvents } from "./Card"
import { Edge } from "./Edges"
import { fitView } from "./geometry"
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Eye, EyeOff, Maximize, Play, X } from "lucide-react"
import { cn, type Store } from "@vaultite"
import { colorOf, inside, type CanvasDoc } from "./codec"
import type { Slide } from "./present"
import { tint } from "./look"

const button = "grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg canvas-hover disabled:cursor-default disabled:opacity-40 max-md:size-11"
export function SlideList({ slides, editable, onChange, onStart, onClose, onLocate }: {
  slides: Slide[]; editable: boolean; onChange: (next: Slide[]) => void
  onStart: (id: string) => void; onClose: () => void; onLocate: (s: Slide) => void
}) {
  const play = slides.filter(s => !s.hidden)
  const move = (i: number, by: number) => {
    const next = slides.slice()
    next.splice(i + by, 0, ...next.splice(i, 1))
    onChange(next)
  }
  let number = 0
  return <section data-canvas-toolbar="slides" aria-label="Presentation order" data-scrolls
    className="absolute top-3 right-3 canvas-playlist flex flex-col canvas-rounded border border-border bg-popover p-2 text-[13px] shadow-xl">
    <header className="flex items-center justify-between pl-2 text-[15px] font-semibold">Present groups
      <button className={button} aria-label="Close" onClick={onClose}><X size={16} /></button>
    </header>
    <p className="px-2 pt-1 pb-3 text-muted-foreground">{editable ? "Move or hide groups to plan your talk." : "Choose a group to start from."}</p>
    <div className="min-h-0 touch-pan-y overflow-y-auto overscroll-contain">
      {slides.map((s, i) => {
        const c = colorOf(s.node.color)
        return <div key={s.node.id} data-canvas-slide={s.node.id} className="flex items-center rounded-lg canvas-hover">
          <button className={cn("flex min-w-0 flex-1 cursor-pointer items-center gap-2 p-2 text-left", s.hidden && "opacity-50")}
            data-tip="Locate on canvas" onClick={() => onLocate(s)}>
            <span className="grid h-7 w-9 shrink-0 place-items-center rounded-md border font-semibold tabular-nums"
              style={{ background: tint(c, 16), borderColor: c ?? "var(--border)" }}>{s.hidden ? "–" : ++number}</span>
            <span className="truncate font-medium">{s.label}</span>
          </button>
          {editable && <>
            <button className={button} aria-label="Move up" data-tip="Move up" disabled={!i} onClick={() => move(i, -1)}><ArrowUp size={15} /></button>
            <button className={button} aria-label="Move down" data-tip="Move down" disabled={i === slides.length - 1} onClick={() => move(i, 1)}><ArrowDown size={15} /></button>
            <button className={button} aria-label={s.hidden ? "Include" : "Skip"} data-tip={s.hidden ? "Include" : "Skip"}
              onClick={() => onChange(slides.map(x => x === s ? { ...s, hidden: !s.hidden } : x))}>
              {s.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </>}
          <button className={button} aria-label="Start here" data-tip="Start here" disabled={s.hidden} onClick={() => onStart(s.node.id)}><Play size={14} /></button>
        </div>
      })}
    </div>
    <button className="mt-2 flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary p-2.5 font-medium text-primary-foreground disabled:opacity-40"
      disabled={!play.length} onClick={() => onStart(play[0].node.id)}><Play size={15} />{play.length ? `Present ${play.length} ${play.length === 1 ? "group" : "groups"}` : "Include a group to start"}</button>
  </section>
}

function SlideControls({ slides, index, jump, exit }: {
  slides: Slide[]; index: number; jump: (i: number) => void; exit: () => void
}) {
  return <div data-canvas-toolbar="present" className="glass absolute bottom-4 left-1/2 flex canvas-slide-controls -translate-x-1/2 items-center gap-1 rounded-xl p-1 text-[13px]">
    <button className={button} disabled={!index} aria-label="Previous group" onClick={() => jump(index - 1)}><ChevronLeft size={18} /></button>
    <span className="shrink-0 px-2 text-muted-foreground tabular-nums">{index + 1} / {slides.length}</span>
    <button className={button} disabled={index === slides.length - 1} aria-label="Next group" onClick={() => jump(index + 1)}><ChevronRight size={18} /></button>
    <button className={button} data-tip="Exit (Esc)" aria-label="Exit presentation" onClick={exit}><X size={16} /></button>
  </div>
}

export function Presenter({ slides, doc, start, store, path, exit }: {
  slides: Slide[]; doc: CanvasDoc; start: string; store: Store; path: string; exit: () => void
}) {
  const [id, setId] = useState(start)
  const index = Math.max(0, slides.findIndex(s => s.node.id === id))
  const group = slides[index].node
  const root = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = root.current!
    el.focus({ preventScroll: true })
    const resize = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const jump = (i: number) => { if (slides[i]) setId(slides[i].node.id) }
  const view = fitView([group], size.w, Math.max(1, size.h - 132), Math.min(32, size.w / 16), 3)
  const nodes = doc.nodes.filter(n => inside(n, group))
  const byId = new Map(nodes.map(n => [n.id, n]))
  const events = useRef<CardEvents>({ typed() {}, done() {}, open() {}, closePage() {} })
  const close = () => {
    if (document.fullscreenElement === root.current) void document.exitFullscreen()
    exit()
  }
  const stageStyle: CSSProperties & { "--k": number } = { transform: `translate(${view.x}px,${view.y + 60 - 12 * view.k}px) scale(${view.k})`, "--k": view.k }
  return <div ref={root} data-keeps-keys data-canvas-toolbar="player" tabIndex={-1}
    className="absolute inset-0 canvas-player overflow-hidden bg-background outline-none"
    onKeyDown={e => {
      if (e.key === "Escape") close()
      else if (e.key === "ArrowDown" || e.key === "ArrowRight" || e.key === "PageDown" || (e.key === " " && e.target === root.current)) jump(index + 1)
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft" || e.key === "PageUp") jump(index - 1)
      else if (e.key === "Home") jump(0)
      else if (e.key === "End") jump(slides.length - 1)
      else return
      e.preventDefault()
    }}>
    <div className="absolute top-0 left-0 h-1 canvas-progress"
      style={{ width: `${(index + 1) * 100 / slides.length}%`, background: colorOf(group.color) ?? "var(--primary)" }} />
    <h2 aria-live="polite" className="absolute inset-x-14 canvas-slide-title truncate text-center text-[22px] font-semibold tracking-tight">{slides[index].label}</h2>
    {document.fullscreenEnabled && <button aria-label="Toggle fullscreen" data-tip="Toggle fullscreen"
      className={cn(button, "absolute top-3 right-3 z-[1] text-muted-foreground")}
      onClick={() => void (document.fullscreenElement === root.current ? document.exitFullscreen() : root.current?.requestFullscreen())?.catch(() => {})}>
      <Maximize size={16} />
    </button>}
    <div key={id} className="pointer-events-none absolute origin-top-left canvas-slide" inert
      style={stageStyle}>
      <div className="absolute canvas-rounded" style={{ left: group.x, top: group.y, width: group.width, height: group.height, background: tint(colorOf(group.color), 8) }} />
      {nodes.filter(n => n.type === "group").map(n => <Group key={n.id} node={n} selected={false} editingLabel={false} far={false} resizable={false} onLabel={() => {}} LabelEditor={() => null} />)}
      <svg className="absolute overflow-visible" width="1" height="1">
        {doc.edges.map(e => {
          const a = byId.get(e.fromNode), b = byId.get(e.toNode)
          return a && b && <Edge key={e.id} edge={e} from={a} to={b} selected={false} interactive={false} editingLabel={false} moving={false} />
        })}
      </svg>
      {nodes.filter(n => n.type !== "group").map(n => <Card key={n.id} node={n} canvas={path} store={store} editable={false}
        editing={false} selected={false} far={false} lite={false} resizable={false} handles={false} target={false} on={events} />)}
    </div>
    <SlideControls slides={slides} index={index} jump={jump} exit={close} />
  </div>
}
