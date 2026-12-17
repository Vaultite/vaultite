import { useRef, useState, type KeyboardEvent } from "react"
import { fmtAgo, type Store } from "@/core/data"
import { inVault } from "@/core/files"
import { fuzzy, hasWords } from "@/core/fuzzy"
import { notify } from "@/core/notify"
import { shortcutOf, sameKeys } from "@/core/commands"
import { closedTabs, findOpen, reopenClosed, selectTab, tabsByRecent, useTabList, type ClosedEntry } from "@/core/workspace"
import { reopenArchived, useArchivedTabs } from "@/core/tabarchive"
import { closeTabMoving } from "@/core/tabfold"
import { focusedPane, placesIn, tabOf, type Group, type Tab } from "../../../core/layout.ts"
import { vaultPath } from "../../../core/target.ts"
import { marked, NoMatches, Palette } from "@/components/Palette"
import { useTabLabels, type TabInfo } from "@/components/Tabs"
import { GroupLabel, groupName } from "@/components/GroupLabel"
import { Badged } from "@/components/kit"
import { cn } from "@/lib/utils"
import { otherWorkspacesTabs, showWorkspaceTab } from "@/core/scope"
import { t, tc } from "@/core/i18n"

type Section = "open" | "elsewhere" | "closed" | "archived"
const sectionName = (s: Section) => ({ open: t("Open tabs"), elsewhere: t("In other workspaces"), closed: t("Recently closed"), archived: t("Archived tabs") })[s]
const FEW = 5
const CLOSE = "Mod+Backspace"

type Row = {
  id: string; section: Section; tab: Tab; info: TabInfo; label: string
  text: string
  host?: string
  meta?: string
  group?: Group
  current?: boolean
  marks: number[]
  pick: () => void
}

