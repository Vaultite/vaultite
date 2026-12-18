import { useEffect, useId, useRef, useState } from "react"
import { AppWindow, Archive, Ellipsis, Layers2, ListCollapse, ListTree, MonitorSmartphone, PenLine, Pin, Plus, RotateCcw, Undo2, WandSparkles, X } from "lucide-react"
import {
  activePane, Badged, beforeStart, edgeScroller, canDropTab, closePane, closeTab, cn, coarse, colorVar, commandItems, definePlugin, editPrompt, promptEdited, resetPrompt, DEVICE, dragTab, dropTab, fmtAgo, foldGroupMoving, foldSplitMoving, groupMenu, groupName,
  groupsAsDrawn, HeadingButton, tabChipCount, tabIntoFolded, IconAction, isPopout, menuFor, openNewTab, isViewOpen, openView, paneById, paneMenuOf, panesOf, placeMenuOf, placesIn, placesOf, reorder, rightClickBelow, useArchivedTabs, useMenuShowing, pastEnd, put, rowMenu, RowKeys, selectClick,
  selectedAttr, selectPane, selectTab, SidebarHeading, SidebarRow, springing, springTabAt, startDrag, tabButtons, tabListDrop, tabMenuOf, tabPreview, tabPreviewOrder, TABS, tabSlot, tabSlotBeside, tabsMenu, useDrag, useDropHit,
  useDropTarget, useGroupIn, useGroupLines, useGrowIn, useListsIn, useReflow, useShrinkOut, useSelectable, useSelected, useSlide, useTabLabels, useTabList, useUiMarks,
  INCOMING, laidOut, PaneCard, phrase, t, tc, TabCard, useHoverCard,
  type DragItem, type Pane, type SidebarCtx, type Store, type Tab, type TabDrop, type TabGroup, type TabInfo, type TabList,
} from "@vaultite"
import type { Device, DeviceTab } from "./types"
import { TabGroupRow } from "./grouprow"
import { archivedAnswer, ArchivedView, archivedSearch, Archiver, followMove } from "./archived"
import { othersItem, settings } from "./settings"
import { canOrganize, canUndoOrganize, organizeAnswer, organizeTabs, undoOrganize } from "./organizing"
import { OrganizeButton } from "./OrganizeButton"
import { closeOn, deviceItems, deviceName, DeviceNameField, DevicesPanel, inPanel, KIND_ICON, LiveDot, openHere, tabItems, useDevices, useLeaving } from "./devices"


function Marks({ id }: { id: string }) {
  const marks = useUiMarks(id)
  return <>{marks.map((m, k) => (
    <HeadingButton key={k} icon={m.icon} label={m.label} data-no-drag className="text-primary" style={m.tint ? { color: m.tint } : undefined}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); m.run(e) }} />
  ))}</>
}

const isBlankTab = (t: Tab) => { const ps = panesOf(t); return ps.length === 1 && ps[0].to === "new" }

type Part = Tab["root"]
type Split = Extract<Part, { kids: Part[] }>
const isSplit = (n: Part): n is Split => "kids" in n
const tiledKids = (n: Split) => n.kids.flatMap((k, i) => (!isSplit(k) && k.float ? [] : [{ k, size: n.sizes[i] ?? 1 }]))
const linesOf = (n: Part): number => !isSplit(n) ? 1 : n.dir === "col" ? tiledKids(n).reduce((a, { k }) => a + linesOf(k), 0) : Math.max(1, ...tiledKids(n).map(({ k }) => linesOf(k)))
const MAX_LINES = 3
const stacks = (n: Part, room = MAX_LINES): number => !isSplit(n) ? 1
  : n.dir === "col" && linesOf(n) <= room ? linesOf(n) : Math.max(1, ...tiledKids(n).map(({ k }) => stacks(k, room)))

