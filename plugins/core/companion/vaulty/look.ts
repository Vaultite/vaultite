import { lazy, useEffect, useState } from "react"
import { usePluginSettings } from "@vaultite"
import { type Agent, getState, subscribe } from "../live"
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

type Stamp = Pick<Agent, "oops" | "done"> & { oopsAt?: number; doneAt?: number }
const stamps = new Map<string, Stamp>()
function stamp(a: Agent) {
  const was = stamps.get(a.name), now = Date.now()
  stamps.set(a.name, { oops: a.oops, done: a.done, oopsAt: was && a.oops !== was.oops ? now : was?.oopsAt, doneAt: was && a.done !== was.done ? now : was?.doneAt })
}
const stampAll = () => getState().agents.forEach(stamp)
stampAll()
subscribe(stampAll)

export function useMood(a: Agent, look: Look, motion: boolean) {
  const at = stamps.get(a.name)
  const oops = useWithin(at?.oopsAt, OOPS_MS), happy = useWithin(at?.doneAt, HAPPY_MS), party = useWithin(at?.doneAt, CELEBRATE_MS)
  const celebrating = look.face && look.celebrate && motion && party
  const busy: Mood = BUSY.has(a.state) || a.asks ? "thinking" : "idle"
  const mood: Mood = !look.mood && !celebrating ? "idle" : oops ? "oops" : happy ? "happy" : busy
  return { mood, celebrating }
}

export const celebrateAt = (at: { x: number; y: number }) => ({ x: at.x + 140 > innerWidth ? -70 : 78, y: at.y + 175 > innerHeight ? -60 : 113 })

export const AiRows = lazy(() => import("../AiRows"))
