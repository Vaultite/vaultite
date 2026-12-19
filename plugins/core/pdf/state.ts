import { useEffect, useRef, useState } from "react"
import { devicePref, useEditAt, useZoomTarget, useCommands, usePane, openWebLink, notify } from "@vaultite"
import { mount, type Book, type Place } from "./viewer"
import type { Look } from "./Paper"
import { pageSpec } from "./pages"

type Saved = Place & Look
const prefs = () => devicePref<Record<string, Saved>>("pdfPlaces", {})
export const placeOf = (path: string) => prefs().get()[path] ?? {}
function store(path: string, pos: Saved) {
  const entries = Object.entries(prefs().get()).filter(([p]) => p !== path)
  prefs().set(Object.fromEntries([...entries.slice(-149), [path, pos]]))
}

function useBook(path: string, url: string) {
  const container = useRef<HTMLDivElement>(null)
  const pos = useRef<Saved>({})
  const [look, set] = useState(() => placeOf(path))
  const [book, ready] = useState<Book>()
  const [error, fail] = useState(false)
  const [unlock, password] = useState<(s: string) => void>()
  const [page, number] = useState(1), [scale, zoom] = useState(1), [count, match] = useState("")
  const [back, remember] = useState<number>()
  const [paint, drawn] = useState(0)
  useEffect(() => {
    pos.current = placeOf(path)
    const box = container.current!
    let dirty = false, timer = 0
    const save = () => { if (dirty) store(path, pos.current); dirty = false }
    const moved = (next: Place) => {
      Object.assign(pos.current, next)
      dirty = true
      clearTimeout(timer)
      timer = window.setTimeout(save, 600)
    }
    const close = mount(box, url, { ...pos.current }, {
      ready, failed: () => fail(true), password: (fn) => password(() => fn), page: number, zoom, match, moved, remember,
      paint: () => drawn((n) => n + 1),
    })
    window.addEventListener("pagehide", save)
    return () => {
      window.removeEventListener("pagehide", save)
      close()
      clearTimeout(timer)
      save()
    }
  }, [path, url])
  const change = (changes: Saved) => {
    Object.assign(pos.current, changes)
    set({ ...pos.current })
    store(path, pos.current)
  }
  return { path, url, book, container, look, change, error, unlock, password, page, scale, count, match, back, remember, paint }
}

export type Panel = "Pages" | "Contents" | "Notes" | "Links" | "Appearance" | "Search" | "Tools" | "Compare"
export type ReaderState = Omit<ReturnType<typeof useReader>, "container" | "root">

export function useReader(path: string, url: string) {
  const state = useBook(path, url)
  const { book, container, page, remember, match } = state
  const root = useRef<HTMLDivElement>(null)
  const [panel, show] = useState<Panel>()
  const [query, setQuery] = useState("")
  const [reading, read] = useState(false), [pin, hold] = useState<number>()
  const [drawing, draw] = useState(false)
  const [focus, hide] = useState(false), [crop, select] = useState(false)
  const go = (n: number, save = true) => {
    if (!book || !Number.isInteger(n) || n < 1 || n > book.doc.numPages) return
    if (save && n !== page) remember(page)
    book.links.goToPage(n)
    if ((root.current?.clientWidth ?? 0) < 660 && panel !== "Search") show(undefined)
  }
  const find = (q: string, again = false, findPrevious = false) => {
    setQuery(q)
    if (!again && q !== query) {
      book?.finder.snippets.clear()
      match("")
    }
    book?.bus.dispatch("find", { source: root.current, type: again ? "again" : "", query: q, highlightAll: true, findPrevious })
  }
  const toggle = (p: Panel) => show(panel === p ? undefined : p)
  const step = (steps: number) => {
    if (book && steps) book.view.updateScale({ steps })
    else if (book) scaleTo(book, "1")
    return null
  }
  const fit = (mode = "page-width") => { if (book) scaleTo(book, mode) }
  useZoomTarget(root, step, { fit })
  useNavigation({ book, path, container, panel, show, read, hide, find, go })
  return { ...state, root, step, fit, query, find, panel, show, toggle, go, reading, read, pin, hold, focus, hide, crop, select, drawing, draw }
}

type Navigation = Pick<ReturnType<typeof useBook>, "book" | "path" | "container"> & {
  panel?: Panel; show: (p?: Panel) => void; read: (b: boolean) => void; hide: (b: boolean) => void
  find: (q: string) => void; go: (n: number) => void
}

function useNavigation({ book, path, container, panel, show, read, hide, find, go }: Navigation) {
  const { focused, hidden } = usePane()
  const search = () => { hide(false); read(false); show("Search"); container.current?.parentElement?.parentElement?.querySelector<HTMLInputElement>("[data-pdf-find]")?.focus() }
  useCommands(() => !focused || hidden || !book ? [] : [
    { id: "pdf:find", name: "Find in PDF", keys: ["Mod+F"], run: search },
    { id: "pdf:pages", name: "Show PDF pages", run: () => show("Pages") },
    { id: "pdf:appearance", name: "PDF page appearance", run: () => show("Appearance") },
    { id: "pdf:read", name: "Read PDF as text", run: () => read(true) },
  ], [focused, hidden, book])
  useEditAt(path, () => book ? container.current : null, (line, q) => {
    go(line + 1)
    if (q) { search(); find(q) }
  })
  useEffect(() => {
    if (book && panel !== "Search") book.bus.dispatch("findbarclose", {})
  }, [panel, book])
  useEffect(() => {
    const box = container.current!
    const anchor = (e: Event) => {
      if (!book || !(e instanceof CustomEvent)) return
      e.preventDefault()
      const n = Number.parseInt(pageSpec(e.detail), 10)
      if (n >= 1 && n <= book.doc.numPages) go(n)
      else notify("This page is outside the document")
    }
    const link = (e: MouseEvent) => {
      const a = e.target instanceof Element && e.target.closest("a")
      if (!a || a.classList.contains("internalLink")) return
      e.preventDefault()
      if (/^https?:/.test(a.href)) openWebLink(a.href)
    }
    box.addEventListener("file-anchor", anchor)
    box.addEventListener("click", link)
    return () => { box.removeEventListener("file-anchor", anchor); box.removeEventListener("click", link) }
  }, [book, container, go])
}

function scaleTo(book: Book, mode: string) { book.view.currentScaleValue = mode }
