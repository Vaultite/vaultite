export function range(input: string, count: number) {
  const pages: number[] = []
  for (const word of input.split(",")) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(word.trim())
    if (!m) return []
    const start = +m[1], end = +(m[2] ?? start)
    if (Math.min(start, end) < 1 || Math.max(start, end) > count || pages.length + Math.abs(end - start) >= 10000) return []
    for (let i = start; ; i += Math.sign(end - start)) {
      pages.push(i)
      if (i === end) break
    }
  }
  return pages
}

export const pageSpec = (sub = "") => new URLSearchParams(sub).get("page") || "1"

export function cleanLines(text: string) {
  return text.replace(/(\p{L})-\s*\n\s*(?=\p{Ll})/gu, "$1").replace(/\s+/g, " ").trim()
}

export type Box = { x: number; y: number; w: number; h: number }

export function rotateBox(box: Box, degrees: number): Box {
  let { x, y, w, h } = box
  for (let n = (degrees % 360 + 360) % 360; n > 0; n -= 90) {
    const left = Math.max(0, 1 - y - h)
    y = x
    x = left
    const width = w
    w = h
    h = width
  }
  return { x, y, w, h }
}
