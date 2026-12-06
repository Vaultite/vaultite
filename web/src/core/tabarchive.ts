import { useSyncExternalStore } from "react"
import { clean, focusedPane, newPaneId, newTabId, mapPlaces, placesIn, tabOf, type Tab } from "../../../core/layout.ts"
import { scopedState, subscribeScoped } from "@/core/scope"
import { isNumber, isObj, isText } from "../../../core/values.ts"
import { archivesAfter, archivingDue, canReopenTab, closeToArchive, findOpen, lastClosedAt, paneById, reopenTab, restoreTab, selectPane, tabById, unseenTabs } from "@/core/workspace"
import { fileTarget, tabPath } from "../../../core/target.ts"

/** An archived tab: its panes (`tab`), what its focused pane showed (`to`) and what it was called, its place in the
 *  list, and when it was archived. Its panes' history stays behind, as it does in the workspace's file. */
export type ArchivedTab = { id: string; to: string; title: string; at: number; tab: Tab; archived: number }

const MAX = 200
const kept = scopedState<unknown>("core:archived-tabs", [], "workspace")
function okEntry(e: unknown): ArchivedTab[] {
  if (!isObj(e) || !isText(e.id) || !isText(e.to) || !isNumber(e.archived)) return []
  const at = isNumber(e.at) ? e.at : 0, title = isText(e.title) ? e.title : ""
  const tab = e.tab ? clean({ tabs: [e.tab], active: isObj(e.tab) ? e.tab.id : undefined })?.tabs[0]
    : { ...tabOf(e.to, { id: `t${e.id}`, pane: e.id }), ...(isText(e.set) && e.set ? { group: e.set } : {}) }
  return tab ? [{ id: tab.id, to: focusedPane(tab).to, title, at, tab, archived: e.archived }] : []
}
const NONE: ArchivedTab[] = []
let raw: unknown, list = NONE
/** The archived tabs, the latest first. */
export function archivedTabs(): ArchivedTab[] {
  const v = kept.get()
  if (v !== raw) { raw = v; list = Array.isArray(v) ? v.flatMap(okEntry) : NONE }
  return list
}
export const useArchivedTabs = () => useSyncExternalStore(subscribeScoped, archivedTabs)
const save = (next: ArchivedTab[]) => kept.set(next.filter((e, i) => next.findIndex((x) => x.to === e.to) === i).slice(0, MAX))

/** Archive the tabs unseen for longer than the setting says (none while it's Never), named by `title` as their tab is.
 *  The same on every device (it goes by the stamps the tabs carry), so two devices archiving at once agree. */
export function archiveUnseen(title: (t: Tab) => string): ArchivedTab[] {
  const after = archivesAfter()
  const due = archivingDue() ? unseenTabs(Date.now() - after) : []
  if (!due.length) return []
  const names = new Map(due.map((t) => [t.id, title(t)]))
  const now = Date.now()
  const gone = closeToArchive(due.map((t) => t.id)).map(({ tab, at }): ArchivedTab =>
    ({ id: tab.id, to: focusedPane(tab).to, title: names.get(tab.id) ?? "", at, tab, archived: now }))
  save([...gone, ...archivedTabs()])
  return gone
}

/** Reopen an archived tab where it was (it leaves the list), shown or (`shown` false) behind the tab on screen; one
 *  open again meanwhile is shown instead. */
export function reopenArchived(id: string, shown = true) {
  const e = archivedTabs().find((x) => x.id === id)
  if (!e) return
  removeArchived([id])
  const open = findOpen(e.to)
  if (open) { if (shown) selectPane(open.p.id); return }
  const taken = !!tabById(e.tab.id) || placesIn(e.tab).some((p) => paneById(p.id))
  const ids = new Map(placesIn(e.tab).map((p) => [p.id, taken ? newPaneId() : p.id]))
  const tab = taken ? { ...e.tab, id: newTabId(), root: mapPlaces(e.tab.root, (p) => ({ ...p, id: ids.get(p.id)! })), focus: ids.get(e.tab.focus) ?? e.tab.focus } : e.tab
  restoreTab({ tab, at: e.at }, shown)
}

export function reopenLatest(gone: (to: string) => boolean) {
  let a = archivedTabs()[0]
  while (a && gone(a.to)) { removeArchived([a.id]); a = archivedTabs()[0] }
  if (a && a.archived > lastClosedAt()) reopenArchived(a.id)
  else reopenTab(gone)
}
export const canReopen = () => canReopenTab() || archivedTabs().length > 0

export function removeArchived(ids: string[]) {
  const drop = new Set(ids), cur = archivedTabs()
  if (cur.some((e) => drop.has(e.id))) save(cur.filter((e) => !drop.has(e.id)))
}
/** Put archived tabs back in the list (Undo of a removal). */
export function restoreArchived(entries: ArchivedTab[]) {
  save([...entries, ...archivedTabs()].sort((a, b) => b.archived - a.archived))
}

/** A file was renamed or moved (or a folder with it): its archived tabs follow (Tabs' `onMove`). */
export function retargetArchived(from: string, to: string) {
  const map = (t: string) => { const f = tabPath(t); return f !== null && (f === from || f.startsWith(`${from}/`)) ? fileTarget(to + f.slice(from.length)) : t }
  const cur = archivedTabs()
  if (cur.some((e) => placesIn(e.tab).some((p) => map(p.to) !== p.to))) save(cur.map((e) => ({ ...e, to: map(e.to), tab: { ...e.tab, root: mapPlaces(e.tab.root, (p) => ({ ...p, to: map(p.to) })) } })))
}
