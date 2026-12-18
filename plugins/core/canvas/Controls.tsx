import { useEffect, useRef, useState, type MouseEvent, type RefObject } from "react"
import { Ban, Check, Ellipsis, Hand, Maximize, Minus, PenLine, Plus, Presentation, Redo2, Undo2, type LucideIcon } from "lucide-react"
import { cn, menuBelow, startDrag, useCommandKeys, useDropHit, type DragItem, type MenuItem } from "@vaultite"
import { colorOf, PRESET_NAMES } from "./codec"
import { fileName, px } from "./look"

import { kinds, tools, type Kind, type Placement } from "./placement"

function InsertTools({ add }: { add: Record<Kind, () => void> }) {
  const dragged = useRef(false)
  return kinds.map(kind => {
    const { icon: Icon, label } = tools[kind]
    const item: DragItem & { canvasKind: Kind } = { from: "row", canvasKind: kind, label, drawn: true }
    return <button key={kind} type="button" onClick={e => { if (!e.detail || !dragged.current) add[kind]() }} aria-label={label} data-tip={label + " · Click or drag"} data-canvas-tool={label}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation() }} onPointerDown={e => { dragged.current = false; startDrag(e, item, { touch: true }) }}
      onPointerMove={e => { if (e.pointerType === "mouse" && e.currentTarget.hasPointerCapture(e.pointerId)) dragged.current = true }}
      className="grid size-10 shrink-0 cursor-grab place-items-center rounded-[10px] canvas-hover active:cursor-grabbing canvas-insert max-md:size-11">
      <Icon size={20} />
    </button>
  })
}

export function DropPreview({ id }: { id: string }) {
  const hit = useDropHit<Placement>(id)
  if (!hit) return null
  const { kind, box, file } = hit
  const { icon: Icon, label } = tools[kind]
  return <div data-canvas-preview={kind} className="pointer-events-none absolute z-[3] flex items-center justify-center gap-2 rounded-xl border-dashed border-primary canvas-ghost px-4 text-[15px] font-medium text-primary shadow-xl"
    style={{ left: box.x, top: box.y, width: box.width, height: box.height, borderWidth: px(2) }}>
    <Icon size={18} /><span className="truncate">{file ? fileName(file) : label}</span>
  </div>
}

export function Tool({ icon: Icon, label, onClick, disabled, swatch, active, keys = "", opens }: {
  icon: LucideIcon; label: string; onClick: (e: MouseEvent) => void; disabled?: boolean; swatch?: string | null; active?: boolean; keys?: string; opens?: boolean
}) {
  return <button type="button" onClick={onClick} disabled={disabled} aria-label={label} data-opens={opens ? "" : undefined} aria-pressed={active} data-tip={label + keys} data-canvas-tool={label}
    className={cn("relative grid size-8 shrink-0 cursor-pointer place-items-center rounded-[8px] text-muted-foreground canvas-hover hover:text-foreground disabled:cursor-default disabled:opacity-40 max-md:size-11", active && "bg-primary/10 text-primary")}>
    {swatch ? <span className="size-4 rounded-full" style={{ background: swatch }} /> : <Icon size={17} />}
  </button>
}

