import type { ReactNode } from "react"
import type { Virtual } from "@vaultite"
import { time } from "./menu"
import { Cards, Laters, NeedsCard } from "./Sessions"
import type { Item } from "./stream.ts"
import { dayLabel } from "./spacing.ts"
import { Turn } from "./Turn"

type Row = { it: Item; next: number; now: number; thinking: boolean; ringed?: string; ring: (id: string) => void }
export function ItemBody({ it, next, now, thinking, ringed, ring }: Row) {
  switch (it.k) {
    case "day": return <div className="lg-day">{dayLabel(it.day)}</div>
    case "gap": return <div className="lg-day" data-gap-label>{time(it.t)}</div>
    case "turn": return <Turn it={it} next={next} now={now} live={false} thinking={thinking} ringed={ringed} />
    case "cards": return <Cards list={it.list} asking={it.asking} ringed={ringed} now={now} />
    case "laters": return <Laters list={it.list} back={ring} />
    case "needs": return <NeedsCard s={it.s} now={now} />
  }
}

export function Drawn({ v, row }: { v: Virtual; row: (i: number) => ReactNode }) {
  const out: ReactNode[] = []
  for (const { index, gap } of v.slots) {
    if (gap > 0.5) out.push(<div key={`gap:${index}`} aria-hidden data-spacer style={{ height: gap }} />)
    out.push(row(index))
  }
  if (v.rest > 0.5) out.push(<div key="rest" aria-hidden data-spacer style={{ height: v.rest }} />)
  return <>{out}</>
}