function SplitMap({ tab, active, info, listed }: { tab: Tab; active: boolean; info: (x: Tab | Pane) => TabInfo
  listed: boolean }) {
  const floats = panesOf(tab).filter((p) => p.float)
  const into = useDrag((d) => {
    const h = d?.hit, at = h?.data as TabDrop | undefined
    return h && h.target.startsWith(LIST) && at?.kind === "pane" ? at.pane : null
  })
  const line = active ? "border-foreground/20 ring-foreground/20" : "border-foreground/15 ring-foreground/15"
  const stacked = placesIn(tab).length > panesOf(tab).length
  const fold = stacked ? [{ label: listed ? t("Fold pane tabs") : t("List pane tabs"), icon: listed ? ListCollapse : ListTree, sep: true, run: () => foldSplitMoving(tab.id) }] : []
  const menu = (p: Pane) => menuFor(() => [...paneMenuOf(p.id), ...fold, { label: t("Tab"), icon: AppWindow, sep: !fold.length, run: () => {}, items: tabMenuOf(tab.id) }])
  const cell = (p: Pane, size: number, icon = false) => {
    const pi = info(p), on = active && p.id === tab.focus
    const mark = <Badged on={pi.badge}><pi.icon className={cn("size-4 shrink-0", pi.tint ? undefined : on ? "text-primary" : "text-muted-foreground", pi.iconClassName)} strokeWidth={2} style={pi.tint ? { color: pi.tint } : undefined} /></Badged>
    const lit = into === p.id ? "bg-primary/15" : !into && "hover:bg-foreground/[0.06]", more = placesOf(p).length - 1
    const sign = pi.mark && <IconAction action={pi.mark} className={icon ? undefined : "-ml-1 @max-[52px]:ml-0"}><pi.mark.icon className={cn("size-3.5 shrink-0", !pi.mark.tint && "text-muted-foreground")} strokeWidth={2.25} style={pi.mark.tint ? { color: pi.mark.tint } : undefined} /></IconAction>
    if (icon) return <span key={p.id} data-pane-half={p.id} data-ui={`pane:${p.id}`} onContextMenu={menu(p)} className={cn("flex h-5.5 shrink-0 items-center gap-1 rounded-[5px] px-1 ring-1 ring-inset transition-colors", line, lit)}>{mark}
      {sign}</span>
    return (
      <span key={p.id} data-pane-half={p.id} data-ui={`pane:${p.id}`} onContextMenu={menu(p)} style={{ flex: `${size} 1 0` }} className={cn("group/cell @container relative flex h-5.5 min-w-0 transition-colors", lit)}>
        <span className="flex w-full min-w-0 items-center gap-2 px-1 @max-[90px]:gap-1 @max-[52px]:justify-center">
          {mark}
          {sign}
          <span className={cn("min-w-0 flex-1 overflow-hidden fade-end @max-[52px]:hidden", active && !on && "font-normal text-muted-foreground")}>{pi.label}</span>
          {more > 0 && <button type="button" data-cell-more data-no-drag aria-expanded={listed} aria-label={listed ? t("Fold pane tabs") : t({ one: "List {name}'s {count} tab", other: "List {name}'s {count} tabs" }, { name: pi.label, count: more + 1 })}
            data-tip={listed ? t("Fold tabs") : t("Show tabs")} onClick={(e) => { e.preventDefault(); e.stopPropagation(); foldSplitMoving(tab.id) }}
            className={cn("mr-4.5 grid h-4.5 min-w-4.5 shrink-0 cursor-pointer place-items-center rounded-[4px] px-1 text-[11px] font-normal tabular-nums transition-colors",
              "hover:bg-foreground/[0.08] hover:text-foreground @max-[72px]:hidden",
              listed ? "bg-foreground/[0.08] text-muted-foreground" : "text-tertiary")}>+{more}</button>}
        </span>
        <button type="button" data-cell-close={p.id} data-no-drag aria-label={t("Close {name}", { name: pi.label })} data-tip={t("Close pane")}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); closePane(p.id) }}
          className="pointer-events-none absolute inset-y-0 right-0.5 my-auto grid size-4.5 cursor-pointer place-items-center rounded-[4px] text-muted-foreground opacity-0 transition-opacity group-hover/cell:pointer-events-auto group-hover/cell:opacity-100 hover:bg-foreground/[0.08] hover:text-foreground focus-visible:pointer-events-auto focus-visible:opacity-100 @max-[40px]:hidden">
          <X className="size-3" strokeWidth={2.25} />
        </button>
      </span>
    )
  }
  const draw = (n: Part, size: number, room: number): React.ReactNode => {
    if (!isSplit(n)) return cell(n, size)
    const stacked = n.dir === "col" && linesOf(n) <= room
    return (
      <span key={n.id} style={{ flex: `${size} 1 0` }} className={cn("flex min-w-0", stacked ? "flex-col" : "items-stretch")}>
        {tiledKids(n).map(({ k, size: s }, j) => (
          <span key={k.id} style={stacked ? undefined : { flex: `${s} 1 0` }}
            className={cn("flex min-w-0 items-center", j && (stacked ? "border-t" : "border-l"), j && line)}>
            {draw(k, 1, stacked ? linesOf(k) : room)}
          </span>
        ))}
      </span>
    )
  }
  return (
    <span data-split-map className="-ml-1 flex w-full min-w-0 items-center gap-1">
      <span className={cn("flex min-w-0 flex-1 overflow-hidden rounded-[5px] ring-1 ring-inset", line)}>{draw(tab.root, 1, MAX_LINES)}</span>
      {floats.map((p) => cell(p, 0, true))}
    </span>
  )
}

