import type { ComponentType } from "react"
import { signal } from "@/core/signal"

export type IconAsk = {
  imageFor?: string
  title: string; current?: string; onPick: (name: string) => void; onClose?: () => void
  noIcon?: { label: string; mark: ComponentType<{ className?: string }>; onPick: () => void } }
let asking: IconAsk | null = null
const subs = signal()
/** Ask the user for an icon: `onPick` gets its name (`guitar`), the emoji or `image:<light path> | <dark path>` (dark optional); `onClose` runs as it closes, picked or not. */
export function pickIcon(a: IconAsk | null) { asking = a; subs.notify() }
export const useIconAsk = () => subs.use(() => asking)
