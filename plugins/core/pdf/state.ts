import { useEffect, useRef, useState } from "react"
import { devicePref, useEditAt, useZoomTarget, useCommands, usePane, openWebLink, notify } from "@vaultite"
import { layout, mount, zoom as changeScale, type Book, type Place } from "./viewer"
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

export type Panel = "Pages" | "Document outline" | "Notes and bookmarks" | "Annotate" | "Recognize text" | "Export pages" | "Compare"
export type ReaderState = Omit<ReturnType<typeof useReader>, "container" | "root">

type History = { hasSomethingToUndo: boolean; hasSomethingToRedo: boolean }

function useHistory(book?: Book) {
  const [state, set] = useState<History>()
  useEffect(() => {
    if (!book) return
    const update = ({ details }: { details: History }) => set({ ...details })
    book.bus.on("editingstateschanged", update)
    return () => book.bus.off("editingstateschanged", update)
  }, [book])
  return state
}

export function navigation(panel?: Panel) {
  return panel === "Pages" || panel === "Document outline" || panel === "Notes and bookmarks"
}

export function useReader(path: string, url: string) {
  const state = useBook(path, url)
  const { book, container, page, remember, match } = state
  const history = useHistory(book)
  const root = useRef<HTMLDivElement>(null)
  const [panel, show] = useState<Panel>()
  const [query, setQuery] = useState("")
  const [searching, search] = useState(false)
  const [focus, hide] = useState(false), [crop, select] = useState(false)
  const go = (n: number, save = true) => {
    if (!book || !Number.isInteger(n) || n < 1 || n > book.doc.numPages) return
    if (save && n !== page) remember(page)
    book.links.goToPage(n)
    if ((root.current?.clientWidth ?? 0) < 660 && panel !== "Annotate") show(undefined)
  }
  const find = (q: string, again = false, findPrevious = false) => {
    setQuery(q)
    if (!again) match("")
    book?.bus.dispatch("find", { source: root.current, type: again ? "again" : "", query: q, highlightAll: true, findPrevious })
  }
  const toggle = (p: Panel) => { hide(false); show(panel === p ? undefined : p) }
  const step = (steps: number) => {
    if (book && steps) changeScale(book.view, { steps, drawingDelay: 24 })
    else if (book) scaleTo(book, "1")
    return null
  }
  const fit = (mode = "page-width") => { if (book) scaleTo(book, mode) }
  useZoomTarget(root, step, { fit })
  useNavigation({ book, path, container, searching, search, show, hide, find, go, change: state.change })
  return { ...state, history, root, step, fit, query, find, panel, show, toggle, go, searching, search, focus, hide, crop, select }
}

type Navigation = Pick<ReturnType<typeof useBook>, "book" | "path" | "container" | "change"> & {
  searching: boolean; search: (on: boolean) => void; show: (p?: Panel) => void; hide: (b: boolean) => void
  find: (q: string) => void; go: (n: number) => void
}

function useNavigation({ book, path, container, searching, search, show, hide, find, go, change }: Navigation) {
  const { focused, hidden } = usePane()
  const openFind = () => {
    hide(false)
    search(true)
    container.current?.parentElement?.querySelector<HTMLInputElement>("[data-pdf-find]")?.select()
  }
  const open = (p: Panel) => { hide(false); show(p) }
  useCommands(() => !focused || hidden || !book ? [] : [
    { id: "pdf:find", name: "Find in PDF", keys: ["Mod+F"], run: openFind },
    { id: "pdf:pages", name: "Show PDF pages", run: () => open("Pages") },
    { id: "pdf:compare", name: "Compare PDFs", run: () => open("Compare") },
    { id: "pdf:scan", name: "Recognize text on this PDF page", run: () => open("Recognize text") },
    { id: "pdf:export", name: "Export PDF pages", run: () => open("Export pages") },
    ...["continuous", "single", "book", "rtl"].map((mode, i) => ({
      id: "pdf:layout-" + mode, name: ["Scroll PDF continuously", "Show one PDF page", "Show two PDF pages", "Read PDF right to left"][i],
      run: () => { layout(book.view, mode); change({ layout: mode }); scaleTo(book, "page-fit") },
    })),
  ], [focused, hidden, book])
  useEditAt(path, () => book ? container.current : null, (line, q) => {
    go(line + 1)
    if (q) { openFind(); find(q) }
  })
  useEffect(() => {
    if (book && !searching) book.bus.dispatch("findbarclose", {})
  }, [searching, book])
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