function SplitMore({ label, held }: { label: string; held: boolean }) {
  const showing = useMenuShowing(), [menued, setMenued] = useState(false)
  useEffect(() => { if (!showing) setMenued(false) }, [showing])
  return (
    <HeadingButton icon={Ellipsis} label={t("More for {name}", { name: label })} tip={t("More")} data-split-more data-on={held || menued || undefined}
      onClick={(e) => { setMenued(true); rightClickBelow(e) }}
      className={cn("-ml-1 shrink-0 transition-opacity duration-(--motion-fast) focus-visible:opacity-100 data-on:opacity-100 data-on:text-foreground",
        !coarse && "opacity-0 group-hover/row:opacity-100")} />
  )
}

const MAP_LABEL = "[mask-image:none]"

const halfAt = (x: EventTarget | null) => (x instanceof Element ? x.closest<HTMLElement>("[data-pane-half]")?.dataset.paneHalf : undefined)

function Row({ tab, l, info, only, line, hit }: { tab: Tab; l: TabList; info: (x: Tab | Pane) => TabInfo; only: boolean
  line?: string
  hit: TabDrop | null }) {
  const item = useDrag((d) => d?.item)
  const picked = useSelected(TABS, tab.id)
  const lit = useDrag((d) => !!d && springing() === tab.id)
  const box = useRef<HTMLDivElement>(null)
  useGrowIn(box, tab)
  useShrinkOut(box, { tab: tab.id })
  const active = tab.id === l.active, ps = panesOf(tab), split = ps.length > 1, i = info(tab)
  const click = (e: React.MouseEvent) => {
    if (e.button === 1) { if (!tab.pinned && !only) closeTab(tab.id); return }
    const into: TabDrop = { kind: "pane", pane: activePane().id, zone: "center" }, it: DragItem = { from: "tab", tab: tab.id }
    if (e.altKey && !active && canDropTab(it, into)) return dropTab(it, into)
    if (selectClick(e, TABS, tab.id, l.active)) return
    const half = split ? halfAt(e.target) : undefined
    if (half) selectPane(half); else selectTab(tab.id)
  }
  const press = (e: React.PointerEvent<HTMLElement>) => {
    const half = split ? halfAt(e.target) : undefined, p = half ? paneById(half) : undefined
    if (p) startDrag(e, { from: "pane", pane: p.id, to: p.to, label: info(p).label }); else dragTab(e, tab)
  }
  const lists = split && !tab.folded && placesIn(tab).length > ps.length
  const map = split ? <SplitMap tab={tab} active={active} info={info} listed={lists} /> : null
  const buttons = split || item ? [] : tabButtons(ps[0].to)
  const dragging = item?.tab === tab.id || (picked && item?.tabs) || (!!tab.group && item?.group === tab.group)
  const head = useRef<HTMLDivElement>(null), hover = useHoverCard(head, { off: active || !!item, part: (x) => (split ? halfAt(x) ?? null : null) })
  return (
    <div ref={box} data-slide={tab.id} data-ui={`tab:${tab.id}`} data-spring-tab={tab.id} data-in-group={tab.group} data-line-of={line} onPointerDown={press}
      className={cn("relative", dragging && "opacity-50")}
      onContextMenu={menuFor(rowMenu(TABS, tab.id, () => tabMenuOf(tab.id)))}>
      <div ref={head} {...hover.props}>
        <SidebarRow data-open-tab={tab.id} data-select-key={tab.id} data-split={split ? "" : undefined} {...selectedAttr(picked)} icon={split ? undefined : i.icon} iconClassName={i.iconClassName} tint={i.tint}
          badge={split ? undefined : i.badge} mark={split ? undefined : i.mark} label={map ?? i.label} labelClassName={map ? MAP_LABEL : undefined} tip={split ? ps.map((p) => info(p).label).join(" | ") : undefined} open active={active} more={!split}
          className={cn(line && "ml-3.5", lit && !active && "bg-foreground/[0.08]", map && stacks(tab.root) > 1 && "h-auto min-h-7 py-[3px]")}
          swipe={() => (tab.pinned || only ? [] : [{ label: t("Close"), icon: X, danger: true, run: () => closeTab(tab.id), removes: true }])}
          actions={[...buttons.map((b) => <HeadingButton key={b.label} icon={b.icon} label={b.label} data-no-drag onClick={(e) => { e.preventDefault(); e.stopPropagation(); b.run(e) }} />),
            ...(!tab.pinned && !only && !split ? [<HeadingButton key="close" icon={X} label={t("Close {name}", { name: i.label })} tip={t("Close tab")} data-no-drag
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); closeTab(tab.id) }} />] : [])]}
          onClick={click}>
          <Marks id={`tab:${tab.id}`} />
          {tab.pinned && <span className="grid size-5 shrink-0 place-items-center text-muted-foreground" aria-label={tc("tab", "Pinned")}><Pin className="size-3.5" strokeWidth={2} /></span>}
          {split && <SplitMore label={ps.map((p) => info(p).label).join(" | ")} held={!!dragging} />}
        </SidebarRow>
      </div>
      {lists && <PaneLists tab={tab} active={active} line={!!line} info={info} hit={hit} />}
      {hover.shown && <TabCard shown={hover.shown} chip={head} tab={tab} info={info} inSidebar />}
    </div>
  )
}

