import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from "react"
import { createPortal } from "react-dom"
import { Search } from "lucide-react"
import { AddressField } from "./AddressField"
import { RowKeys, closePane, getTabLayout, isMac, openMenu, allPanes, selectPane, usePane, useStore, webPages, type MenuItem, type WebPageInfo } from "@vaultite"
import { addressOf, guessedHttps, hostOf, searchUrl } from "./address"
import { matchBookmarks, type Bookmark } from "./bookmarks"
import { argOf, containerOfProfile, profileIn } from "./containers"
import type { Draft } from "./drafts"
import { removeVisits, searchHistory, useHistoryChanged, type Found } from "./history"
import { Suggestion, type Row } from "./Suggestion"
import { settings } from "./state"

export type Place = "here" | "front" | "back"
export type Go = (url: string, how: "typed" | "bookmark", place: Place, guessed?: boolean) => void

const MAX = 8
function locationLabel(url: string) {
  if (!/^https?:\/\//i.test(url)) return url
  try { return new URL(url).host } catch { return url }
}
const placeOf = (e: { altKey: boolean; metaKey: boolean; ctrlKey: boolean }): Place => (e.altKey ? "front" : (isMac ? e.metaKey : e.ctrlKey) ? "back" : "here")

type OpenTab = WebPageInfo & { arg: string; tab: string; container: string | null }
async function openTabs(): Promise<OpenTab[]> {
  const list = await webPages?.list?.().catch(() => []) ?? []
  const mine = profileIn(null), here = new Set(allPanes(getTabLayout()).map((p) => p.id))
  return list.flatMap((p) => {
    const c = containerOfProfile(p.profile)
    return /^https?:/i.test(p.url) && p.tab && here.has(p.tab) && (c || p.profile === mine) ? [{ ...p, arg: argOf(p.url, c), tab: p.tab, container: c }] : []
  })
}

function rowPreview(rows: Row[], at: number, moved: boolean) {
  const row = rows[at]
  const filled = moved && at > 0 ? (row.kind === "search" ? row.words : row.url) : null
  return { filled, target: row?.url ?? null }
}

export function AddressBar({ url, tab, blank, toolbar, draft, setDraft, lead, container, inputRef, onGo, onTurn, onTarget, onLeave, more }: {
  url: string
  more?: () => MenuItem[]
  tab: string
  blank: boolean
  toolbar: HTMLDivElement | null
  draft: Draft | null
  setDraft: (d: Draft | null) => void
  lead: ReactNode
  container: ReactNode
  inputRef: RefObject<HTMLInputElement | null>
  onGo: Go
  onTurn: (by: 1 | -1) => void
  onTarget: (url: string | null) => void
  onLeave: () => void
}) {
  const listId = useId()
  const top = useRef<HTMLInputElement>(null)
  const [focus, setFocus] = useState<"main" | "toolbar" | null>(null)
  const focused = focus !== null
  const activeInput = focus === "toolbar" ? top : inputRef
  const { hidden } = usePane()
  useLayoutEffect(() => { if (hidden) top.current?.blur() }, [hidden])
  const [auto, setAuto] = useState(true)
  const [composing, setComposing] = useState(false)
  const [open, setOpen] = useState(false)
  const [sel, setSel] = useState(0)
  const [moved, setMoved] = useState(false)
  const [answer, setFound] = useState<{ for: string; data: Found } | null>(null)
  const [tabs, setTabs] = useState<OpenTab[]>([])
  const [version, setVersion] = useState(0)
  const back = useRef<[number, number] | null>(null)
  const reselect = useRef(false)
  useLayoutEffect(() => { if (reselect.current) { reselect.current = false; activeInput.current?.select() } })
  const bookmarks = useStore().store?.bookmarks ?? NONE
  const { search } = settings.use()
  useHistoryChanged(useMemo(() => () => setVersion((v) => v + 1), []))

  const typed = draft?.text ?? null
  const text = typed ?? ""
  const edit = (t: string | null) => setDraft(t === null && draft?.chosen === undefined ? null : { text: t, chosen: draft?.chosen, on: url })
  useEffect(() => {
    const t = text.trim()
    if (!focused || composing || typed === null || !t) return
    let gone = false
    searchHistory(t, MAX).then((data) => { if (!gone) setFound({ for: text, data }) }, () => {})
    return () => { gone = true }
  }, [focused, composing, typed, text, version])

  const found = typed !== null && text.trim() ? answer : null
  const c = found?.data.complete ?? null
  const suffix = focused && auto && !composing && typed && c && !/\s/.test(typed) && c.text.length > typed.length && c.text.toLowerCase().startsWith(typed.toLowerCase())
    && typed.toLowerCase().startsWith(found!.for.trim().toLowerCase().slice(0, typed.length)) ? c.text.slice(typed.length) : ""

  const rows = useMemo((): Row[] => {
    const t = text.trim()
    if (typed === null || !t) return []
    const titled = (u: string) => found?.data.rows.find((r) => r.url === u)?.title ?? ""
    const all = typed + suffix
    const done = c && (suffix || c.text.toLowerCase() === all.toLowerCase()) ? c : null
    const to = addressOf(t, search)
    const words = !!to && to === searchUrl(t, search)
    const head: Row[] = []
    if (done) head.push({ kind: "url", url: done.url, title: titled(done.url) })
    else if (to && !words) head.push({ kind: "url", url: to, title: titled(to), guessed: guessedHttps(t) })
    if (!/^https?:\/\//i.test(t)) head.push({ kind: "search", url: searchUrl(t, search), words: t, engine: hostOf(searchUrl("", search)) })
    const scores = new Map(found?.data.rows.map((r) => [r.url, r.score]) ?? [])
    const least = Math.min(1, ...scores.values())
    const ws = t.toLowerCase().split(/\s+/)
    const rest: [Row, number][] = [
      ...tabs.filter((p) => p.tab !== tab && ws.every((w) => `${p.title} ${p.url}`.toLowerCase().includes(w))).slice(0, 3)
        .map((p): [Row, number] => [{ kind: "tab", url: p.url, title: p.title, arg: p.arg, tab: p.tab, container: p.container }, (scores.get(p.url) ?? least) * 1.5]),
      ...matchBookmarks(bookmarks, t, 3).map((b): [Row, number] => [{ kind: "bookmark", url: b.url, title: b.title }, (scores.get(b.url) ?? least) * 1.2]),
      ...(found?.data.rows ?? []).map((r): [Row, number] => [{ kind: "history", url: r.url, title: r.title }, r.score]),
    ]
    const out: Row[] = [], seen = new Set<string>()
    for (const r of [...head, ...rest.sort((a, b) => b[1] - a[1]).map(([r]) => r)]) {
      const k = r.kind === "tab" ? `tab ${r.arg}` : r.url
      if (out.length < MAX && !seen.has(k)) { seen.add(k); out.push(r) }
    }
    return out
  }, [typed, text, suffix, c, found, search, tabs, bookmarks, tab])
  const list = focused && open && rows.length > 0
  const at = Math.min(sel, Math.max(0, rows.length - 1))
  useLayoutEffect(() => {
    if (list) document.getElementById(`${listId}-${at}`)?.scrollIntoView({ block: "nearest" })
  }, [at, list, listId])
  const { filled, target } = rowPreview(rows, list ? at : 0, moved)
  const shown = filled ?? (typed !== null ? typed + suffix : focused ? url : locationLabel(url))
  useEffect(() => onTarget(target), [target, onTarget])
  useLayoutEffect(() => {
    const el = activeInput.current
    if (suffix && !filled && el && document.activeElement === el) el.setSelectionRange(typed!.length, typed!.length + suffix.length, "forward")
  }, [typed, suffix, filled, activeInput])

  const closeList = () => { setOpen(false); setSel(0); setMoved(false) }
  const go = (to: string, how: "typed" | "bookmark", place: Place, guessed?: boolean) => {
    setDraft(null)
    closeList()
    setAuto(true)
    activeInput.current?.blur()
    onGo(to, how, place, guessed)
  }
  const pick = (r: Row | undefined, place: Place) => {
    if (!r) return
    if (r.kind !== "tab") return go(r.url, r.kind === "bookmark" ? "bookmark" : "typed", place, r.kind === "url" && r.guessed)
    setDraft(null)
    closeList()
    activeInput.current?.blur()
    selectPane(r.tab)
    if (blank) closePane(tab)
  }
  const forget = async (r: Row) => {
    if (r.kind !== "history") return
    await removeVisits({ urls: [r.url] }).catch(() => {})
    setVersion((v) => v + 1)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (composing || e.nativeEvent.isComposing) return
    if (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault()
      onTurn(e.key === "ArrowDown" ? 1 : -1)
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp" || (e.key === "Tab" && list)) {
      if (!rows.length) return
      e.preventDefault()
      const by = e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey) ? 1 : -1
      if (!list) { setOpen(true); return }
      setMoved(true)
      setSel(Math.max(0, Math.min(rows.length - 1, at + by)))
    } else if (e.key === "Enter") {
      e.preventDefault()
      if (typed === null) { if (url) go(url, "typed", placeOf(e)) }
      else if (rows.length) pick(list ? rows[at] : rows[0], placeOf(e))
    } else if (e.key === "Escape") {
      e.stopPropagation()
      e.preventDefault()
      if (list || suffix) { closeList(); setAuto(false); return }
      if (draft) { setDraft(null); setAuto(true); reselect.current = true; return }
      e.currentTarget.blur()
      onLeave()
    } else if ((e.key === "Delete" || e.key === "Backspace") && list && rows[at]?.kind === "history" && (e.shiftKey || (e.key === "Delete" && moved))) {
      e.preventDefault()
      void forget(rows[at])
    } else if ((e.key === "ArrowRight" || e.key === "End") && suffix) {
      edit(typed + suffix)
    }
  }

  const menu = (e: MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    const el = toolbar?.contains(e.currentTarget) ? top.current : inputRef.current, at = { x: e.clientX, y: e.clientY }
    if (!el) return
    const a = el.selectionStart ?? 0, b = el.selectionEnd ?? 0, chosen = el.value.slice(a, b)
    const put = (s: string) => { el.focus(); edit(el.value.slice(0, a) + s + el.value.slice(b)); setOpen(true) }
    void navigator.clipboard.readText().catch(() => "").then((clip) => {
      const t = clip.trim().replace(/\s+/g, " "), to = t ? addressOf(t, search) : null, words = !!to && to === searchUrl(t, search)
      openMenu(at, [
        { label: "Cut", disabled: !chosen, run: () => { void navigator.clipboard.writeText(chosen); put("") } },
        { label: "Copy", disabled: !chosen, run: () => navigator.clipboard.writeText(chosen) },
        { label: "Paste", disabled: !clip, run: () => put(clip) },
        { label: words ? "Paste and search" : "Paste and go", disabled: !to, run: () => { if (to) go(to, "typed", "here", guessedHttps(t)) } },
        { label: "Select all", sep: true, run: () => { el.focus(); el.select() } },
        ...(more?.() ?? []).map((it, i) => (i ? it : { ...it, sep: true })),
      ])
    })
  }

  const dismiss = () => {
    setFocus(null)
    setComposing(false)
    closeList()
    if (draft && typed === null && url && !back.current) setDraft(null)
  }

  const insecure = typed === null && /^http:\/\//i.test(url)
  const chip = (
    <div className="shrink-0" onMouseDown={(e) => {
      const el = activeInput.current
      if (el && document.activeElement === el) {
        e.preventDefault()
        back.current = [el.selectionStart ?? 0, el.selectionEnd ?? 0]
      }
    }}>{container}</div>
  )
  const suggestions = list && (
    <div id={listId} role="listbox" aria-label="Suggestions" data-web-suggestions onMouseDown={(e) => e.preventDefault()}
      className="min-h-0 overflow-y-auto overscroll-contain border-t-[0.5px] border-border p-1.5">
      {rows.map((r, i) => (
        <Suggestion id={`${listId}-${i}`} key={r.kind === "tab" ? `tab ${r.arg}` : `${r.kind} ${r.url}`} row={r} selected={i === at} words={text} onHover={() => setSel(i)}
          onPick={(e) => pick(r, placeOf(e))} onForget={() => void forget(r)} />
      ))}
    </div>
  )
  const entry = (place: "main" | "toolbar") => {
    const main = place === "main"
    const expanded = list && focus === place
    return (
      <input ref={main ? inputRef : top} aria-label={main ? "Address" : "Address in toolbar"} spellCheck={false} autoComplete="off"
        data-web-address={main ? "" : undefined} placeholder={main ? "Search or type an address" : "Search or enter URL"}
        role="combobox" aria-expanded={expanded} aria-controls={expanded ? listId : undefined} aria-activedescendant={expanded ? `${listId}-${at}` : undefined} aria-autocomplete="both"
        value={shown}
        onChange={(e) => {
          const deleting = e.nativeEvent instanceof InputEvent && e.nativeEvent.inputType.startsWith("delete")
          edit(e.target.value)
          setAuto(!deleting)
          setOpen(true)
          setSel(0)
          setMoved(false)
        }}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={() => setComposing(false)}
        onFocus={(e) => {
          if (focus === place && !back.current) return
          setFocus(place)
          setAuto(true)
          void openTabs().then(setTabs)
          const was = back.current
          back.current = null
          if (was) { const el = e.currentTarget; requestAnimationFrame(() => el.setSelectionRange(was[0], was[1])); return }
          if (typed !== null) setOpen(true)
          reselect.current = true
        }}
        onBlur={(e) => {
          if (e.relatedTarget instanceof Element && e.relatedTarget.closest("[role=menu]")) return
          if (e.relatedTarget && (e.relatedTarget === top.current || e.relatedTarget === inputRef.current)) return
          dismiss()
        }}
        onKeyDown={onKeyDown}
        aria-description={insecure ? "Not secure" : undefined}
        className="min-w-0 max-w-full bg-transparent text-[13px] text-foreground caret-primary outline-none placeholder:text-muted-foreground" />
    )
  }
  return (
    <>
      {!blank && <div className="flex min-w-max flex-1 items-center gap-0.5">{lead}{!focused && chip}</div>}
      {blank && toolbar && createPortal(<>
        <div data-web-entry onContextMenu={menu} onMouseDown={(e) => {
          if (e.target === e.currentTarget) { e.preventDefault(); top.current?.focus() }
        }} className="flex h-full items-center gap-2 rounded-control border-[0.5px] border-border bg-foreground/[0.04] px-2.5 text-muted-foreground focus-within:border-primary/60">
          <Search aria-hidden className="pointer-events-none size-3.5 shrink-0" />
          {entry("toolbar")}
          <RowKeys id="web:address" className="cursor-pointer opacity-100 @max-xl/bar:hidden" />
        </div>
        {focus === "toolbar" && suggestions}
      </>, toolbar)}
      <AddressField active={focus === "main"} inline={blank} label={locationLabel(url)} input={inputRef} insecure={insecure} onMenu={menu} onClose={() => { inputRef.current?.blur(); dismiss() }} container={chip}
        suggestions={focus === "main" && suggestions}>
        {entry("main")}
      </AddressField>
    </>
  )
}
const NONE: Bookmark[] = []
