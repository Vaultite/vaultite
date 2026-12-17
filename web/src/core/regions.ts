import { createContext, useContext } from "react"
import type { PluginDef, RegionItem } from "@/core/define"

export function inOrder<P extends { sort: number }>(own: P[], added: P[]): P[] {
  return [...own.map((p, i) => ({ p, i })), ...added.map((p, i) => ({ p, i: own.length + i }))].sort((a, b) => a.p.sort - b.p.sort || a.i - b.i).map((x) => x.p)
}

export const ADDED_SORT = 100
export const PROPERTIES_SORT = 20

const afterProperties = (items: Record<string, RegionItem>) =>
  Object.fromEntries(Object.entries(items).map(([name, item]) => [name, { ...item, sort: PROPERTIES_SORT + Math.max(0, item.sort ?? ADDED_SORT) }]))

export function withEarlierNames(def: PluginDef): PluginDef {
  const { noteTop, noteEnd, ...rest } = def
  if (!noteTop && !noteEnd) return def
  const top = { ...(noteTop && afterProperties(noteTop)), ...rest.add?.["note.top"] }, end = { ...noteEnd, ...rest.add?.["note.end"] }
  return { ...rest, add: { ...rest.add, "note.top": top, "note.end": end } }
}

export const placedOnce = (times: number) => times === 1

export const WrappedByPlugin = createContext(false)
export const useWrappedByPlugin = () => useContext(WrappedByPlugin)
