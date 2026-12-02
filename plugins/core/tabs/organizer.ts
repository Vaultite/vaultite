import { useSyncExternalStore } from "react"
import {
  arrangeTabs, dismissNotice, groupName, haptic, notify, notifyError, panesOf, pluginOn, post, tabLabel, tabListNow,
  type Arranged, type TabList,
} from "@vaultite"
import type { OrganizeAsk, Plan } from "./organizeplan"

const TOAST = "tabs-organize", UNDO_MS = 30 * 60_000, BIG = 6
let busy = false, gen = 0, held: { r: Arranged; until: number } | null = null
const heard = new Set<() => void>()
const tell = () => { for (const f of heard) f() }
const listen = (f: () => void) => { heard.add(f); return () => { heard.delete(f) } }
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`

export const useOrganizing = () => useSyncExternalStore(listen, () => busy)
export const canOrganize = () => pluginOn("claude-code")
export const canUndoOrganize = () => !!held && Date.now() < held.until

const looseIn = (l: TabList, scope?: string) => l.tabs.filter((t) => !t.pinned && (scope ? t.group === scope : !t.group)).length
const biggest = (l: TabList) => (l.groups ?? []).map((g) => ({ g, n: l.tabs.filter((t) => t.group === g.id).length }))
  .filter((x) => x.n >= BIG).sort((a, b) => b.n - a.n)[0]?.g

function askOf(l: TabList, scope?: string): OrganizeAsk {
  return {
    tabs: l.tabs.map((t) => ({ id: t.id, title: tabLabel(t, null).label, where: panesOf(t).slice(0, 8).map((p) => p.to), pinned: !!t.pinned, group: t.group })),
    groups: (l.groups ?? []).map((g) => ({ id: g.id, name: g.name })),
    scope,
  }
}

type Organized = { grouped: number; groups: number; made: number; names: string[] }
const NONE: Organized = { grouped: 0, groups: 0, made: 0, names: [] }

function applyPlan(plan: Plan): Organized {
  const r = plan.groups.length ? arrangeTabs(plan.groups, { fold: true }) : null
  if (!r?.moved) { notify("Your tabs are already organized", { id: TOAST }); return NONE }
  held = { r, until: Date.now() + UNDO_MS }
  tell()
  haptic("success")
  const l = tabListNow(), touched = [...r.made, ...new Set(plan.groups.flatMap((g) => (g.group ? [g.group] : [])))]
  const names = touched.flatMap((id) => { const g = l.groups?.find((x) => x.id === id); return g ? [groupName(g)] : [] })
  const said = r.made.length ? `Organized ${plural(r.moved, "tab")} into ${plural(touched.length, "group")}` : `Added ${plural(r.moved, "tab")} to ${plural(touched.length, "group")}`
  notify(said, { id: TOAST, duration: 10_000, action: { label: "Undo", run: undoOrganize } })
  return { grouped: r.moved, groups: touched.length, made: r.made.length, names }
}

export function undoOrganize() {
  const h = held
  held = null
  tell()
  dismissNotice(TOAST)
  h?.r.undo()
}

export function stopOrganizing() {
  gen++
  busy = false
  tell()
  dismissNotice(TOAST)
}

function nothingLoose(l: TabList, scope?: string): Organized {
  const big = scope ? undefined : biggest(l)
  if (big) notify("Every tab is already in a group", { id: TOAST, action: { label: `Organize ${groupName(big)}`, run: () => organizeTabs(big.id) } })
  else notify("Your tabs are already organized", { id: TOAST })
  return NONE
}

async function organize(scope?: string): Promise<Organized> {
  if (busy) throw new Error("the tabs are being organized already")
  const l = tabListNow(), n = looseIn(l, scope)
  if (scope && !l.groups?.some((g) => g.id === scope)) throw new Error(`no tab group ${scope} (vau tabs lists them)`)
  if (n < 2) return nothingLoose(l, scope)
  const me = ++gen
  busy = true
  tell()
  notify(`Organizing ${plural(n, "tab")}…`, { id: TOAST, duration: Infinity, action: { label: "Stop", run: stopOrganizing } })
  try {
    const plan = await post<Plan>("tabs/organize", askOf(l, scope))
    return me === gen ? applyPlan(plan) : NONE
  } catch (e) {
    if (me !== gen) return NONE
    throw e
  } finally {
    if (me === gen) { busy = false; tell() }
  }
}

export function organizeTabs(scope?: string) {
  organize(scope).catch((e) => notifyError(e, "Couldn't organize tabs", { id: TOAST, action: { label: "Try again", run: () => organizeTabs(scope) } }))
}
export const organizeAnswer = (m: { group?: unknown }) => organize(m.group ? String(m.group) : undefined)
