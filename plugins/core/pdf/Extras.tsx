import { useState } from "react"
import { ScanText, Copy, FileText } from "lucide-react"
import { copyText, notifyError, notify, createFile, folderOf, openFile, isOutside } from "@vaultite"
import type { ReaderState } from "./state"
import type { Book } from "./viewer"
import { link } from "./notes"

export function Scan({ book, s }: { book: Book; s: ReaderState }) {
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
    <button className="pdf-option" disabled={busy} onClick={capture}><ScanText size={16} />{busy ? "Recognizing…" : "Recognize text locally (English)"}</button>
    {text && <>
      <textarea className="h-40 w-full" value={text} onChange={(e) => set(e.target.value)} />
      <button className="pdf-option" onClick={() => copyText(text)}><Copy size={16} />Copy text</button>
      {!isOutside(s.path) && <button className="pdf-option" onClick={() => void save().catch((e) => notifyError(e, "Couldn't save the transcript"))}><FileText size={16} />Save transcript as note</button>}
    </>}
  </>
}
