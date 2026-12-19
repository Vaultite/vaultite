import { useState } from "react"
import { AnnotationEditorType } from "pdfjs-dist"
import { copyText, notifyError, notify, createFile, folderOf, openFile, useAi, askAbout, isOutside } from "@vaultite"
import type { ReaderState } from "./state"
import type { Book } from "./viewer"
import { words } from "./engine"
import { link } from "./notes"

function Scan({ book, s }: { book: Book; s: ReaderState }) {
  const [busy, wait] = useState(false), [text, set] = useState("")
  const capture = async () => {
    wait(true)
    try {
      const { recognize } = await import("./ocr")
      const result = await recognize(book.doc, s.page)
      set(result)
      if (!result.trim()) notify("No words found")
    } catch (e) { notifyError(e, "Couldn't recognize this page") }
    finally { wait(false) }
  }
  const save = async () => {
    const note = await createFile(folderOf(s.path), `Page ${s.page} transcript`, link(s.path, { n: s.page, text: "" }) + "\n\n" +
      text.split("\n").map((line) => "    " + line).join("\n"))
    openFile(note.path)
  }
  return <>
    <button className="pdf-option" disabled={busy} onClick={capture}>{busy ? "Recognizing…" : "Recognize text locally (English)"}</button>
    {text && <>
      <textarea className="h-40 w-full" value={text} onChange={(e) => set(e.target.value)} />
      <button className="pdf-option" onClick={() => copyText(text)}>Copy text</button>
      {!isOutside(s.path) && <button className="pdf-option" onClick={() => void save().catch((e) => notifyError(e, "Couldn't save the transcript"))}>Save transcript as note</button>}
    </>}
  </>
}

function mode(book: Book, mode: number) {
  book.view.annotationEditorMode = { mode }
}

export function Extras({ s, book }: { book: Book; s: ReaderState }) {
  const ai = useAi()
  const edit = (n: number) => {
    mode(book, n)
    s.draw(n !== AnnotationEditorType.NONE)
    s.show(undefined)
  }
  const question = async () => {
    const text = await words(book.doc, s.page)
    if (!askAbout(link(s.path, { n: s.page, text }) + "\n" + text, s.path)) notify("No agent available")
  }
  return <>
    <button className="pdf-option" onClick={() => edit(AnnotationEditorType.INK)}>Draw or sign by hand</button>
    <button className="pdf-option" onClick={() => edit(AnnotationEditorType.FREETEXT)}>Add text</button>
    <Scan key={s.page} s={s} book={book} />
    {ai && !isOutside(s.path) && <button className="pdf-option" onClick={() => void question().catch((e) => notifyError(e, "Couldn't read this page"))}>Ask AI about this page</button>}
  </>
}

export function Finish({ s, book }: { book: Book; s: ReaderState }) {
  return <div className="pdf-actions">
    <span className="px-2">Save a copy to keep edits</span>
    <button onClick={() => { mode(book, AnnotationEditorType.NONE); s.draw(false); s.show("Tools") }}>Done</button>
  </div>
}
