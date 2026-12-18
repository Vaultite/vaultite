import { useEffect, useState } from "react"
import { BookOpen, Ellipsis, History } from "lucide-react"
import { choose, openView, Palette, useStore, type MenuItem } from "@vaultite"
import type { Go } from "./AddressBar"
import { hostOf } from "./address"
import { matchBookmarks } from "./bookmarks"
import { downloadRows } from "./downloadlist"
import { list } from "./downloads"
import { listHistory, type Visit } from "./history"
import { siteIcon } from "./icons"
import { openBookmarksNote } from "./Star"

export type Collection = "Bookmarks" | "History" | "Downloads"
type Row = { id: string; label: string; detail?: string; icon?: MenuItem["icon"]; url?: string; run?: () => void; more?: MenuItem[] }

function useVisits(text: string | null) {
  const [result, setResult] = useState<{ text: string; visits: Visit[] }>()
  useEffect(() => {
    if (text === null) return
    let gone = false
    void listHistory({ text, limit: 100 }).then(({ visits }) => {
      if (!gone) setResult({ text, visits })
    }, () => { if (!gone) setResult({ text, visits: [] }) })
    return () => { gone = true }
  }, [text])
  return result?.text === text ? result.visits : undefined
}

const siteRow = (url: string, title: string, id: number): Row => ({
  id: String(id), label: title || url, detail: title ? hostOf(url) : undefined, icon: siteIcon(url), url,
})

function actions(row: Row) {
  choose({ title: row.label, heading: row.label, placeholder: "Download actions…",
    items: (row.more ?? []).map((m, i) => ({ id: String(i), label: m.label, icon: m.icon, run: m.run })),
    onPick: (m) => m.run() })
}

function useRows(which: Collection, text: string): Row[] | undefined {
  const store = useStore().store
  const downloads = list.use()
  const visits = useVisits(which === "History" ? text : null)
  if (which === "History") {
    if (!visits) return
    const seen = new Set<string>()
    const rows = visits.flatMap((v) => {
      if (seen.has(v.url)) return []
      seen.add(v.url)
      return [siteRow(v.url, v.title, v.id)]
    })
    if (!text) rows.push({ id: "history", label: "Show full history", icon: History, run: () => openView("web-history", { newTab: true }) })
    return rows
  }
  if (which === "Bookmarks") {
    const all = store?.bookmarks ?? []
    const rows = (text ? matchBookmarks(all, text, all.length) : all).map((b, i) => siteRow(b.url, b.title, i))
    if (!text && store?.bookmarksNote) rows.push({ id: "note", label: "Open bookmarks note", icon: BookOpen, run: openBookmarksNote })
    return rows
  }
  const matches = text ? downloads.filter((d) => d.name.toLowerCase().includes(text.toLowerCase())) : downloads
  return downloadRows(matches).filter((m) => !m.caption && (!text || m.rowId)).map((m, i) => ({
    id: m.rowId ?? String(i), label: m.label, detail: m.detail, icon: m.icon, more: m.items,
    run: m.items && !m.split ? undefined : m.run,
  }))
}

export function QuickList({ which, close, open }: { which: Collection; close: () => void; open?: Go }) {
  const [query, setQuery] = useState("")
  const text = query.trim()
  const rows = useRows(which, text)
  const name = which.toLowerCase()
  const message = !rows ? "Loading…" : text ? `No matching ${name}` : `No ${name} yet`
  const pick = (row: Row, mod: boolean) => {
    close()
    if (row.url) open?.(row.url, which === "Bookmarks" ? "bookmark" : "typed", mod ? "back" : "here")
    else if (row.run) row.run()
    else actions(row)
  }
  return (
    <Palette label={which} placeholder={`Search ${name}…`} query={query} setQuery={setQuery} items={rows ?? []} onClose={close}
      onPick={(row, how) => { if (row) pick(row, how.mod) }}
      onMiddle={(row) => { if (!row.url) return false; pick(row, true); return true }}
      action={(row) => row.more ? { label: "Download actions", icon: Ellipsis, on: false, run: () => actions(row) } : null}
      heading={rows?.length && !rows[0].url && !rows[0].more ? message : undefined}
      empty={<p className="px-3 py-6 text-center text-[15px] text-muted-foreground">{message}</p>}
      hints={[["ArrowUp ArrowDown", "to navigate"], ["Enter", "to select"], ["Escape", "to dismiss"]]}
      row={({ icon: Icon, label, detail }) => <>
        {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" />}
        <span className="min-w-0 flex-1 truncate text-[15px]">{label}</span>
        {detail && <span className="max-w-1/2 truncate text-[13px] text-muted-foreground">{detail}</span>}
      </>} />
  )
}
