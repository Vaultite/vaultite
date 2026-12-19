import { useState } from "react"
import { notify, notifyError, copyText, saveFile, type FormatCtx } from "@vaultite"
import { layout, type Book } from "./viewer"
import type { ReaderState } from "./state"
import { link, saveMark, type Notes } from "./notes"
import { range, rotateBox } from "./pages"
import { Extras } from "./Extras"

type Props = { s: ReaderState; book: Book; ctx: FormatCtx; notes: Notes }

function download(bytes: Uint8Array<ArrayBuffer>, name: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }))
  saveFile(url, name)
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

async function exportPages({ book, notes }: Props, pages: string, extra?: File) {
  const order = range(pages, book.doc.numPages)
  if (!order.length) return notify("Enter page numbers or ranges inside this PDF")
  const { PDFDocument, rgb, degrees } = await import("pdf-lib")
  const source = await PDFDocument.load(await book.doc.saveDocument())
  const result = await PDFDocument.create()
  for (const [i, p] of (await result.copyPages(source, order.map((n) => n - 1))).entries()) {
    const angle = p.getRotation().angle
    const crop = p.getCropBox()
    p.setRotation(degrees((angle + book.view.pagesRotation) % 360))
    for (const m of notes.marks.filter((m) => m.n === order[i])) {
      if (!m.rect) continue
      const b = rotateBox(m.rect, -angle)
      p.drawRectangle({ x: crop.x + b.x * crop.width, y: crop.y + (1 - b.y - b.h) * crop.height, width: b.w * crop.width, height: b.h * crop.height,
        color: rgb(1, .8, .1), opacity: .28 })
    }
    result.addPage(p)
  }
  if (extra) {
    const add = await PDFDocument.load(await extra.arrayBuffer())
    for (const p of await result.copyPages(add, add.getPageIndices())) result.addPage(p)
  }
  download(new Uint8Array(await result.save()), "Excerpts.pdf")
}

function Export(props: Props) {
  const { book, s } = props
  const [pages, set] = useState(`1-${book.doc.numPages}`), [extra, add] = useState<File>()
  const fail = (e: Error) => notifyError(e, "Couldn't export this PDF")
  return <>
    <h4>Save a copy</h4>
    <button className="pdf-option" onClick={() => void book.doc.saveDocument().then((bytes) =>
      download(bytes, s.path.split("/").pop()!)).catch(fail)}>Save filled PDF</button>
    <a className="pdf-option" href={s.url} download={s.path.split("/").pop()}>Download original</a>
    <a className="pdf-option" href={s.url} target="_blank" rel="noopener">Open original to print</a>
    <h4>Extract, reorder or merge</h4>
    <input aria-label="Pages to export" value={pages} onChange={(e) => set(e.target.value)} />
    <p>Use ranges like 3, 5-8, 2. Optionally append a second PDF.</p>
    <input type="file" accept="application/pdf" aria-label="Append PDF" onChange={(e) => add(e.target.files?.[0])} />
    <button className="pdf-option" onClick={() => void exportPages(props, pages, extra).catch(fail)}>Export pages with highlights</button>
  </>
}

export function Tools(props: Props) {
  const { s, book, ctx, notes } = props
  const mark = { n: s.page, text: "" }
  const done = (fn: () => void) => () => { s.show(undefined); fn() }
  const actions = [
    ["Fit width", () => s.fit()], ["Fit page", () => s.fit("page-fit")], ["Rotate clockwise", () => rotate(book)],
    ["Focus mode", () => s.hide(true)], ["Reading view", () => s.read(!s.reading)], ["Select an area", () => s.select(true)],
    ["Copy page link", () => copyText(link(s.path, mark))], ["Copy page embed", () => copyText("!" + link(s.path, mark))],
    ["Bookmark this page", () => saveMark(ctx, mark, notes)], ["Pin this page", () => s.hold(s.page)],
    ["Compare PDFs", () => s.show("Compare")],
  ] as const
  return <>
    {actions.map(([name, action]) => <button key={name} className="pdf-option" onClick={done(action)}>{name}</button>)}
    <Extras s={s} book={book} />
    <h4>Layout</h4>
    {["continuous", "single", "book", "rtl"].map((mode, i) => <button key={mode} aria-pressed={(s.look.layout || "continuous") === mode}
      className="pdf-option" onClick={() => { layout(book.view, mode); s.change({ layout: mode }); s.fit("page-fit") }}>
      {["Continuous", "Single page", "Two pages", "Right to left"][i]}
    </button>)}
    <Export {...props} />
  </>
}

function rotate(book: Book) {
  book.view.pagesRotation = (book.view.pagesRotation + 90) % 360
}
