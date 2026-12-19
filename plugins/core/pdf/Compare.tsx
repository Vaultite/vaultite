import { useEffect, useState } from "react"
import { rawUrl, notifyError, type FormatCtx } from "@vaultite"
import type { Book } from "./viewer"
import type { ReaderState } from "./state"
import { load, words, type Doc, usePicture } from "./engine"

function Difference({ text, other }: { text: string; other: string }) {
  const seen = new Set(other.toLowerCase().split(/\s+/))
  return <p className="select-text">{text.split(/\s+/).map((w, i) => seen.has(w.toLowerCase()) ? w + " " : <mark key={i}>{w} </mark>)}</p>
}

function Pair({ doc, n, first }: { doc: Doc; n: number; first: Doc }) {
  const image = usePicture(doc, n, 720)
  const [pair, set] = useState<string[]>([])
  useEffect(() => {
    let active = true
    void Promise.all([words(first, n), words(doc, n)]).then((v) => { if (active) set(v) })
      .catch((e) => { if (active) notifyError(e, "Couldn't compare this page") })
    return () => { active = false }
  }, [first, n, doc])
  return <><h4>Page {n}</h4><canvas ref={image} className="pdf-preview" />
    {pair.length > 0 && (pair[0] === pair[1] ? <p>Same extracted text</p> : <>
      <h4>Words unique to the first PDF</h4><Difference text={pair[0]} other={pair[1]} />
      <h4>Words unique to the second PDF</h4><Difference text={pair[1]} other={pair[0]} />
    </>)}
  </>
}

function Second({ path, s, book }: { path: string; s: ReaderState; book: Book }) {
  const [doc, set] = useState<Doc>()
  useEffect(() => {
    const { task, close } = load(rawUrl(path))
    let active = true
    task.promise.then(set, (e) => { if (active) notifyError(e, "Couldn't open the second PDF") })
    return () => { active = false; close() }
  }, [path])
  if (!doc) return null
  return s.page <= doc.numPages ? <Pair doc={doc} first={book.doc} n={s.page} /> : <p>No corresponding page</p>
}

export function Compare({ s, book, ctx }: { s: ReaderState; book: Book; ctx: FormatCtx }) {
  const [path, pick] = useState("")
  const others = ctx.store.files.others.filter((f) => /\.pdf$/i.test(f.path) && f.path !== s.path)
  return <>
    <select className="w-full p-2" aria-label="Compare with" value={path} onChange={(e) => pick(e.target.value)}>
      <option value="">Choose a PDF</option>
      {others.map((f) => <option key={f.path}>{f.path}</option>)}
    </select>
    {path && <Second key={path} path={path} s={s} book={book} />}
  </>
}