type Rect = { x: number; y: number; w: number; h: number }
function whereIn(n: Part, id: string) {
  const walk = (x: Part, r: Rect): Rect | null => {
    if (!isSplit(x)) return x.id === id && !x.float ? r : null
    const kids = tiledKids(x), total = kids.reduce((a, k) => a + k.size, 0) || 1
    let off = 0
    for (const { k, size } of kids) {
      const s = size / total
      const hit = walk(k, x.dir === "row" ? { ...r, x: r.x + off * r.w, w: s * r.w } : { ...r, y: r.y + off * r.h, h: s * r.h })
      if (hit) return hit
      off += s
    }
    return null
  }
  const r = walk(n, { x: 0, y: 0, w: 1, h: 1 })
  if (!r) return t("Floating")
  const third = (c: number) => (c < 1 / 3 ? 1 : c > 2 / 3 ? 3 : 2)
  const across = r.w > 0.99 ? 0 : third(r.x + r.w / 2), down = r.h > 0.99 ? 0 : third(r.y + r.h / 2)
  return t(PLACE_BY_ROW_THEN_COLUMN[down][across])
}

const PLACE_BY_ROW_THEN_COLUMN = [[phrase("Middle"), phrase("Left"), phrase("Middle"), phrase("Right")], [phrase("Top"), phrase("Top left"), phrase("Top middle"), phrase("Top right")],
  [phrase("Middle"), phrase("Middle left"), phrase("Middle"), phrase("Middle right")], [phrase("Bottom"), phrase("Bottom left"), phrase("Bottom middle"), phrase("Bottom right")]]

function PaneGlyph({ n, id, on }: { n: Part; id: string; on: boolean }) {
  const draw = (x: Part, size: number): React.ReactNode => !isSplit(x)
    ? <span key={x.id} style={{ flex: `${size} 1 0` }} className={cn("min-h-0 min-w-0 rounded-[1px]", x.id === id ? (on ? "bg-primary" : "bg-muted-foreground") : "bg-foreground/15")} />
    : <span key={x.id} style={{ flex: `${size} 1 0` }} className={cn("flex min-h-0 min-w-0 gap-px", x.dir === "col" && "flex-col")}>{tiledKids(x).map(({ k, size: s }) => draw(k, s))}</span>
  return <span aria-hidden className="flex h-2.5 w-3.5 shrink-0">{draw(n, 1)}</span>
}

