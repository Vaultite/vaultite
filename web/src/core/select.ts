import { useEffect, useRef } from "react"
import { CheckSquare, SquareDashed, SquareMousePointer } from "lucide-react"
import { registerCommands } from "@/core/commands"
import { coarse } from "@/core/haptics"
import { isMac } from "@/core/platform"
import { menuShowing, type MenuItem } from "@/components/ContextMenu"
import { signal } from "@/core/signal"
import { plural } from "@/lib/utils"
import { elementOf } from "@/core/dom"

/** A list's selection: `menu` (what the selected can do together), `noun` (one's and several's name) and `order`, every key in order when the list draws only the rows near the screen. */
export type Selectable = { menu: (keys: string[]) => MenuItem[]; noun?: [string, string]; order?: () => string[] }

type Sel = { list: string; keys: string[]; set: Set<string>; anchor: string | null; touch: boolean }
let sel: Sel | null = null
const subs = signal()
function put(next: Sel | null) {
  sel = next && !next.keys.length && !next.touch ? null : next
  subs.notify()
}
const make = (list: string, keys: string[], anchor: string | null, touch = false): Sel => {
  const uniq = [...new Set(keys)]
  return { list, keys: uniq, set: new Set(uniq), anchor, touch }
}

const defs = new Map<string, Selectable[]>()
const lists = { get: (list: string) => defs.get(list)?.at(-1), has: (list: string) => !!defs.get(list)?.length }
/** Make a list selectable while mounted (the box: `data-select-list={list}`, a row: `data-select-key`): Select all and a ⇧-click's run follow `def.order`, else the rows on screen. */
export function useSelectable(list: string, def: Selectable) {
  const ref = useRef(def)
  useEffect(() => { ref.current = def })
  useEffect(() => {
    const proxy: Selectable = { menu: (keys) => ref.current.menu(keys), get noun() { return ref.current.noun }, get order() { return ref.current.order } }
    defs.set(list, [...(defs.get(list) ?? []), proxy])
    return () => {
      defs.set(list, (defs.get(list) ?? []).filter((d) => d !== proxy))
      if (!lists.has(list) && sel?.list === list) put(null)
    }
  }, [list])
}

export const getSelection = () => sel
/** The keys selected in a list, in the order they were picked (none: empty). */
export const selectedIn = (list: string) => (sel?.list === list ? sel.keys : [])
/** Whether this row is selected: drawn again only when that changes. */
export const useSelected = (list: string, key: string) => subs.use(() => !!sel && sel.list === list && sel.set.has(key))
const none: ReadonlySet<string> = new Set()
/** The keys selected in a list, live (for a short list drawn in one piece; long ones ask per row: useSelected). */
export const useSelectedKeys = (list: string): ReadonlySet<string> => subs.use(() => (sel?.list === list ? sel.set : none))
export const useSelectionState = () => subs.use(() => sel)
/** A phone selecting (in this list): taps pick rows, and swipes rest. */
export const useSelecting = (list?: string) => subs.use(() => !!sel?.touch && (!list || sel.list === list))
export const selecting = () => !!sel?.touch
export function clearSelection() { if (sel) put(null) }

let fromKeys = false
export function asKeys(fn: () => void) { fromKeys = true; try { fn() } finally { fromKeys = false } }

export const listOrders = new WeakMap<HTMLElement, () => string[]>()
const keysIn = (box: HTMLElement) => listOrders.get(box)?.() ?? lists.get(box.dataset.selectList ?? "")?.order?.() ?? shownRows(box).map((r) => r.dataset.selectKey!)
function rowsOf(el: Element | null, list: string) {
  const box = el?.closest<HTMLElement>(`[data-select-list="${CSS.escape(list)}"]`)
  return box ? keysIn(box) : []
}
const shownRows = (box: HTMLElement) =>
  [...box.querySelectorAll<HTMLElement>("[data-select-key]")].filter((r) => r.getClientRects().length > 0 && r.closest("[data-select-list]") === box)

/** A row's click: ⌘ (Ctrl) adds or takes it, ⇧ the run from the last picked (first from `current`, the open row, as
 *  in Finder); a phone selecting adds or takes. True when it was that; a plain click lets go and is the row's. */
export function selectClick(e: React.MouseEvent | MouseEvent, list: string, key: string, current?: string | null) {
  if (fromKeys || e.button !== 0) return false
  const mine = sel?.list === list ? sel : null
  if (mine?.touch) { e.preventDefault(); toggle(list, key); return true }
  const mod = isMac ? e.metaKey : e.ctrlKey
  if (e.shiftKey) {
    e.preventDefault()
    const order = rowsOf(elementOf(e.currentTarget), list)
    const from = mine?.anchor && order.includes(mine.anchor) ? mine.anchor : current && order.includes(current) ? current : key
    const [a, b] = [order.indexOf(from), order.indexOf(key)].sort((x, y) => x - y)
    const run = a < 0 || b < 0 ? [key] : order.slice(a, b + 1)
    put(make(list, mod && mine ? [...mine.keys, ...run] : run, from))
    return true
  }
  if (mod) {
    e.preventDefault()
    const seed = mine ? mine.keys : current && current !== key && rowsOf(elementOf(e.currentTarget), list).includes(current) ? [current] : []
    put(make(list, seed.includes(key) ? seed.filter((k) => k !== key) : [...seed, key], key))
    return true
  }
  if (sel) put(null)
  return false
}

