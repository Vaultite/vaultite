import { lazy, useEffect, useState } from "react"
import { usePluginSettings } from "@vaultite"
import type { Agent } from "../live"
import type { Drawn, Mood } from "./gem"

export type Character = Drawn | "own"
const IDS: Character[] = ["vaulty", "layered", "terminal", "holo", "own"]
export type Look = { character: Character; sprite: string; face: boolean; celebrate: boolean; mood: boolean; turn: boolean }
export type LookKey = "character" | "sprite" | "cursor" | "celebrate" | "mood" | "turn"

export function useLook(): Look {
  const [s] = usePluginSettings("companion")
  return { character: IDS.find((c) => c === s?.character) ?? "vaulty", sprite: String(s?.sprite ?? ""), face: s?.cursor !== "arrow",
    celebrate: s?.celebrate !== false, mood: s?.mood !== false, turn: s?.turn === true }
}

export const OOPS_MS = 2500, HAPPY_MS = 2500, CELEBRATE_MS = 1500
const BUSY = new Set<Agent["state"]>(["reading", "thinking", "starting"])

function useWithin(t: number | undefined, ms: number) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const left = t ? t + ms - Date.now() : 0
    const show = setTimeout(() => setOn(left > 0), 0)
    const hide = left > 0 ? setTimeout(() => setOn(false), left) : undefined
    return () => { clearTimeout(show); clearTimeout(hide) }
  }, [t, ms])
  return on
}

export function useMood(a: Agent, look: Look, motion: boolean) {
  const oops = useWithin(a.oops, OOPS_MS), happy = useWithin(a.done, HAPPY_MS), party = useWithin(a.done, CELEBRATE_MS)
  const celebrating = look.face && look.celebrate && motion && party
  const busy: Mood = BUSY.has(a.state) || a.asks ? "thinking" : "idle"
  const mood: Mood = !look.mood && !celebrating ? "idle" : oops ? "oops" : happy ? "happy" : busy
  return { mood, celebrating }
}

export const celebrateAt = (at: { x: number; y: number }) => ({ x: at.x + 140 > innerWidth ? -70 : 78, y: at.y + 175 > innerHeight ? -60 : 113 })

export const CompanionPage = lazy(() => import("./LookPage").then((m) => ({ default: m.LookPage })))