export function Colours({ value, none = "clear", choose, follow, settle }: {
  value?: string; none?: "clear" | "ink" | null; choose: (c: string | null) => void; follow: (c: string) => void; settle: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const own = value && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined
  const [first] = useState(own)
  useEffect(() => {
    const el = input.current!
    el.addEventListener("click", settle)
    return () => { el.removeEventListener("click", settle); settle() }
  }, [settle])
  useEffect(() => { if (own && input.current!.value !== own.toLowerCase()) input.current!.value = own }, [own])
  const cls = "grid size-8 shrink-0 cursor-pointer place-items-center rounded-full canvas-hover max-md:size-10"
  return <>
    {none === "clear" && <button type="button" className={cls} aria-label="No colour" data-tip="No colour" onClick={() => choose(null)}><Ban size={18} /></button>}
    {none === "ink" && <button type="button" className={cls} aria-label="Text colour" aria-pressed={!value} data-tip="Text colour" onClick={() => choose(null)}>
      <span className="grid size-[22px] place-items-center rounded-full bg-foreground">{!value && <Check size={14} strokeWidth={3} className="text-card" />}</span>
    </button>}
    {Object.entries(PRESET_NAMES).map(([id, name]) =>
      <button type="button" key={id} className={cls} onClick={() => choose(id)} aria-label={name} aria-pressed={id === value} data-tip={name}>
        <span className="grid size-[22px] place-items-center rounded-full transition-transform hover:scale-110" style={{ background: colorOf(id)! }}>
          {id === value && <Check size={14} strokeWidth={3} className="text-card" />}
        </span>
      </button>)}
    <label className={cn(cls, "relative")} data-tip="Custom colour">
      <span className="grid size-[22px] place-items-center rounded-full" style={{ background: own ?? "conic-gradient(var(--red),var(--yellow),var(--green),var(--teal),var(--purple),var(--red))" }}>
        {own ? <Check size={14} strokeWidth={3} className="text-card" /> : <Plus size={14} className="text-card" />}
      </span>
      <input ref={input} type="color" aria-label="Custom colour" defaultValue={first} onChange={(e) => follow(e.currentTarget.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
    </label>
  </>
}

export function ZoomBar({ zoomBy, zoomTo100, fitAll, zoomLabel, present, options }: {
  zoomBy: (factor: number) => void; zoomTo100: () => void; fitAll: () => void; zoomLabel: RefObject<HTMLSpanElement | null>
  present: (() => void) | null; options: () => MenuItem[]
}) {
  const fitKeys = useCommandKeys("canvas:fit", true), zoom100Keys = useCommandKeys("canvas:zoom-100", true)
  return <div className="glass absolute top-3 right-3 border border-border flex flex-col items-center gap-0.5 overflow-y-auto rounded-[12px] p-1 canvas-zoom" data-canvas-toolbar="view">
    <Tool icon={Plus} label="Zoom in" onClick={() => zoomBy(1.25)} />
    <button type="button" onClick={zoomTo100} data-tip={"Zoom to 100%" + zoom100Keys} data-canvas-tool="Zoom to 100%"
      className="h-6 w-8 shrink-0 cursor-pointer rounded-[6px] text-[11px] font-medium text-muted-foreground tabular-nums canvas-hover hover:text-foreground max-md:h-8 max-md:w-11">
      <span ref={zoomLabel}>100%</span>
    </button>
    <Tool icon={Minus} label="Zoom out" onClick={() => zoomBy(0.8)} />
    <Tool icon={Maximize} label="Zoom to fit" keys={fitKeys} onClick={fitAll} />
    {present && <Tool icon={Presentation} label="Present" onClick={present} />}
    <Tool opens icon={Ellipsis} label="Canvas options" onClick={(e) => menuBelow(e, options())} />
  </div>
}

export function EditBar({ hand, setHand, draw, quiet, add, step, canUndo, canRedo }: {
  draw: () => void; hand: boolean; setHand: (on: boolean) => void; quiet: () => void; add: Record<Kind, () => void>
  step: (back: boolean) => void; canUndo: boolean; canRedo: boolean
}) {
  const penKeys = useCommandKeys("canvas:pen", true)
  return <div className="glass absolute bottom-3 left-1/2 border border-border canvas-foot canvas-tools flex canvas-actions -translate-x-1/2 items-center gap-0.5 overflow-x-auto max-md:gap-0 canvas-rounded p-1" data-canvas-toolbar="add" onClick={() => { setHand(false); quiet() }}>
    <Tool icon={Hand} label="Pan" active={hand} onClick={(e) => { e.stopPropagation(); setHand(!hand) }} />
    <span className="mx-1 h-5 w-px shrink-0 bg-border max-md:hidden" />
    <InsertTools add={add} />
    <button type="button" aria-label="Draw" data-tip={"Draw" + penKeys} data-canvas-tool="Draw" onClick={draw} className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-[10px] canvas-hover max-md:size-11"><PenLine size={20} /></button>
    <span className="mx-1 h-5 w-px shrink-0 bg-border max-md:hidden" />
    <Tool icon={Undo2} label="Undo" onClick={() => step(true)} disabled={!canUndo} />
    <Tool icon={Redo2} label="Redo" onClick={() => step(false)} disabled={!canRedo} />
  </div>
}
