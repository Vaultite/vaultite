import { useEffect, useMemo, useState } from "react"
import { openAt, type FormatCtx, Loading } from "@vaultite"
import { type Doc, load, rectangle, usePicture } from "./engine"
import { pageSpec, range } from "./pages"
import { placeOf } from "./state"
import { usePaper } from "./Paper"

const open = new Map<string, { loader: ReturnType<typeof load>; count: number }>()

function Picture({ doc, n, sub }: { doc: Doc; n: number; sub: string }) {
  const box = useMemo(() => rectangle(sub), [sub])
  const ref = usePicture(doc, n, 1200, box)
  return <canvas ref={ref} aria-label={`Page ${n}`} className="mx-auto max-h-full max-w-full" style={{ filter: "var(--paper-filter)" }} />
}

export default function Excerpt({ path, url, subpath = "" }: FormatCtx) {
  const [doc, setDoc] = useState<Doc>()
  const [failed, fail] = useState(false)
  const paper = usePaper(placeOf(path))
  useEffect(() => {
    const key = url!
    const entry = open.get(key) ?? { loader: load(key), count: 0 }
    open.set(key, entry)
    let live = true
    entry.count++
    entry.loader.task.onPassword = (respond: (error: Error) => void) => respond(new Error("Locked"))
    entry.loader.task.promise.then((d) => { if (live) setDoc(d) }, () => { if (live) fail(true) })
    return () => {
      live = false
      if (--entry.count === 0) { entry.loader.close(); open.delete(key) }
    }
  }, [url])
  const pages = doc && range(pageSpec(subpath), doc.numPages)
  return <div style={paper.style} className="relative size-full overflow-auto bg-muted/40">
    {paper.svg}
    {doc && pages?.length ? pages.slice(0, 20).map((n, i) => <button key={i} className="block size-full p-2" onClick={() => openAt(path, `page=${n}`)}>
      <Picture doc={doc} n={n} sub={subpath} />
    </button>) : failed || doc ? <button className="size-full" onClick={() => openAt(path, subpath)}>Open PDF</button> : <Loading />}
  </div>
}
