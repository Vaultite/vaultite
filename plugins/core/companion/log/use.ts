import { useEffect, useSyncExternalStore, type RefObject } from "react"
import type { MenuItem } from "@vaultite"
import { type Agent, getState, subscribe } from "../live"
import { searchWanted } from "./menu"
import type { Show } from "./stream.ts"

const AWAY = (name: string): Agent => ({ name, tint: "orange", state: "away", t: 0 })

export function useCompanion() {
  const name = useSyncExternalStore(subscribe, () => getState().name)
  const agent = useSyncExternalStore(subscribe, () => getState().agents.find((a) => a.name.toLowerCase() === getState().name.toLowerCase()))
  return { name, agent: agent ?? AWAY(name) }
}

export function useSearchAsked(field: RefObject<HTMLInputElement | null>) {
  const n = useSyncExternalStore(searchWanted.subscribe, searchWanted.now)
  useEffect(() => { if (n) requestAnimationFrame(() => field.current?.focus()) }, [n, field])
}

const SHOWS: { show: Show; label: string }[] = [{ show: "all", label: "Everything" }, { show: "said", label: "What you said" }, { show: "sessions", label: "Sessions" }]
export const showLabel = (s: Show) => SHOWS.find((x) => x.show === s)?.label ?? "Everything"
export const showItems = (now: Show, set: (s: Show) => void): MenuItem[] => SHOWS.map((x) => ({ label: x.label, checked: x.show === now, run: () => set(x.show) }))

