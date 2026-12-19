import { useEffect } from "react"
import { X } from "lucide-react"
import { Bar, Icon } from "./Toolbar"
import { Annotate } from "./Annotate"
import { Loading, type FormatCtx } from "@vaultite"
import { useReader, type ReaderState } from "./state"
import { usePaper } from "./Paper"
import { Actions, Overlays } from "./Marks"
import { useMarks } from "./notes"
import { PanelView, Search } from "./Panel"
import { preserve } from "./photos"
import css from "pdfjs-dist/web/pdf_viewer.css?inline"
import "./style.css"

const scoped = "@scope (.vpdf) {" + css.replaceAll(":root", ":scope") + "}"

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

export default function Reader(ctx: FormatCtx) {
  const { root, container, ...s } = useReader(ctx.path, ctx.url!)
  const paper = usePaper(s.look), notes = useMarks(s.path, container, s.book?.view.pagesRotation ?? 0)
  useEffect(() => {
    if (s.book) preserve(s.book, paper.dark)
  }, [s.book, s.paint, paper.dark])
  useEffect(() => {
    if (s.focus) container.current?.focus({ preventScroll: true })
  }, [container, s.focus])
  return <div ref={root} className="vpdf" style={paper.style} data-paper={paper.mode} data-drawing={s.panel === "Annotate" || undefined} data-pdf={ctx.path} data-own-find data-chrome
    onKeyDown={(e) => { if (e.key !== "Escape") return
      if (s.searching) s.search(false)
      else if (s.crop || notes.mark) { s.select(false); notes.pick(null) }
      else { s.hide(false); s.show(undefined) } }}>
    <style>{scoped}</style>{paper.svg}
    {s.focus ? <div className="pdf-reveal"><Icon icon={X} label="Exit focus" action={() => s.hide(false)} /></div> : <Bar s={s} ctx={ctx} notes={notes} />}
    <div className="pdf-body">
      {s.book && s.panel && <PanelView s={s} book={s.book} ctx={ctx} notes={notes} />}
      <div className="relative min-w-0 flex-1">
        <div className="pdf-scroll isolate" ref={container} tabIndex={0} data-file-anchor={ctx.path}
          onDoubleClick={(e) => { if (e.target === e.currentTarget || e.target === e.currentTarget.firstChild) s.fit() }}>
          <div className="pdfViewer" />
        </div>
        {s.book && <Overlays s={s} notes={notes} />}
        <Status s={s} />
        {s.searching && <Search s={s} />}
        {(s.panel !== "Annotate" || !notes.mark?.text) && <Actions ctx={ctx} notes={notes} />}
      </div>
      {s.panel === "Annotate" && s.book && <Annotate s={s} book={s.book} />}
    </div>
  </div>
}