function toggle(list: string, key: string) {
  const mine = sel?.list === list ? sel : null
  const keys = mine?.set.has(key) ? mine.keys.filter((k) => k !== key) : [...(mine?.keys ?? []), key]
  put(make(list, keys, key, mine?.touch))
}

/** What a right-click or a drag on this row is about: every selected key when it's one of several, else null (and a
 *  right-click elsewhere lets the selection go, as in Finder). */
export function selectionFor(list: string, key: string, letGo = true): string[] | null {
  if (sel?.list === list && sel.set.has(key) && (sel.keys.length > 1 || sel.touch)) return sel.keys
  if (letGo && sel && !sel.touch) put(null)
  return null
}

/** A row's menu: the list's menu for the selection when the row is in one, else its own. */
export function rowMenu(list: string, key: string, own: () => MenuItem[]): () => MenuItem[] {
  return () => {
    const keys = selectionFor(list, key)
    if (keys) return selectionMenu(list, keys)
    const pick = selectItem(list, key), items = own()
    return pick.length ? [...pick, ...items.map((it, i) => (i ? it : { ...it, sep: true }))] : items
  }
}

export function selectionMenu(list: string, keys: string[]): MenuItem[] {
  const def = lists.get(list)
  if (!def) return []
  const after = (it: MenuItem): MenuItem => ({ ...it, run: () => { clearSelection(); it.run() }, items: it.items?.map(after) })
  return [{ label: countOf(list, keys.length), caption: true, run: () => {} }, ...def.menu(keys).map((it, i) => after(i ? it : { ...it, sep: true }))]
}
export const countOf = (list: string, n: number) => {
  const [one, many] = lists.get(list)?.noun ?? ["item", "items"]
  return `${plural(n, one, many)} selected`
}

/** Phones (no keys): "Select" in a row's menu starts selecting with it. */
export function selectItem(list: string, key: string): MenuItem[] {
  if (!coarse || !lists.has(list)) return []
  return [{ label: "Select", icon: CheckSquare, run: () => put(make(list, [key], key, true)) }]
}
/** Start a phone's select mode in a list with nothing picked yet (a list's own Select button). */
export const startSelecting = (list: string) => put(make(list, [], null, true))

/** What a row draws while selected: `data-selected`, styled once in index.css. */
export const selectedAttr = (on: boolean) => (on ? { "data-selected": "" } : {})

const ROW = "[data-keyrow]"
export const OWN = "[data-own-keys]"
const owned = () => !!document.activeElement?.closest(OWN)
function keyRow() {
  const a = document.activeElement
  const row = a instanceof HTMLElement ? a.closest<HTMLElement>("[data-select-key]") ?? a.querySelector<HTMLElement>(":scope > [data-select-key]") : null
  const list = row?.closest<HTMLElement>("[data-select-list]")?.dataset.selectList
  return row && list && lists.has(list) ? { row, list, key: row.dataset.selectKey! } : null
}
function extend(delta: 1 | -1) {
  const at = keyRow()
  if (!at) return
  const box = at.row.closest<HTMLElement>("[data-select-list]")!
  const order = keysIn(box)
  const i = order.indexOf(at.key), key = order[i + delta]
  const next = key === undefined || i < 0 ? null : shownRows(box).find((r) => r.dataset.selectKey === key)
  if (!next) return
  selectTo(at.list, order, at.key, key)
  const focus = next.matches(ROW) ? next : next.querySelector<HTMLElement>(ROW) ?? next
  focus.focus({ preventScroll: true })
  focus.scrollIntoView({ block: "nearest" })
}
export function selectTo(list: string, order: string[], from: string, key: string) {
  const anchor = sel?.list === list && sel.anchor && order.includes(sel.anchor) ? sel.anchor : from
  const [a, b] = [order.indexOf(anchor), order.indexOf(key)].sort((x, y) => x - y)
  if (a >= 0) put(make(list, order.slice(a, b + 1), anchor))
}
function selectAll() {
  const at = keyRow()
  if (!at) return
  put(make(at.list, keysIn(at.row.closest<HTMLElement>("[data-select-list]")!), at.key))
}

if (typeof window !== "undefined") {
  addEventListener("pointerdown", (e) => {
    if (!sel || sel.touch || !(e.target instanceof Element)) return
    if (e.target.closest(`[data-select-list="${CSS.escape(sel.list)}"], [role=menu], [data-selection-bar], dialog, .fixed.inset-0`)) return
    put(null)
  }, true)
}

registerCommands([
  { id: "list:select-down", name: "Select the next row too", keys: ["Shift+ArrowDown"], when: () => !!keyRow() && !owned(), run: () => extend(1), icon: SquareMousePointer },
  { id: "list:select-up", name: "Select the row above too", keys: ["Shift+ArrowUp"], when: () => !!keyRow() && !owned(), run: () => extend(-1), icon: SquareMousePointer },
  { id: "list:select-all", name: "Select every row in the list", keys: ["Mod+A"], when: () => !!keyRow(), run: selectAll, icon: CheckSquare },
  { id: "list:select-none", name: "Clear the selection", keys: ["Escape"], when: () => !!sel && !menuShowing(), run: clearSelection, icon: SquareDashed },
])
