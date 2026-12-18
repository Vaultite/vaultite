import { memo } from "react"
import { cn } from "@vaultite"
import { colorOf, styleOf, type CanvasEdge, type CanvasNode, type Side } from "./codec"
import { curve, head, type Pt } from "./geometry"
import { edgePath, px } from "./look"

/** A line style's dashes (round caps make "0 n" dots). */
const DASHES: Record<string, string | undefined> = { "long-dashed": "14 8", "short-dashed": "6 6", dotted: "0 6" }

type Props = {
  edge: CanvasEdge; from: CanvasNode; to: CanvasNode
  selected: boolean; editingLabel: boolean; interactive: boolean
  moving: boolean; dim: boolean
}

export const Edge = memo(function Edge({ edge: e, from, to, selected, editingLabel, interactive, moving, dim }: Props) {
  const { d, mid, c1, c2, pa, pb } = edgePath(e, from, to)
  const c = colorOf(e.color) ?? "color-mix(in srgb, var(--muted-foreground) 68%, transparent)"
  const ink = selected ? "var(--primary)" : c
  return (
    <g data-edge={e.id} className="canvas-edge" data-dim={dim ? "" : undefined} opacity={moving ? 0.3 : 1}>
      <path d={d} fill="none" stroke="transparent" className={cn(interactive && "cursor-pointer")}
        style={{ pointerEvents: interactive ? "stroke" : "none", strokeWidth: `max(16px, ${px(18)})` }} data-canvas-edge={e.id} />
      <path d={d} fill="none" stroke={ink} strokeWidth={selected ? 3 : 2} strokeLinecap="round" strokeDasharray={DASHES[styleOf(e, "path")]}
        className={cn(interactive && !selected && "canvas-stroke")} />
      {(e.toEnd ?? "arrow") === "arrow" && <polygon points={head(pb, c2, 12)} fill={ink} className={cn(interactive && !selected && "canvas-arrow")} />}
      {(e.fromEnd ?? "none") === "arrow" && <polygon points={head(pa, c1, 12)} fill={ink} className={cn(interactive && !selected && "canvas-arrow")} />}
      {!editingLabel && e.label ? (
        <foreignObject x={mid.x - 120} y={mid.y - 14} width={240} height={28} style={{ overflow: "visible", pointerEvents: "none" }}>
          <div className="flex h-full items-center justify-center" data-edge-label={e.id}>
            <span style={{ pointerEvents: interactive ? "auto" : "none" }} className="max-w-full cursor-pointer truncate rounded-[6px] bg-background px-1.5 text-[14px] text-foreground" data-canvas-edge={e.id}>{String(e.label)}</span>
          </div>
        </foreignObject>
      ) : null}
    </g>
  )
})

export function Preview({ pa, sa, pb, sb, start = false, end = true }: { pa: Pt; sa: Side; pb: Pt; sb: Side | null; start?: boolean; end?: boolean }) {
  const { d, c1, c2 } = curve(pa, sa, pb, sb)
  return <g>
    <path d={d} fill="none" stroke="var(--primary)" strokeWidth={2} strokeDasharray={sb ? undefined : "6 5"} />
    {start && <polygon points={head(pa, c1, 12)} fill="var(--primary)" />}
    {end && <polygon points={head(pb, sb ? c2 : c1, 12)} fill="var(--primary)" />}
    {sb && <circle cx={pb.x} cy={pb.y} r={px(6)} fill="var(--primary)" />}
  </g>
}
