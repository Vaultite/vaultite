import { createContext, useContext } from "react"

export function inOrder<P extends { sort: number }>(own: P[], added: P[]): P[] {
  return [...own.map((p, i) => ({ p, i })), ...added.map((p, i) => ({ p, i: own.length + i }))].sort((a, b) => a.p.sort - b.p.sort || a.i - b.i).map((x) => x.p)
}

export const ADDED_SORT = 100
export const PROPERTIES_SORT = 20

export const placedOnce = (times: number) => times === 1

export const WrappedByPlugin = createContext(false)
export const useWrappedByPlugin = () => useContext(WrappedByPlugin)
