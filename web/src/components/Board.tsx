import { useRef, type ComponentProps, type CSSProperties, type MouseEvent, type ReactNode } from "react"
import { Ellipsis } from "lucide-react"
import { HeadingButton } from "@/components/Button"
import { FilterField } from "@/components/kit"
import { useLaneOrder, type LaneOrder } from "@/core/laneorder"
import { cn } from "@/lib/utils"

type Data = Record<`data-${string}`, string | number | boolean | undefined>

const READING_WIDTH = 848, LANE_WIDTH = 312
const EVEN_ROWS_BY_LANES = [
  "", "",
  "@min-[444px]:grid-cols-2",
  "@min-[444px]:grid-cols-2 @min-[672px]:grid-cols-3",
  "@min-[444px]:grid-cols-2 @min-[900px]:grid-cols-4",
  "@min-[444px]:grid-cols-2 @min-[672px]:grid-cols-3 @min-[1128px]:grid-cols-5",
  "@min-[444px]:grid-cols-2 @min-[672px]:grid-cols-3",
  "@min-[444px]:grid-cols-2 @min-[672px]:grid-cols-3 @min-[900px]:grid-cols-4",
  "@min-[444px]:grid-cols-2 @min-[672px]:grid-cols-3 @min-[900px]:grid-cols-4",
  "@min-[444px]:grid-cols-2 @min-[672px]:grid-cols-3 @min-[1128px]:grid-cols-5",
] as const

export function BoardPage({ lanes, className, style, ...rest }: { lanes: number } & ComponentProps<"div"> & Data) {
  return <div {...rest} className={cn("@container mx-auto pb-10", className)} style={{ maxWidth: Math.max(READING_WIDTH, lanes * LANE_WIDTH), ...style }} />
}

export function BoardTools({ children, ...filter }: { children: ReactNode } & ComponentProps<typeof FilterField>) {
  return <div className="flex items-center justify-end gap-2 max-md:basis-full">{children}<FilterField {...filter} className="md:w-48 md:flex-none" /></div>
}

type BoardProps = { lanes: number } & ComponentProps<"div"> & Data
export function Board({ lanes, className, ...rest }: BoardProps) {
  return <div {...rest} className={cn("relative grid gap-3", EVEN_ROWS_BY_LANES[Math.min(lanes, EVEN_ROWS_BY_LANES.length - 1)], className)} />
}
export function OrderedBoard({ order, ...rest }: { order: LaneOrder } & BoardProps) {
  const box = useRef<HTMLDivElement>(null)
  useLaneOrder(box, order)
  return <Board {...rest} ref={box} />
}

function laneWash(color: string | undefined, strong: boolean): CSSProperties | undefined {
  if (!color) return undefined
  const c = (p: number) => `color-mix(in oklab, ${color} ${p}%, transparent)`
  return { backgroundImage: `linear-gradient(${c(strong ? 26 : 16)}, ${c(strong ? 14 : 5)} 7rem, ${c(strong ? 14 : 5)})` }
}

export function Lane({ color, on, taking, lifted, className, ...rest }: { color?: string; on?: boolean; taking?: boolean; lifted?: boolean } & Omit<ComponentProps<"section">, "color"> & Data) {
  return <section {...rest} style={laneWash(color, !!taking)}
    className={cn("glass flex min-w-0 flex-col rounded-card p-2 @min-[444px]:min-h-40", (on || taking) && "outline-[1.5px] -outline-offset-1 outline-primary/60", lifted && "opacity-40", className)} />
}

export function LaneHead({ mark, count, more, children, className, ...rest }: {
  mark: ReactNode; count?: ReactNode; more?: { label: string; onClick: (e: MouseEvent<HTMLButtonElement>) => void } & Data; children: ReactNode
} & ComponentProps<"div"> & Data) {
  return (
    <div {...rest} className={cn("flex h-8 shrink-0 items-center gap-2 px-1.5 pb-1 select-none", rest.onPointerDown && "cursor-grab", className)}>
      {mark}
      <div className="flex min-w-0 flex-1 items-center gap-2 text-[14px] font-semibold">{children}</div>
      {count !== undefined && <span className="shrink-0 text-[12px] text-muted-foreground tabular-nums">{count}</span>}
      {more && <HeadingButton icon={Ellipsis} tip="More" data-no-drag="" {...more} />}
    </div>
  )
}