function PaneLists({ tab, active, line, info, hit }: { tab: Tab; active: boolean; line: boolean; info: (x: Tab | Pane) => TabInfo; hit: TabDrop | null }) {
  const box = useRef<HTMLDivElement>(null)
  useListsIn(box, tab.id)
  return <div ref={box} data-pane-lists={tab.id} className={cn("flex flex-col gap-1 pt-px pb-1", line && "ml-3.5")}>{panesOf(tab).map((p) => <PaneList key={p.id} tab={tab} p={p} active={active} info={info} hit={hit} />)}</div>
}

function PaneList({ tab, p, active, info, hit }: { tab: Tab; p: Pane; active: boolean; info: (x: Tab | Pane) => TabInfo; hit: TabDrop | null }) {
  const item = useDrag((d) => d?.item)
  const box = useRef<HTMLDivElement>(null)
  const places = placesOf(p), focused = active && tab.focus === p.id
  const moving = item?.pane ?? item?.tab ?? item?.to
  const order = moving && hit?.kind === "places" && hit.pane === p.id ? reorder(places.map((x) => x.id), [moving], hit.index).order : null
  useSlide(box, order, "y")
  return (
    <div ref={box} data-pane-places={p.id} className="relative flex flex-col gap-px pl-3.5">
      <div data-pane-heading={p.id} className={cn("flex h-5 items-center gap-1.5 px-1.5 text-[11px] font-medium", focused ? "text-muted-foreground" : "text-tertiary")}>
        <PaneGlyph n={tab.root} id={p.id} on={focused} />{whereIn(tab.root, p.id)}
      </div>
      {places.map((x) => <PlaceRow key={x.id} p={x} shown={x.id === p.id} focused={focused} info={info} />)}
      {order?.includes(INCOMING) && <div aria-hidden data-slide={INCOMING} className="pointer-events-none absolute right-0 top-0 left-3.5 h-7 rounded-[5px] bg-foreground/[0.06]" />}
    </div>
  )
}

function PlaceRow({ p, shown, focused, info }: { p: Pane; shown: boolean; focused: boolean; info: (x: Tab | Pane) => TabInfo }) {
  const item = useDrag((d) => d?.item)
  const i = info(p), on = shown && focused
  const box = useRef<HTMLDivElement>(null)
  const hover = useHoverCard(box, { off: on || !!item })
  return (
    <div ref={box} {...hover.props} data-slide={p.id} data-place={p.id} data-ui={`pane:${p.id}`} className={cn("relative", item?.pane === p.id && item.place && "opacity-50")}
      onPointerDown={(e) => { e.stopPropagation(); startDrag(e, { from: "pane", pane: p.id, to: p.to, label: i.label, place: true }) }}
      onContextMenu={menuFor(() => placeMenuOf(p.id))}>
      <SidebarRow data-place-row={p.id} data-shown={shown || undefined} icon={i.icon} iconClassName={i.iconClassName} tint={i.tint} badge={i.badge} mark={i.mark} label={i.label} open active={on}
        className={cn(shown && !on && "bg-foreground/[0.04]")}
        swipe={() => [{ label: t("Close"), icon: X, danger: true, run: () => closePane(p.id), removes: true }]}
        actions={[<HeadingButton key="close" icon={X} label={t("Close {name}", { name: i.label })} tip={t("Close tab")} data-no-drag
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); closePane(p.id) }} />]}
        onClick={(e) => { if (e.button === 1) closePane(p.id); else selectPane(p.id) }} />
      {hover.shown && <PaneCard shown={hover.shown} chip={box} pane={p} info={i} />}
    </div>
  )
}

function GroupRow({ g, n, target }: { g: TabGroup; n: number; target: boolean }) {
  const item = useDrag((d) => d?.item)
  const box = useRef<HTMLDivElement>(null)
  useGroupIn(box, g.id)
  useShrinkOut(box, { group: g.id })
  return (
    <div ref={box} data-slide={`group:${g.id}`} data-ui={`group:${g.id}`} data-line-head={g.id} style={{ ["--line" as string]: colorVar(g.color) }}
      onPointerDown={(e) => startDrag(e, { from: "group", group: g.id, label: groupName(g) })} className={cn("relative", item?.group === g.id && "opacity-50")}
      onContextMenu={menuFor(() => groupMenu(g.id, "panel"))}>
      <TabGroupRow g={g} n={n} target={target} more onFold={() => foldGroupMoving(g.id)} data-target={target || undefined}>
        <Marks id={`group:${g.id}`} />
      </TabGroupRow>
    </div>
  )
}

