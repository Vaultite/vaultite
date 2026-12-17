import { useEffect, useRef, type MouseEvent } from "react"
import { Ban, Check, Plus, type LucideIcon } from "lucide-react"
import { cn, startDrag, useDropHit, type DragItem } from "@vaultite"
import { colorOf, PRESET_NAMES } from "./codec"
import { fileName, px } from "./look"

import { kinds, tools, type Kind, type Placement } from "./placement"

export function InsertTools({ add }: { add: Record<Kind, () => void> }) {
  const dragged = useRef(false)
  return kinds.map(kind => {
    const { icon: Icon, label } = tools[kind]
    const item: DragItem & { canvasKind: Kind } = { from: "row", canvasKind: kind, label, drawn: true }
    return <button key={kind} type="button" onClick={e => { if (!e.detail || !dragged.current) add[kind]() }} aria-label={label} data-tip={label + " · Click or drag"} data-canvas-tool={label}
      data-own-hold onPointerDown={e => { dragged.current = false; startDrag(e, item, { touch: true }) }}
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

export function Colours({ value, choose }: { value?: string; choose: (c: string | null) => void }) {
  const custom = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const input = custom.current!
    const save = () => choose(input.value)
    input.addEventListener("change", save)
    return () => input.removeEventListener("change", save)
  }, [choose])
  const cls = "grid size-8 shrink-0 cursor-pointer place-items-center rounded-full canvas-hover max-md:size-10"
  return <>
    <button className={cls} aria-label="No colour" data-tip="No colour" onClick={() => choose(null)}><Ban size={18} /></button>
    {Object.entries(PRESET_NAMES).map(([id, name]) =>
      <button key={id} className={cls} onClick={() => choose(id)} aria-label={name} aria-pressed={id === value} data-tip={name}>
        <span className="grid size-[22px] place-items-center rounded-full transition-transform hover:scale-110" style={{ background: colorOf(id)! }}>
          {id === value && <Check size={14} strokeWidth={3} className="text-card" />}
        </span>
      </button>)}
    <label className={cn(cls, "relative")} data-tip="Custom colour">
      <span className="grid size-[22px] place-items-center rounded-full" style={{ background: "conic-gradient(var(--red),var(--yellow),var(--green),var(--teal),var(--purple),var(--red))" }}><Plus size={14} className="text-card" /></span>
      <input ref={custom} type="color" aria-label="Custom colour" defaultValue={value && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined} className="absolute inset-0 size-full cursor-pointer opacity-0" />
    </label>
  </>
}
