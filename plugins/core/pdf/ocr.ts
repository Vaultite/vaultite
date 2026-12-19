import { createWorker, OEM } from "tesseract.js"
import workerPath from "tesseract.js/dist/worker.min.js?url"
import corePath from "tesseract.js-core/tesseract-core-lstm.wasm.js?url"
import type { Doc } from "./engine"

export async function recognize(doc: Doc, n: number) {
  const page = await doc.getPage(n)
  const base = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(3, 2800 / Math.max(base.width, base.height)) })
  const canvas = document.createElement("canvas")
  canvas.width = viewport.width
  canvas.height = viewport.height
  await page.render({ canvas, viewport }).promise
  const langPath = new URL("pdf-data/", document.baseURI).href
  const worker = await createWorker("eng", OEM.LSTM_ONLY, { workerPath, corePath, langPath, cacheMethod: "none" })
  try { return (await worker.recognize(canvas)).data.text }
  finally { await worker.terminate() }
}
