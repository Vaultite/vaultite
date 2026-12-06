import { dateText } from "@vaultite"
import { localDay } from "../talkfold.ts"
import type { Item } from "./stream.ts"

export const dayLabel = (day: string) => {
  const today = localDay(Date.now()), yesterday = localDay(Date.now() - 86_400_000)
  return day === today ? "Today" : day === yesterday ? "Yesterday" : dateText(new Date(`${day}T12:00`), { weekday: "short", month: "short", day: "numeric" })
}

export function gapOf(items: Item[], i: number) {
  const it = items[i], was = items[i - 1]
  if (!was) return "first"
  if (it.k === "day") return "day"
  if (was.k === "day" || was.k === "gap") return "label"
  return was.k === "laters" && it.k === "laters" ? "tight" : "gap"
}

export function nextTurns(items: Item[], far: number): number[] {
  const out: number[] = []
  let next = far
  for (let i = items.length - 1; i >= 0; i--) { out[i] = next; const it = items[i]; if (it.k === "turn") next = it.t }
  return out
}