const hostOf = (to: string) => {
  const url = /https?:\/\/[^\s/?#]+/i.exec(to)?.[0]
  try { return url ? new URL(url).host.replace(/^www\./, "") : undefined } catch { return undefined }
}

function matching(rows: Row[], q: string): Row[] {
  if (!q) return rows
  const hits = rows.flatMap((r, i) => {
    const m = fuzzy(q, r.label)
    if (m) return [{ r: { ...r, marks: m.marks }, by: 0, score: m.score, i }]
    return hasWords(q, r.text) ? [{ r, by: 1, score: 0, i }] : []
  })
  return hits.sort((a, b) => a.by - b.by || b.score - a.score || a.i - b.i).map((h) => h.r)
}

export function TabSearch({ store, onClose }: { store: Store; onClose: () => void }) {
  const [q, setQ] = useState("")
  const l = useTabList()
  const archived = useArchivedTabs()
  const info = useTabLabels(store)
  const cur = l.active
  const places = (t: Tab) => placesIn(t).map((p) => p.to)
  const there = (to: string) => { const p = vaultPath(to); return p === null || inVault(store, p) }
  const away = (to: string) => there(to) && !findOpen(to)

  const open = tabsByRecent().map((tab): Row => {
    const i = info(tab), group = tab.group ? l.groups?.find((g) => g.id === tab.group) : undefined
    const meta = [tab.id === cur && t("Current tab"), tab.pinned && tc("tab", "Pinned")].filter(Boolean).join(" · ")
    return { id: `open:${tab.id}`, section: "open", tab, info: i, label: i.label, text: [...places(tab), group && groupName(group)].filter(Boolean).join("\n"),
      host: hostOf(focusedPane(tab).to), meta, group, current: tab.id === cur, marks: [], pick: () => selectTab(tab.id) }
  })
  const elsewhere = otherWorkspacesTabs().flatMap(({ w, tabs }) => tabs.filter((t) => focusedPane(t).to !== "new").map((t): Row => {
    const i = info(t)
    return { id: `ws${w.n}:${t.id}`, section: "elsewhere", tab: t, info: i, label: i.label, text: [...places(t), w.label].join("\n"),
      host: hostOf(focusedPane(t).to), meta: w.label, marks: [], pick: () => showWorkspaceTab(w.n, t.id) }
  }))
  const seen = new Set<string>()
  const once = (to: string) => !seen.has(to) && !!seen.add(to)
  const closed = closedTabs().flatMap((c): Row[] => {
    const tabs = c.tabs.filter((t) => places(t).every(away))
    if (!tabs.length || !once(tabs.flatMap(places).join("\n"))) return []
    const e = { ...c, tabs }, i = info(tabs[0]), group = closedGroup(e)
    return [{ id: `closed:${c.id}`, section: "closed", tab: tabs[0], info: i, label: closedName(e, (t) => info(t).label),
      text: [...tabs.flatMap(places), group && groupName(group)].filter(Boolean).join("\n"), host: tabs.length > 1 ? undefined : hostOf(focusedPane(tabs[0]).to), group,
      meta: closedMeta(e), marks: [], pick: () => reopenClosed(c.id, (to) => !there(to)) }]
  })
  const kept = archived.filter((e) => away(e.to) && once(e.to)).map((e): Row => {
    const tab = tabOf(e.to, { id: e.id, pane: e.id }), i = info(tab)
    return { id: `archived:${e.id}`, section: "archived", tab, info: i, label: e.title || i.label, text: e.to, host: hostOf(e.to),
      meta: fmtAgo(e.archived), marks: [], pick: () => reopenArchived(e.id) }
  })
  const query = q.trim()
  const rows = [...matching(open, query), ...matching(query ? elsewhere : elsewhere.filter((r) => r.info.mark), query), ...matching(query ? closed : closed.slice(0, FEW), query), ...matching(query ? kept : kept.slice(0, FEW), query)]

  const selected = useRef<string | null>(null)
  const pick = (r: Row | null) => {
    if (!r) return
    onClose()
    setTimeout(r.pick, 0)
  }
  const close = (r: Row | undefined) => {
    if (r?.section !== "open") return false
    if (r.tab.pinned) notify(t("Pinned tabs stay open: unpin it to close it"), { id: "pinned-stays" })
    else if (open.length > 1 || focusedPane(r.tab).to !== "new") closeTabMoving(r.tab.id, document.getElementById(`palette-${r.id}`))
    return true
  }
  const onKey = (e: KeyboardEvent) => {
    if (!sameKeys(shortcutOf(e.nativeEvent), CLOSE) || !close(rows.find((x) => x.id === selected.current))) return false
    e.preventDefault()
    return true
  }

  return (
    <Palette label={t("Search tabs")} placeholder={t("Search tabs…")} query={q} setQuery={setQ} items={rows} onClose={onClose} onPick={pick} onKey={onKey} onMiddle={close}
      onSelect={(r) => { selected.current = r?.id ?? null }}
      start={open.length > 1 ? 1 : 0} section={(r) => sectionName(r.section)}
      empty={<NoMatches text={t("No tabs match “{query}”", { query: query.trim() })} />}
      hints={[["ArrowUp ArrowDown", t("to navigate")], ["Enter", t("to open")], [CLOSE, t("to close tab")], ["Escape", t("to dismiss")]]}
      row={(r) => <TabRow r={r} />} />
  )
}

const closedGroup = (e: ClosedEntry): Group | undefined =>
  e.groups.length === 1 && e.tabs.every((t) => t.group === e.groups[0].id) ? e.groups[0] : undefined
export function closedName(e: ClosedEntry, label: (t: Tab) => string) {
  const g = closedGroup(e)
  if (e.tabs.length === 1) return label(e.tabs[0])
  return g ? groupName(g) : t({ one: "{name} and {count} more", other: "{name} and {count} more" }, { name: label(e.tabs[0]), count: e.tabs.length - 1 })
}
export const closedMeta = (e: ClosedEntry) =>
  [e.window && t("Window"), e.tabs.length > 1 && t({ one: "{count} tab", other: "{count} tabs" }, { count: e.tabs.length }), e.closed && fmtAgo(e.closed)].filter(Boolean).join(" · ") || undefined

function TabRow({ r }: { r: Row }) {
  const { info: i } = r
  const Icon = i.icon
  return (
    <>
      <span className="flex size-5 shrink-0 items-center justify-center">
        <Badged on={i.badge}>
          <Icon className={cn("size-4 shrink-0", i.tint ? undefined : r.current ? "text-primary" : "text-muted-foreground", i.iconClassName)} strokeWidth={2}
            style={i.tint ? { color: i.tint } : undefined} />
        </Badged>
      </span>
      <span className="flex min-w-0 flex-1 items-baseline gap-2.5">
        <span className="min-w-0 shrink truncate text-[15px] leading-[21px] text-foreground/90">{marked(r.label, r.marks)}</span>
        {r.host && r.host !== r.label && <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{r.host}</span>}
      </span>
      {i.mark && <i.mark.icon aria-label={i.mark.label} className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={2} style={i.mark.tint ? { color: i.mark.tint } : undefined} />}
      {r.group && <GroupLabel g={{ ...r.group, collapsed: false }} className="max-w-[40%]" />}
      {r.meta && <span className="shrink-0 text-[13px] text-muted-foreground">{r.meta}</span>}
    </>
  )
}
