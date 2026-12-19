import { Plugin } from "../../../core/plugins.ts"
import { cleanLines, pageSpec, range } from "./pages.ts"

export const plugin = new Plugin(import.meta.url)

async function pdfText(data: Buffer, _path: string, at?: { sub?: string }) {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs")
  const task = pdf.getDocument({ data: new Uint8Array(data), disableFontFace: true, useSystemFonts: true, verbosity: 0 })
  try {
    const doc = await task.promise
    const pages = at?.sub ? range(pageSpec(at.sub), doc.numPages) : Array.from({ length: Math.min(doc.numPages, 3000) }, (_, i) => i + 1)
    const lines = []
    let size = 0
    for (const n of pages) {
      const page = await doc.getPage(n)
      const text = await page.getTextContent()
      const words = cleanLines(text.items.map((x) => "str" in x ? x.str + (x.hasEOL ? "\n" : "") : "").join(""))
      lines.push(`Page ${n} — ${words}`)
      page.cleanup()
      size += words.length
      if (size > 6000000) break
      if (n % 8 === 0) await new Promise((done) => setTimeout(done, 0))
    }
    return lines.join("\n")
  } finally { await task.destroy() }
}

plugin.provide("text:pdf", pdfText)
