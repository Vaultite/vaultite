import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from "react"
import { LockKeyholeOpen, Search } from "lucide-react"
import { closePane, cn, getTabLayout, isMac, openMenu, allPanes, selectPane, useStore, webPages, type MenuItem, type WebPageInfo } from "@vaultite"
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

export function AddressBar({ url, tab, blank, draft, setDraft, lead, inputRef, onGo, onTurn, onTarget, onLeave, more }: {
  url: string
  more?: () => MenuItem[]
  tab: string
  blank: boolean
  draft: Draft | null
  setDraft: (d: Draft | null) => void
  lead?: ReactNode
  inputRef: RefObject<HTMLInputElement | null>
  onGo: Go
  onTurn: (by: 1 | -1) => void
  onTarget: (url: string | null) => void
  onLeave: () => void
}) {
  const listId = useId()
  const [focused, setFocused] = useState(false)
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
  useLayoutEffect(() => { if (reselect.current) { reselect.current = false; inputRef.current?.select() } })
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
  const row = rows[at]
  const filled = list && moved && at > 0 ? (row.kind === "search" ? row.words : row.url) : null
  const shown = filled ?? (typed !== null ? typed + suffix : focused ? url : locationLabel(url))
  const target = typed === null ? null : (list ? rows[at] : rows[0])?.url ?? null
  useEffect(() => onTarget(target), [target, onTarget])
  useLayoutEffect(() => {
    const el = inputRef.current
    if (suffix && !filled && el && document.activeElement === el) el.setSelectionRange(typed!.length, typed!.length + suffix.length, "forward")
  }, [typed, suffix, filled, inputRef])

  const closeList = () => { setOpen(false); setSel(0); setMoved(false) }
  const go = (to: string, how: "typed" | "bookmark", place: Place, guessed?: boolean) => {
    setDraft(null)
    closeList()
    setAuto(true)
    inputRef.current?.blur()
    onGo(to, how, place, guessed)
  }
  const pick = (r: Row | undefined, place: Place) => {
    if (!r) return
    if (r.kind !== "tab") return go(r.url, r.kind === "bookmark" ? "bookmark" : "typed", place, r.kind === "url" && r.guessed)
    setDraft(null)
    closeList()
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
    const el = inputRef.current, at = { x: e.clientX, y: e.clientY }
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

  const insecure = !focused && typed === null && /^http:\/\//i.test(url)
  return (
    <>
      <div className="flex min-w-max flex-1 items-center gap-0.5" onMouseDown={(e) => {
        const el = inputRef.current
        if (el && document.activeElement === el && e.target instanceof Element && e.target.closest("[data-web-container]")) {
          e.preventDefault()
          back.current = [el.selectionStart ?? 0, el.selectionEnd ?? 0]
        }
      }}>
        {lead}
      </div>
      <div data-web-address-bar className="mx-1 min-w-0 basis-[46%]">
        <div className="flex h-7 min-w-0 cursor-text items-center justify-center" onContextMenu={menu}
          onMouseDown={(e) => {
            if (e.target !== inputRef.current && e.button === 0) { e.preventDefault(); inputRef.current?.focus() }
          }}>
          {insecure && <LockKeyholeOpen aria-label="Not secure" data-tip="Not secure · HTTP" className="size-3.5 shrink-0 text-muted-foreground" />}
          {!shown && <Search aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
          <input ref={inputRef} aria-label="Address" spellCheck={false} autoComplete="off" data-web-address placeholder="Search or type an address"
            role="combobox" aria-expanded={list} aria-controls={list ? listId : undefined} aria-activedescendant={list ? `${listId}-${at}` : undefined} aria-autocomplete="both"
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
              setFocused(true)
              setAuto(true)
              void openTabs().then(setTabs)
              const was = back.current
              back.current = null
              if (was) { const el = e.currentTarget; requestAnimationFrame(() => el.setSelectionRange(was[0], was[1])); return }
              if (typed !== null) setOpen(true)
              reselect.current = true
            }}
            onBlur={() => {
              setFocused(false)
              setComposing(false)
              closeList()
              if (draft && typed === null && url && !back.current) setDraft(null)
            }}
            onKeyDown={onKeyDown}
            aria-description={insecure ? "Not secure" : undefined}
            className={cn("h-full min-w-0 max-w-full bg-transparent px-1.5 text-center text-[13px] text-foreground caret-primary outline-none placeholder:text-muted-foreground",
              !shown || (!focused && typed === null) ? "[field-sizing:content] truncate font-medium" : "w-full")} />
          {(insecure || !shown) && <span aria-hidden className="size-3.5 shrink-0" />}
        </div>
        {list && (
          <div id={listId} role="listbox" aria-label="Suggestions" data-web-suggestions onMouseDown={(e) => e.preventDefault()}
            className="glass-strong absolute top-full left-1/2 z-50 max-h-[min(24rem,55vh)] w-[min(80cqw,34rem)] -translate-x-1/2 overflow-y-auto overscroll-contain rounded-xl p-1.5 shadow-xl">
            {rows.map((r, i) => (
              <Suggestion id={`${listId}-${i}`} key={r.kind === "tab" ? `tab ${r.arg}` : `${r.kind} ${r.url}`} row={r} selected={i === at} words={text} onHover={() => setSel(i)}
                onPick={(e) => pick(r, placeOf(e))} onForget={() => void forget(r)} />
            ))}
          </div>
        )}
      </div>
    </>
  )
}
const NONE: Bookmark[] = []
