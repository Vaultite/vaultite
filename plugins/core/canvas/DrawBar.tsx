import { Eraser, Highlighter, MousePointer2, PenLine, Redo2, Undo2 } from "lucide-react"
import { cn, useCommandKeys } from "@vaultite"
import { Colours, Tool } from "./Controls"
import { WIDTHS, type Nib, type useDrawing } from "./drawing"
import { inkLook } from "./look"

const settle = () => {}
const NAMES = ["Thin", "Medium", "Thick"]

type Props = { drawing: ReturnType<typeof useDrawing>; focus: () => void; step: (back: boolean) => void; canUndo: boolean; canRedo: boolean }

export function DrawBar({ drawing: { tool, choose, kept, keep }, focus, step, canUndo, canRedo }: Props) {
  const keys = { select: useCommandKeys("canvas:select", true), pen: useCommandKeys("canvas:pen", true), highlighter: useCommandKeys("canvas:highlighter", true), eraser: useCommandKeys("canvas:eraser", true) }
  const pick = (next: typeof tool) => () => { choose(next); focus() }
  return <div className="absolute bottom-3 left-1/2 canvas-foot canvas-actions flex -translate-x-1/2 flex-col items-center gap-2" onClick={(e) => { if (!(e.target instanceof HTMLInputElement)) focus() }}>
    {tool && tool !== "eraser" && <PenOptions nib={tool} kept={kept} keep={keep} />}
    <div className="glass flex max-w-full items-center gap-0.5 overflow-x-auto border border-border canvas-rounded p-1" data-canvas-toolbar="draw">
      <Tool icon={MousePointer2} label="Select" keys={keys.select} onClick={pick(null)} />
      <span className="mx-1 h-5 w-px shrink-0 bg-border" />
      <Tool icon={PenLine} label="Pen" keys={keys.pen} active={tool === "pen"} onClick={pick("pen")} />
      <Tool icon={Highlighter} label="Highlighter" keys={keys.highlighter} active={tool === "highlighter"} onClick={pick("highlighter")} />
      <Tool icon={Eraser} label="Eraser" keys={keys.eraser} active={tool === "eraser"} onClick={pick("eraser")} />
      <span className="mx-1 h-5 w-px shrink-0 bg-border" />
      <Tool icon={Undo2} label="Undo" onClick={() => step(true)} disabled={!canUndo} />
      <Tool icon={Redo2} label="Redo" onClick={() => step(false)} disabled={!canRedo} />
    </div>
  </div>
}

function PenOptions({ nib, kept, keep }: { nib: Nib } & Pick<Props["drawing"], "kept" | "keep">) {
  const look = kept[nib], { color, opacity } = inkLook({ ...look, tool: nib === "highlighter" ? nib : undefined })
  const set = (change: Partial<typeof look>) => keep({ ...kept, [nib]: { ...look, ...change } })
  return <div className="glass flex max-w-full items-center overflow-x-auto border border-border canvas-rounded p-1" data-canvas-toolbar="pen">
    {WIDTHS[nib].map((width, i) => (
      <button type="button" key={width} aria-label={NAMES[i]} data-tip={NAMES[i]} aria-pressed={look.size === width} onClick={() => set({ size: width })}
        className={cn("grid size-8 shrink-0 cursor-pointer place-items-center rounded-[8px] canvas-hover max-md:size-11", look.size === width && "bg-primary/10")}>
        <span className="rounded-full" style={{ width: 18, height: nib === "pen" ? width : width / 2, background: color, opacity }} />
      </button>
    ))}
    <span className="mx-1 h-5 w-px shrink-0 bg-border" />
    <Colours key={nib} none={nib === "pen" ? "ink" : null} value={look.color} choose={(c) => set({ color: c ?? undefined })} follow={(c) => set({ color: c })} settle={settle} />
  </div>
}
