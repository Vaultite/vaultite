import { useEffect, useState, type ReactNode } from "react"
import { ArrowLeft, BookOpen, ChevronLeft, ChevronRight, Crop, Ellipsis, Maximize, Minus, Plus, Search, Sidebar, SunMoon, X, type LucideIcon } from "lucide-react"
import { Loading, type FormatCtx } from "@vaultite"
import { useReader, type ReaderState } from "./state"
import { usePaper } from "./Paper"
import { Actions, Overlays } from "./Marks"
import { useMarks } from "./notes"
import { PanelView, Preview, Reading } from "./Panel"
import { Finish } from "./Extras"
import { preserve } from "./photos"
import css from "pdfjs-dist/web/pdf_viewer.css?inline"
import "./style.css"

const scoped = "@scope (.vpdf) {" + css.replaceAll(":root", ":scope") + "}"

export function Icon({ icon: Glyph, label, action, active, disabled, children }: {
  icon: LucideIcon; label: string; action: () => void; active?: boolean; disabled?: boolean; children?: ReactNode
}) {
  return <button className="pdf-icon" data-tip={label} aria-label={label} disabled={disabled} aria-pressed={active} onClick={action}>
    <Glyph size={17} strokeWidth={1.7} />{children}
  </button>
}

function Location({ s }: { s: ReaderState }) {
  const view = s.book?.view, label = view?.currentPageLabel || String(s.page)
  return <div className="pdf-location">
    <Icon icon={ChevronLeft} label="Previous page" action={() => s.go(s.page - 1, false)} disabled={s.page <= 1} />
    <input aria-label="Page number" key={label} defaultValue={label} onFocus={(e) => e.target.select()}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur() }}
      onBlur={(e) => {
        if (view && e.target.value !== label) { s.remember(s.page); s.book?.links.goToPage(e.target.value) }
        e.target.value = view?.currentPageLabel || String(view?.currentPageNumber ?? 1)
      }} />
    <span className="opacity-60">/</span><span>{s.book?.doc.numPages ?? "…"}</span>
    <Icon icon={ChevronRight} label="Next page" action={() => s.go(s.page + 1, false)} disabled={s.page === s.book?.doc.numPages} />
  </div>
}

function Bar({ s }: { s: ReaderState }) {
  return <div className="pdf-bar" role="toolbar" aria-label="PDF tools">
    <Icon icon={Sidebar} label="Pages and contents" active={!!s.panel} action={() => s.show(s.panel ? undefined : "Pages")} />
    {s.back && <Icon icon={ArrowLeft} label={`Back to page ${s.back}`} action={() => s.go(s.back!)} />}
    <Location s={s} />
    <span className="flex-1" />
    <div className="pdf-zoom">
      <Icon icon={Minus} label="Zoom out" action={() => s.step(-1)} />
      <button data-tip="Fit width" className="w-12" onClick={() => s.fit()}>{Math.round(s.scale * 100)}%</button>
      <Icon icon={Plus} label="Zoom in" action={() => s.step(1)} />
    </div>
    <span className="flex-1" />
    <div className="pdf-wide">
      <Icon icon={Crop} label="Select an area" action={() => s.select(!s.crop)} active={s.crop} />
      <Icon icon={BookOpen} label="Reading view" action={() => s.read(!s.reading)} active={s.reading} />
      <Icon icon={Maximize} label="Fit page" action={() => s.fit("page-fit")} />
    </div>
    <Icon icon={Search} label="Find in PDF" action={() => s.toggle("Search")} active={s.panel === "Search"} />
    <Icon icon={SunMoon} label="Page appearance" action={() => s.toggle("Appearance")} active={s.panel === "Appearance"} />
    <Icon icon={Ellipsis} label="More PDF tools" action={() => s.toggle("Tools")} active={s.panel === "Tools"} />
  </div>
}

function Status({ s }: { s: ReaderState }) {
  if (s.unlock) return <form className="pdf-status" onSubmit={(e) => {
    e.preventDefault()
    const pw = new FormData(e.currentTarget).get("password")
    s.password(undefined)
    s.unlock?.(String(pw))
  }}><input name="password" type="password" placeholder="PDF password" aria-label="PDF password" autoFocus /><button>Unlock</button></form>
  if (s.error) return <div className="pdf-status">Couldn’t open this PDF. <a href={s.url} target="_blank" rel="noopener">Open original</a></div>
  return s.book ? null : <div className="pdf-status"><Loading /></div>
}

function Scrub({ s }: { s: ReaderState }) {
  const [at, hover] = useState(0)
  const count = s.book?.doc.numPages ?? 1
  if (count <= 1) return null
  return <div className="pdf-track" onPointerLeave={() => hover(0)} onPointerMove={(e) => {
    const r = e.currentTarget.getBoundingClientRect()
    hover(Math.ceil(Math.max(.001, Math.min(1, (e.clientX - r.x) / r.width)) * count))
  }}>
    <progress value={s.page} max={count} />
    <input type="range" aria-label="Scrub pages" min={1} max={count} value={s.page} onChange={(e) => s.go(+e.target.value, false)} />
    {at > 0 && s.book && <div style={{ left: `clamp(65px,${at / count * 100}%,100% - 65px)` }}>
      <Preview doc={s.book.doc} n={at} />{at}
    </div>}
  </div>
}

export default function Reader(ctx: FormatCtx) {
  const { root, container, ...s } = useReader(ctx.path, ctx.url!)
  const paper = usePaper(s.look), notes = useMarks(s.path, container, s.book?.view.pagesRotation ?? 0)
  useEffect(() => {
    if (s.book) preserve(s.book, paper.dark, s.look)
  }, [s.book, s.look, s.paint, paper.dark])
  return <div ref={root} className="vpdf" style={paper.style} data-paper={paper.mode} data-drawing={s.drawing || undefined} data-pdf={ctx.path} data-own-find data-chrome
    onKeyDown={(e) => { if (e.key === "Escape") { s.hide(false); s.show(undefined); s.select(false); notes.pick(null) } }}>
    <style>{scoped}</style>{paper.svg}
    {s.focus ? <div className="pdf-reveal"><Icon icon={X} label="Exit focus" action={() => s.hide(false)} /></div> : <Bar s={s} />}
    <div className="pdf-body">
      {s.book && s.panel && <PanelView s={s} book={s.book} ctx={ctx} notes={notes} />}
      <div className="relative min-w-0 flex-1">
        <div className="pdf-scroll isolate" ref={container} tabIndex={0} data-file-anchor={ctx.path}
          onDoubleClick={(e) => { if (e.target === e.currentTarget || e.target === e.currentTarget.firstChild) s.fit() }}>
          <div className="pdfViewer" />
        </div>
        {s.book && <Overlays s={s} notes={notes} />}
        <Status s={s} />
        {s.reading && s.book && <Reading s={s} doc={s.book.doc} />}
        {s.book && s.pin && <div className="pdf-pin">
          <button className="flex w-full items-center justify-between p-2" onClick={() => s.hold(undefined)}>Page {s.pin}<X size={15} /></button>
          <Preview doc={s.book.doc} n={s.pin} size={900} />
        </div>}
        {s.drawing && s.book ? <Finish s={s} book={s.book} /> : <Actions ctx={ctx} notes={notes} />}
        <Scrub s={s} />
      </div>
    </div>
  </div>
}
