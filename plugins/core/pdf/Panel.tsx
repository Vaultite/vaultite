import { useEffect, useRef, useState } from "react"
import { ArrowDown, ArrowUp, FileText, LayoutGrid, Link, List, X } from "lucide-react"
import { notifyError, openFile, stem, type FormatCtx } from "@vaultite"
import { type Doc, usePicture, words } from "./engine"
import { modes } from "./Paper"
import type { ReaderState } from "./state"
import type { Book } from "./viewer"
import type { Notes } from "./notes"
import { Icon } from "./Reader"
import { Compare } from "./Compare"
import { Tools } from "./Tools"

type Props = { s: ReaderState; book: Book; ctx: FormatCtx; notes: Notes }

export function Preview({ doc, n, size = 260 }: { doc: Doc; n: number; size?: number }) {
  const ref = usePicture(doc, n, size)
  return <canvas className="pdf-preview" ref={ref} aria-label={`Page ${n}`} />
}

function Pages({ s, book }: Props) {
  const [start, set] = useState(() => Math.floor((s.page - 1) / 10) * 10)
  const count = book.doc.numPages
  return <>
    <div className="pdf-row">
      <button disabled={!start} onClick={() => set(start - 10)}>Previous</button>
      <button disabled={start + 10 >= count} onClick={() => set(start + 10)}>Next</button>
    </div>
    <div className="pdf-pages">{Array.from({ length: Math.min(count - start, 10) }, (_, i) => start + i + 1).map((n) =>
      <button key={n} aria-current={s.page === n} onClick={() => s.go(n)}>
        <Preview doc={book.doc} n={n} />{n}
      </button>)}</div>
  </>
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

function Appearance({ s }: Props) {
  const { look, change } = s
  return <>
    <button className="pdf-option" onPointerDown={(e) => {
      e.currentTarget.setPointerCapture(e.pointerId)
      e.currentTarget.closest(".vpdf")?.classList.add("pdf-peek")
    }} onLostPointerCapture={(e) => e.currentTarget.closest(".vpdf")?.classList.remove("pdf-peek")}>Hold to see original</button>
    <div className="pdf-modes">
      {modes.map((m) => <button key={m} aria-pressed={look.paper === m} onClick={() => change({ paper: m })}>
        <span data-mode={m} style={m === "custom" ? { background: look.sheet, color: look.ink } : {}}>Aa</span>
        {m === "auto" ? "Automatic" : m[0].toUpperCase() + m.slice(1)}
      </button>)}
    </div>
    {look.paper === "custom" && <div className="pdf-row">
      <label>Paper <input type="color" value={look.sheet || "#242338"} onChange={(e) => change({ sheet: e.target.value })} /></label>
      <label>Ink <input type="color" value={look.ink || "#edeafb"} onChange={(e) => change({ ink: e.target.value })} /></label>
    </div>}
    {(["brightness", "contrast"] as const).map((key) => <label key={key} className="pdf-slider">
      <span>{key} <span>{look[key] ?? 100}%</span></span>
      <input type="range" min={60} max={140} value={look[key] ?? 100} onChange={(e) => change({ [key]: +e.target.value })} />
    </label>)}
    <label className="pdf-option"><input type="checkbox" checked={look.photos !== false} onChange={(e) => change({ photos: e.target.checked })} />Keep pictures in color</label>
    <label className="pdf-option"><input type="checkbox" checked={!!look.dim} onChange={(e) => change({ dim: e.target.checked })} />Dim pictures</label>
    <button className="pdf-option" onClick={() => change({ paper: undefined, dim: false, photos: true, brightness: 100, contrast: 100 })}>Use default appearance</button>
  </>
}

function Search({ s, book }: Props) {
  const hits = Array.from(book.finder.snippets)
  return <>
    <input autoFocus data-pdf-find placeholder="Find in document" type="search" value={s.query}
      onChange={(e) => s.find(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") s.find(s.query, true, e.shiftKey) }} />
    <div className="pdf-row"><span aria-live="polite">{s.count}</span>
      <Icon icon={ArrowUp} label="Previous result" action={() => s.find(s.query, true, true)} />
      <Icon icon={ArrowDown} label="Next result" action={() => s.find(s.query, true)} />
    </div>
    {s.query && hits.map(([n, text]) => <button className="pdf-item" key={n} onClick={() => { s.go(n); if (book.view.container.clientWidth < 660) s.show(undefined) }}>
      <strong>Page {n}</strong>{text}
    </button>)}
  </>
}

function Links({ s, notes }: Props) {
  const [here, filter] = useState(false)
  const marks = notes.marks.filter((m) => (!here || m.n === s.page) && (s.panel === "Links" || m.n))
  return <>
    <label className="pdf-option"><input type="checkbox" checked={here} onChange={(e) => filter(e.target.checked)} />This page only</label>
    {!marks.length && <p className="p-3 text-muted-foreground">Select text or an area to save a highlight or copy a link into a note.</p>}
    {marks.map((m, i) => <div key={i} className="pdf-item">
      <button onClick={() => openFile(m.source)}>{stem(m.source)}</button>
      {!!m.n && <button onClick={() => s.go(m.n)}><strong>Page {m.n}</strong> {m.text}</button>}
    </div>)}
  </>
}

const tabs = { Pages, Contents, Appearance, Search, Notes: Links, Links, Tools, Compare }
export function PanelView(props: Props) {
  const { panel, show } = props.s
  const Body = tabs[panel!]
  return <div className="pdf-panel">
    <div className="pdf-row"><strong>{panel}</strong><Icon icon={X} label="Close panel" action={() => show(undefined)} /></div>
    {panel && ["Pages", "Contents", "Notes", "Links"].includes(panel) && <div className="pdf-tabs">
      {([["Pages", LayoutGrid], ["Contents", List], ["Notes", FileText], ["Links", Link]] as const).map(([label, icon]) =>
        <Icon icon={icon} label={label} key={label} action={() => show(label)} active={panel === label} />)}
    </div>}
    <div className="min-h-0 flex-1 overflow-y-auto" key={panel}><Body {...props} /></div>
  </div>
}

export function Reading({ doc, s }: { doc: Doc; s: ReaderState }) {
  const [text, set] = useState("")
  const [size, scale] = useState(21)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    void words(doc, s.page).then((v) => { if (live) set(v || "No text on this page.") }).catch(() => { if (live) set("Text unavailable") })
    ref.current?.scrollTo(0, 0)
    return () => { live = false; window.speechSynthesis?.cancel() }
  }, [doc, s.page])
  return <div className="pdf-reading" ref={ref}>
    <div className="mx-auto max-w-2xl">
      <div className="pdf-row"><button onClick={() => s.read(false)}>Document</button>
        <button onClick={() => scale(Math.max(14, size - 2))}>A−</button><button onClick={() => scale(size + 2)}>A+</button>
        {"speechSynthesis" in window && <button onClick={() => {
          if (speechSynthesis.speaking) speechSynthesis.cancel()
          else speechSynthesis.speak(new SpeechSynthesisUtterance(text))
        }}>Read aloud / stop</button>}
      </div>
      <p className="select-text" style={{ fontSize: size, lineHeight: 1.75, fontFamily: "var(--font-text)" }}>{text}</p>
    </div>
  </div>
}
