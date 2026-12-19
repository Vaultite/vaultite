import { getDocument, GlobalWorkerOptions, PDFWorker, type PDFDocumentProxy } from "pdfjs-dist"
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url"
import renderer from "pdfjs-dist/build/pdf.renderer.min.mjs?url"
import { useEffect, useRef } from "react"
import { cleanLines, type Box } from "./pages"

GlobalWorkerOptions.workerSrc = worker
GlobalWorkerOptions.rendererSrc = renderer

let shared: PDFWorker | undefined
let users = 0, release = 0
export function load(url: string) {
  clearTimeout(release)
  shared ??= new PDFWorker()
  users++
  const base = new URL("pdf-data/", document.baseURI).href
  const task = getDocument({ url, cMapUrl: base + "cmaps/", standardFontDataUrl: base + "standard_fonts/",
    wasmUrl: base + "wasm/", iccUrl: base + "iccs/", worker: shared, disableAutoFetch: true, disableStream: true, rangeChunkSize: 256 * 1024,
    maxImageSize: 64_000_000, useSystemFonts: true, enableXfa: false })
  return { task, close: () => {
    void task.destroy().finally(() => {
      if (--users === 0) release = window.setTimeout(() => { shared?.destroy(); shared = undefined }, 20000)
    })
  } }
}

export type Doc = PDFDocumentProxy

export async function words(doc: Doc, n: number) {
  const data = await (await doc.getPage(n)).getTextContent()
  return cleanLines(data.items.map((x) => "str" in x ? x.str + (x.hasEOL ? "\n" : "") : "").join(""))
}

export type { Box } from "./pages"

export function rectangle(sub: string) {
  const raw = new URLSearchParams(sub).get("rect")
  if (!raw) return
  const [x, y, w, h] = raw.split(",").map(Number)
  if (x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1.001 && y + h <= 1.001) return { x, y, w, h }
}

export function usePicture(doc: Doc, n: number, size: number, box?: Box) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    let off = false, cancel: (() => void) | undefined
    async function draw() {
      const page = await doc.getPage(n)
      if (off) return
      const base = page.getViewport({ scale: 1 })
      const { x, y, w, h } = box ?? { x: 0, y: 0, w: 1, h: 1 }
      const scale = Math.min(6, size / (base.width * w), 1800 / (base.height * h))
      const viewport = page.getViewport({ scale })
      canvas.width = Math.max(1, viewport.width * w)
      canvas.height = Math.max(1, viewport.height * h)
      const task = page.render({ canvas, viewport, transform: [1, 0, 0, 1, -x * viewport.width, -y * viewport.height] })
      cancel = () => task.cancel()
      await task.promise
    }
    void draw().catch(() => { if (!off) canvas.setAttribute("aria-label", "Page unavailable") })
    return () => { off = true; cancel?.(); canvas.width = canvas.height = 0 }
  }, [doc, n, size, box])
  return ref
}
