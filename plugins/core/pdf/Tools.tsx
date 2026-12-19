import { useState } from "react"
import { notify, notifyError, saveFile, stem, type FormatCtx } from "@vaultite"
import type { Book } from "./viewer"
import type { ReaderState } from "./state"
import type { Notes } from "./notes"
import { range, rotateBox } from "./pages"
import { FileOutput, Save } from "lucide-react"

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

export function SaveCopy({ book, s }: Pick<Props, "book" | "s">) {
  return <button className="pdf-option" onClick={() => {
    book.editor?.endCurrentEditing()
    void book.doc.saveDocument().then((bytes) => download(bytes, stem(s.path).replace(/\.pdf$/i, "") + " — Edited.pdf"))
      .catch((e) => notifyError(e, "Couldn't save this PDF"))
  }}><Save size={16} />Save edited copy</button>
}

export function Export(props: Props) {
  const { book } = props
  const [pages, set] = useState(`1-${book.doc.numPages}`), [extra, add] = useState<File>()
  const fail = (e: Error) => notifyError(e, "Couldn't export this PDF")
  return <>
    <SaveCopy {...props} />
    <h4>Extract, reorder or merge</h4>
    <input aria-label="Pages to export" value={pages} onChange={(e) => set(e.target.value)} />
    <p>Use ranges like 3, 5-8, 2. Optionally append a second PDF.</p>
    <input type="file" accept="application/pdf" aria-label="Append PDF" onChange={(e) => add(e.target.files?.[0])} />
    <button className="pdf-option" onClick={() => void exportPages(props, pages, extra).catch(fail)}><FileOutput size={16} />Export pages with highlights</button>
  </>
}