const LIST = "tabs:list"
function atEnds(root: HTMLElement, x: number, y: number, el: Element | null) {
  const rows = root.querySelectorAll("[data-open-tab], [data-group-row]"), last = rows[rows.length - 1]
  return !!last && (!!el?.closest("[data-new-tab-row]") || pastEnd(root, last, x, y, el) || beforeStart(root, rows[0], x, y, el))
}

function TabRows({ store }: { store: Store }) {
  const l = useTabList()
  const info = useTabLabels(store)
  useSelectable(TABS, { menu: (ids) => tabsMenu(ids), noun: ["tab", "tabs"] })
  const list = useRef<HTMLDivElement>(null)
  const target = `${LIST}:${useId()}`
  const [edge] = useState(() => edgeScroller())
  useDropTarget<TabDrop>(target, (item: DragItem, x, y, el) => {
    const root = list.current
    const takes = !!(item.tab || item.group || item.to || item.pane)
    if (!root || !takes) return null
    edge.over(root, x, y)
    if (!(el && root.contains(el)) && !atEnds(root, x, y, el)) return null
    const among = el?.closest<HTMLElement>("[data-pane-places]")
    if (among && root.contains(among)) {
      const index = [...among.querySelectorAll<HTMLElement>("[data-place]")].filter((r) => { const b = laidOut(r); return (b.top + b.bottom) / 2 < y }).length
      const d: TabDrop = { kind: "places", pane: among.dataset.panePlaces!, index }
      return canDropTab(item, d) ? d : null
    }
    const own = item.pane ? l.tabs.find((x) => panesOf(x).some((p) => p.id === item.pane)) : undefined
    const cells = own && panesOf(own).length > 1 ? [...root.querySelectorAll<HTMLElement>(`[data-open-tab="${CSS.escape(own.id)}"] [data-pane-half]`)] : []
    const cell = cells.find((c) => { const r = laidOut(c); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom })?.dataset.paneHalf
    if (cell) {
      const d: TabDrop = { kind: "pane", pane: cell, zone: "center" }
      return cell !== item.pane && canDropTab(item, d) ? d : null
    }
    const held = springTabAt(item, x, y)
    const slots = [...root.querySelectorAll<HTMLElement>("[data-open-tab], [data-group-row]")].map((e) => ({ el: e, tab: e.dataset.openTab, group: e.dataset.groupRow }))
    const at = held ? tabSlotBeside(l, item, held) : tabSlot(l, slots, y, "y")
    return tabListDrop(item, { kind: "list", index: at.index, group: item.group ? null : at.group })
  }, (item, d) => dropTab(item, d), { stay: (d) => d.kind === "list" && !!d.home, into: (d) => tabIntoFolded(l, d), end: edge.stop })
  const hit = useDropHit<TabDrop>(target)
  const item = useDrag((d) => d?.item)
  const preview = item ? tabPreview(l, item, hit) : null
  useSlide(list, preview && tabPreviewOrder(l, preview), "y")
  useReflow(list, l)
  useGroupLines(list, "y")
  const shown = preview?.tabs ?? l.tabs
  const drawn = groupsAsDrawn(shown)
  const lineOf = (id: string) => {
    const g = drawn.get(id)
    return g && !l.groups?.find((x) => x.id === g)?.collapsed ? g : undefined
  }
  const only = (t: Tab) => l.tabs.length === 1 && isBlankTab(t)
  const incoming = shown.some((t) => t.id === INCOMING)
  return (
    <div ref={list} className="relative flex flex-col gap-px" data-keylist data-open-tabs data-select-list={TABS}>
      {l.tabs.flatMap((t, i) => {
        const g = t.group ? l.groups?.find((x) => x.id === t.group) : undefined
        const head = g && l.tabs[i - 1]?.group !== g.id ? <GroupRow key={`group:${g.id}`} g={g} {...tabChipCount(l, item, preview, g.id)} /> : null
        const row = g?.collapsed ? null : <Row key={t.id} tab={t} l={l} info={info} only={only(t)} line={lineOf(t.id)} hit={hit} />
        return [head, row].filter(Boolean)
      })}
      {incoming && (
        <div aria-hidden data-slide={INCOMING} data-line-of={lineOf(INCOMING)} className={cn("pointer-events-none absolute right-0 top-0 h-7 rounded-[5px] bg-foreground/[0.06]", lineOf(INCOMING) ? "left-3.5" : "left-0")} />
      )}
    </div>
  )
}

