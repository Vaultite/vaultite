import { useEffect, useRef, useMemo, useLayoutEffect, useState } from "react"
import { ArrowDown, ArrowUp, FileText, LayoutGrid, List, X } from "lucide-react"
import { useVirtual, notifyError, openFile, stem, type FormatCtx } from "@vaultite"
import { type Doc, usePicture } from "./engine"
import { Scan } from "./Extras"
import { navigation, type ReaderState } from "./state"
import type { Book } from "./viewer"
import type { Notes } from "./notes"
import { Icon } from "./Toolbar"
import { Compare } from "./Compare"
import { Export } from "./Tools"

type Props = { s: ReaderState; book: Book; ctx: FormatCtx; notes: Notes }

function Preview({ doc, n, size = 260 }: { doc: Doc; n: number; size?: number }) {
  const ref = usePicture(doc, n, size)
  return <canvas className="pdf-preview" ref={ref} aria-label={`Page ${n}`} />
}

function Pages({ s, book }: Props) {
  const list = useRef<HTMLDivElement>(null)
  const keys = useMemo(() => Array.from({ length: book.doc.numPages }, (_, i) => String(i + 1)), [book])
  const { slots, rest } = useVirtual(list, keys, { estimate: 192, overscan: 380, keep: [String(s.page)] })
  useLayoutEffect(() => {
    list.current?.querySelector("[aria-current=true]")?.scrollIntoView({ block: "nearest" })
  }, [s.page])
  return <div ref={list} className="pdf-pages" style={{ paddingBottom: rest }}>
    {slots.map(({ index, gap }) => <button key={index} data-vi={index} style={{ marginTop: gap }}
      aria-current={s.page === index + 1} onClick={() => s.go(index + 1)}>
      <Preview doc={book.doc} n={index + 1} />{index + 1}
    </button>)}
  </div>
}

type Toc = Awaited<ReturnType<Doc["getOutline"]>>
function sections(toc: Toc, depth = 0): Toc {
  if (!toc || depth > 12) return []
  return toc.flatMap((v) => [{ ...v, title: "　".repeat(depth) + v.title }, ...sections(v.items, depth + 1)])
}
function Contents({ book, s }: Props) {
  const [toc, set] = useState<Toc>([])
  const [filter, search] = useState("")
  useEffect(() => {
    let live = true
    void book.doc.getOutline().then(async (items) => {
      if (items?.length) return set(sections(items))
      const rows: Toc = []
      for (let n = 1; n <= book.doc.numPages && live; n++) {
        const page = await book.doc.getPage(n)
        const { items } = await page.getTextContent()
        const first = items.filter((t) => "str" in t && t.str.trim()).sort((a, b) => ("height" in b ? b.height : 0) - ("height" in a ? a.height : 0))[0]
        if (first && "str" in first) rows.push({ title: first.str.slice(0, 90), bold: false, italic: false, color: new Uint8ClampedArray(),
          dest: [n - 1, { name: "Fit" }], url: null, unsafeUrl: undefined, count: undefined, newWindow: undefined, items: [] })
        if (live && (n % 10 === 1 || n === book.doc.numPages)) set([...rows])
      }
    }).catch((e) => { if (live) notifyError(e, "Couldn't read the contents") })
    return () => { live = false }
  }, [book])
  return <>
    <input placeholder="Filter contents" value={filter} onChange={(e) => search(e.target.value)} />
    {toc.filter((v) => v.title.toLowerCase().includes(filter.toLowerCase())).map((v, i) =>
      <button className="pdf-option" key={i} disabled={!v.dest} onClick={() => {
        if (v.dest) void book.links.goToDestination(v.dest)
        if ((book.view.container.parentElement?.parentElement?.parentElement?.clientWidth ?? 0) < 660) s.show(undefined)
      }}>{v.title}</button>)}
  </>
}

export function Search({ s }: { s: ReaderState }) {
  const initial = useRef(s)
  useEffect(() => {
    if (initial.current.query) initial.current.find(initial.current.query)
  }, [])
  return <div className="pdf-find" role="search">
    <input autoFocus data-pdf-find aria-label="Find in PDF" placeholder="Find in PDF" type="search" value={s.query}
      onChange={(e) => s.find(e.target.value)} onKeyDown={(e) => {
        if (e.key === "Enter") s.find(s.query, true, e.shiftKey)
      }} />
    <span aria-live="polite">{s.count}</span>
    <Icon icon={ArrowUp} label="Previous result" action={() => s.find(s.query, true, true)} />
    <Icon icon={ArrowDown} label="Next result" action={() => s.find(s.query, true)} />
    <Icon icon={X} label="Close search" action={() => s.search(false)} />
  </div>
}

function Links({ s, notes }: Props) {
  const [here, filter] = useState(false)
  const marks = notes.marks.filter((m) => (!here || m.n === s.page))
  return <>
    <label className="pdf-option"><input type="checkbox" checked={here} onChange={(e) => filter(e.target.checked)} />This page only</label>
    {!marks.length && <p className="p-3 text-muted-foreground">Select text or an area to save a highlight or copy a link into a note.</p>}
    {marks.map((m, i) => <div key={i} className="pdf-item">
      <button onClick={() => openFile(m.source)}>{stem(m.source)}</button>
      {!!m.n && <button onClick={() => s.go(m.n)}><strong>Page {m.n}</strong> {m.text}</button>}
    </div>)}
  </>
}

const tabs = { Pages, "Document outline": Contents, "Notes and bookmarks": Links }
const options = { ...tabs, Compare, "Recognize text": Scan, "Export pages": Export }
export function PanelView(props: Props) {
  const { panel, show } = props.s
  if (!panel || panel === "Annotate") return null
  const Body = options[panel]
  return <div className="pdf-panel" data-right={!navigation(panel) || undefined}>
    <div className="pdf-row"><strong>{panel}</strong><Icon icon={X} label="Close panel" action={() => show(undefined)} /></div>
    {navigation(panel) && <div className="pdf-tabs">
      {([["Pages", LayoutGrid], ["Document outline", List], ["Notes and bookmarks", FileText]] as const).map(([label, icon]) =>
        <Icon icon={icon} label={label} key={label} action={() => show(label)} active={panel === label} />)}
    </div>}
    <div className="min-h-0 flex-1 overflow-y-auto" key={panel}><Body {...props} key={panel === "Recognize text" ? props.s.page : panel} /></div>
  </div>
}
