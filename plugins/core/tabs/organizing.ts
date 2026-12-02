import { useSyncExternalStore } from "react"
import { dismissNotice, notifyError, pluginOn, type Arranged } from "@vaultite"

type Organizing = { busy: boolean; gen: number; held: { r: Arranged; until: number } | null }
export const TOAST = "tabs-organize"
export const now: Organizing = { busy: false, gen: 0, held: null }
const heard = new Set<() => void>()
export const tell = () => { for (const f of heard) f() }
const listen = (f: () => void) => { heard.add(f); return () => { heard.delete(f) } }

export const useOrganizing = () => useSyncExternalStore(listen, () => now.busy)
export const canOrganize = () => pluginOn("claude-code")
export const canUndoOrganize = () => !!now.held && Date.now() < now.held.until

export function undoOrganize() {
  const h = now.held
  now.held = null
  tell()
  dismissNotice(TOAST)
  h?.r.undo()
}

export function stopOrganizing() {
  now.gen++
  now.busy = false
  tell()
  dismissNotice(TOAST)
}

const organizer = () => import("./organizer")
export function organizeTabs(scope?: string) {
  organizer().then((m) => m.organizeTabs(scope), (e) => notifyError(e, "Couldn't organize tabs", { id: TOAST }))
}
export const organizeAnswer = async (m: { group?: unknown }) => (await organizer()).organize(m.group ? String(m.group) : undefined)