function Report({ store }: { store: Store }) {
  const l = useTabList()
  const info = useTabLabels(store)
  const sent = useRef("")
  const infoRef = useRef(info)
  useEffect(() => { infoRef.current = info })
  useEffect(() => {
    if (!DEVICE) return
    const id = window.setTimeout(() => {
      const tabs: DeviceTab[] = l.tabs.flatMap((t) => placesIn(t).filter((p) => p.to !== "new")
        .map((p) => ({ to: p.to, ...(p.to.startsWith("view:") ? { label: infoRef.current(p).label } : {}), ...(t.pinned ? { pinned: true } : {}) })))
      const key = JSON.stringify(tabs.map((t) => [t.to, !!t.pinned]))
      if (key === sent.current) return
      sent.current = key
      put(`tabs/devices/${DEVICE}`, { tabs }).catch(() => { sent.current = "" })
    }, 500)
    return () => clearTimeout(id)
  }, [l])
  return null
}

function DeviceHeading({ d }: { d: Device }) {
  const [renaming, setRenaming] = useState(false)
  const Icon = KIND_ICON[d.kind]
  return (
    <div className="mt-1 flex h-6 items-end gap-1.5 px-1.5 pb-0.5 text-[11px] font-medium text-muted-foreground max-md:h-8 max-md:text-[13px]"
      onContextMenu={menuFor(() => [...deviceItems(d, () => setRenaming(true), { manage: true }), othersItem(true)])}>
      <Icon className="mb-px size-3 shrink-0" strokeWidth={2} />
      {renaming ? <DeviceNameField d={d} done={() => setRenaming(false)} className="min-w-0 flex-1 rounded-[4px] bg-card px-1 font-normal text-foreground outline-none" />
        : <span className="min-w-0 truncate">{deviceName(d)}</span>}
      {!renaming && (d.live ? <span className="mb-[5px] max-md:mb-[7px]"><LiveDot d={d} /></span> : <span className="shrink-0 font-normal text-tertiary">{fmtAgo(d.at)}</span>)}
    </div>
  )
}

