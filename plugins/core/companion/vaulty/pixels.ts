import { type Skin, SPARK_CORE, OOPS_MARK } from "./gem.ts"

const rgbs = new Map<string, [number, number, number]>()
export function rgb(hex: string): [number, number, number] {
  let c = rgbs.get(hex)
  if (!c) { c = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]; rgbs.set(hex, c) }
  return c
}

export function setPx(img: ImageData, x: number, y: number, hex: string) {
  x = Math.round(x); y = Math.round(y)
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return
  const o = (y * img.width + x) * 4, c = rgb(hex)
  img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255
}

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]]
export function outline(img: ImageData, hex: string) {
  const { width: w, height: h, data: d } = img, empty = (x: number, y: number) => d[(y * w + x) * 4 + 3] === 0
  const edge: number[] = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (empty(x, y) && SIDES.some(([a, b]) => x + a >= 0 && y + b >= 0 && x + a < w && y + b < h && !empty(x + a, y + b))) edge.push(x, y)
  }
  for (let i = 0; i < edge.length; i += 2) setPx(img, edge[i], edge[i + 1], hex)
}

export function overlay(img: ImageData, cells: [number, number, string][], line: string) {
  if (!cells.length) return
  const top = new ImageData(img.width, img.height)
  for (const [x, y, c] of cells) setPx(top, x, y, c)
  outline(top, line)
  for (let o = 0; o < top.data.length; o += 4) if (top.data[o + 3]) for (let k = 0; k < 4; k++) img.data[o + k] = top.data[o + k]
}

export function sparkle(cx: number, cy: number, t: number, skin: Skin): [number, number, string][] {
  const out: [number, number, string][] = []
  for (let a = -2 * t; a < 3 * t; a++) for (let b = 0; b < t; b++) { out.push([cx + a, cy + b, skin.spark], [cx + b, cy + a, skin.spark]) }
  for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) out.push([cx + a, cy + b, SPARK_CORE])
  return out
}

export function moodMarks(mood: string, w: number, skin: Skin): [number, number, string][] {
  const accent = skin.scan ? skin.eye : SPARK_CORE
  if (mood === "thinking") return [[w - 8, 4, accent], [w - 5, 3, accent], [w - 2, 2, accent]]
  if (mood === "oops") return [[w - 4, 1, OOPS_MARK], [w - 4, 2, OOPS_MARK], [w - 4, 3, OOPS_MARK], [w - 4, 4, OOPS_MARK], [w - 4, 6, OOPS_MARK]]
  if (mood === "happy") return [...sparkle(w - 5, 4, 1, skin).filter(([x, y]) => Math.abs(x - (w - 5)) + Math.abs(y - 4) <= 1), ...sparkle(3, 5, 1, skin).filter(([x, y]) => Math.abs(x - 3) + Math.abs(y - 5) <= 1)]
  return []
}

export function scanlines(img: ImageData) {
  const { width: w, height: h, data: d } = img
  for (let y = 1; y < h; y += 2) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4
    if (d[o + 3]) { d[o] *= 0.78; d[o + 1] *= 0.86; d[o + 2] *= 0.82 }
  }
}
