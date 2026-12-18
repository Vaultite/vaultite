import { memo, useMemo, type Ref } from "react"
import { cn } from "@vaultite"
import { pointsOf, type Ink } from "./ink"
import { inkPath } from "./inkpath"
import { inkLook, px } from "./look"

type Props = { node: Ink; selected: boolean; moving: boolean; dim: boolean; interactive: boolean }

const Stroke = memo(function Stroke({ node: n, selected, moving, dim, interactive }: Props) {
  const { points, pressure, size } = n
  const { d, filled } = useMemo(() => inkPath(pointsOf({ points, pressure }), size), [points, pressure, size])
  const { color, opacity } = inkLook(n)
  return (
    <g transform={`translate(${n.x} ${n.y})`} data-canvas-node={n.id} data-type="ink" data-dim={dim ? "" : undefined} className={cn("canvas-node", interactive && (moving ? "cursor-grabbing" : "cursor-grab"))}>
      <path d={d} fill={filled ? color : "none"} stroke={filled ? "none" : color} strokeWidth={size} strokeLinecap="round" strokeLinejoin="round" opacity={opacity}
        style={{ pointerEvents: interactive ? (filled ? "fill" : "stroke") : "none" }} />
      {selected && <rect width={n.width} height={n.height} fill="none" stroke="var(--primary)" style={{ rx: px(4), strokeWidth: px(1.5) }} data-canvas-picked />}
    </g>
  )
})

export function InkLayer({ ref, strokes, selected, moving, dim, interactive }: {
  ref: Ref<SVGSVGElement>; strokes: Ink[]; selected: Set<string>; moving: (id: string) => boolean; dim: (n: Ink) => boolean; interactive: boolean
}) {
  return (
    <svg ref={ref} className="pointer-events-none absolute top-0 left-0 overflow-visible" width="1" height="1" data-canvas-ink>
      {strokes.map((n) => <Stroke key={n.id} node={n} selected={selected.has(n.id)} moving={moving(n.id)} dim={dim(n)} interactive={interactive} />)}
    </svg>
  )
}