function OtherDevices({ store }: { store: Store }) {
  const info = useTabLabels(store)
  const shown = settings.use().other_devices !== false
  const list = (useDevices() ?? []).filter(inPanel)
  const leaving = useLeaving()
  if (!shown || !list.length) return null
  return (
    <div className="mt-2 flex flex-col gap-px" data-keylist data-device-tabs>
      {list.map((d: Device) => (
        <div key={d.id} className="flex flex-col gap-px" data-device={d.id} data-live={d.live ? "" : undefined} data-leaving={leaving.device(d)}>
          <DeviceHeading d={d} />
          {d.tabs.map((dt) => {
            const i = info({ id: `${d.id}:${dt.to}`, to: dt.to })
            const label = dt.to.startsWith("file:") ? i.label : dt.label || i.label
            return (
              <div key={dt.to} onContextMenu={menuFor(() => tabItems(d, dt))} data-leaving={leaving.tab(d, dt)}>
                <SidebarRow icon={i.icon} iconClassName={i.iconClassName} tint={i.tint} label={label} open
                  swipe={d.live ? () => [{ label: t("Close there"), icon: X, danger: true, run: () => closeOn(d, [dt]), removes: true }] : undefined}
                  actions={d.live && <HeadingButton icon={X} label={t("Close on {device}", { device: deviceName(d) })} tip={t("Close on {device}", { device: deviceName(d) })} data-no-drag
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); void closeOn(d, [dt]) }} />}
                  onClick={(e) => { e.preventDefault(); openHere(dt) }} />
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

function NewTabRow() {
  return (
    <SidebarRow data-new-tab-row icon={Plus} label={t("New tab")} open className="mt-px text-muted-foreground" onClick={() => openNewTab({ at: "end" })}>
      <RowKeys id="tab:new" className="group-hover/row:opacity-100 group-focus-visible/row:opacity-100" />
    </SidebarRow>
  )
}

function ArchivedRow() {
  const n = useArchivedTabs().length
  if (!n) return null
  return (
    <SidebarRow data-archived-row icon={Archive} label={t("Archived tabs")} open className="mt-2 text-muted-foreground"
      onClick={() => openView("archived-tabs", { newTab: !isViewOpen("view:archived-tabs") })}>
      <span className="mr-1 shrink-0 text-[12px] text-tertiary tabular-nums">{n}</span>
    </SidebarRow>
  )
}

function TabsPanel({ store, open }: SidebarCtx) {
  if (!open) return null
  return (
    <div className="flex shrink-0 flex-col" data-tabs-panel>
      <SidebarHeading title={t("Tabs")} open={open} aside={<OrganizeButton shown="busy" />}><OrganizeButton shown="hover" /></SidebarHeading>
      <TabRows store={store} />
      <NewTabRow />
      <OtherDevices store={store} />
      <ArchivedRow />
    </div>
  )
}

export default definePlugin({
  background: ({ store }) => (isPopout() ? null : <><Report store={store} /><Archiver store={store} /></>),
  searchLive: archivedSearch,
  onMove: followMove,
  answers: { archived: archivedAnswer, organize: organizeAnswer },
  sidebar: {
    tabs: {
      title: "Tabs", names: ["tabs", "open tabs", "tab list", "vertical tabs"], heading: false, sort: 5, hidden: true, tabList: true,
      view: "tabs", flyout: { icon: Layers2 }, render: (ctx) => <TabsPanel {...ctx} />, emptyDoubleClick: () => openNewTab({ at: "end" }),
      menu: () => [...commandItems("tab:search", "tabs:organize", "tabs:organize-undo", "tabs:organize-prompt", "tabs:organize-prompt-reset"),
        { label: t("Show archived tabs"), icon: Archive, run: () => openView("archived-tabs", { newTab: true }) },
        { ...othersItem(settings.get().other_devices !== false), sep: true },
        { label: t("Show all devices"), icon: MonitorSmartphone, run: () => openView("devices", { newTab: true }) }],
    },
  },
  views: {
    tabs: {
      icon: Layers2, title: () => "Tabs",
      render: ({ store }) => (
        <div className="flex flex-col gap-4 pb-10" data-tabs-view>
          <h1 className="truncate text-[22px] leading-[28px] font-bold max-md:hidden">{t("Tabs")}</h1>
          <div className="size-up-bleed"><div data-size-up><TabRows store={store} /></div></div>
          <OtherDevices store={store} />
        </div>
      ),
    },
    "archived-tabs": { icon: Archive, title: () => "Archived tabs", render: ({ store }) => <ArchivedView store={store} /> },
    devices: {
      icon: MonitorSmartphone, title: () => "Devices",
      render: () => <div className="pt-2 pb-10" data-devices-view><DevicesPanel /></div>,
    },
  },
  commands: [
    { id: "tabs:devices", name: "Show all devices", run: () => openView("devices", { newTab: true }) },
    { id: "tabs:archived", name: "Show archived tabs", run: () => openView("archived-tabs", { newTab: true }) },
    { id: "tabs:organize", name: "Organize tabs", words: "group tidy sort clean up ai claude", icon: WandSparkles, when: canOrganize, run: () => organizeTabs() },
    { id: "tabs:organize-undo", name: "Undo organize tabs", icon: Undo2, when: canUndoOrganize, run: undoOrganize },
    { id: "tabs:organize-prompt", name: "Edit organize prompt", words: "ai claude instructions guidance group tabs customize", icon: PenLine, when: canOrganize, run: () => editPrompt("tabs.organize") },
    { id: "tabs:organize-prompt-reset", name: "Reset organize prompt to default", words: "ai claude instructions guidance", icon: RotateCcw, when: () => promptEdited("tabs.organize"), run: () => resetPrompt("tabs.organize") },
  ],
})
