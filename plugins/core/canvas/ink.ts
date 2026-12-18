// Strokes are nodes in memory, but a key of their own in the file: Obsidian deletes nodes whose type it doesn't know.
import { isObj, type CanvasDoc, type CanvasNode } from "./codec.ts"
import type { Pt } from "./geometry.ts"

export type InkPt = Pt & { p?: number }
export type Pen = { size: number; color?: string; tool?: "highlighter" }
export type Ink = CanvasNode & Pen & { type: typeof INK; points: string; pressure?: string }

const INK = "vaultite:ink"

type Rect = { x0: number; y0: number; x1: number; y1: number }

const KEY = "vaultiteDrawing", FIRM = 1.5, EPS = 1e-6
const tenth = (v: number) => Math.round(v * 10) / 10
export const isInk = (n: CanvasNode): n is Ink => n.type === INK && "points" in n

export function pointsOf({ points, pressure }: Pick<Ink, "points" | "pressure">): InkPt[] {
  const firm = pressure?.trim() ? pressure.trim().split(/\s+/).map(Number) : []
  return points.trim().split(/\s+/).flatMap((pair, i) => {
    const [x, y] = pair.split(",").map(Number)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return []
    return Number.isFinite(firm[i]) ? { x, y, p: Math.max(0, Math.min(1, firm[i] / 100)) } : { x, y }
  })
}
const firmness = (pts: InkPt[]) => { const all = pts.flatMap((q) => (q.p === undefined ? [] : Math.round(q.p * 100))); return all.length === pts.length ? all.join(" ") : undefined }

function around(pts: Pt[], pad: number): Rect {
  const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  for (const { x, y } of pts) { r.x0 = Math.min(r.x0, x); r.y0 = Math.min(r.y0, y); r.x1 = Math.max(r.x1, x); r.y1 = Math.max(r.y1, y) }
  return { x0: Math.floor(r.x0 - pad + EPS), y0: Math.floor(r.y0 - pad + EPS), x1: Math.ceil(r.x1 + pad - EPS), y1: Math.ceil(r.y1 + pad - EPS) }
}

export function inkThrough(id: string, pts: InkPt[], pen: Pen): Ink {
  const exact = pts.map((q) => ({ ...q, x: tenth(q.x), y: tenth(q.y) }))
  const pressure = firmness(exact), b = around(exact, pen.size / 2 * (pressure ? FIRM : 1))
  const ink: Ink = { id, type: INK, x: b.x0, y: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0, ...pen, points: exact.map((q) => `${tenth(q.x - b.x0)},${tenth(q.y - b.y0)}`).join(" ") }
  if (pressure) ink.pressure = pressure
  return ink
}

export function withInk(doc: CanvasDoc): CanvasDoc {
  const list = doc[KEY]
  if (!Array.isArray(list)) return doc
  const taken = new Set(doc.nodes.map((n) => n.id)), strokes: Ink[] = [], others: unknown[] = []
  for (const one of list) {
    const raw = isObj(one) ? one : {}, id = String(raw.id ?? ""), x = Number(raw.x) || 0, y = Number(raw.y) || 0, wide = Number(raw.size)
    const pts = pointsOf({ points: String(raw.points ?? ""), pressure: String(raw.pressure ?? "") }).map((q) => ({ ...q, x: q.x + x, y: q.y + y }))
    if (!id || taken.has(id) || !pts.length) { others.push(one); continue }
    taken.add(id)
    strokes.push({ ...raw, ...inkThrough(id, pts, { size: wide > 0 ? Math.min(wide, 200) : 4 }) })
  }
  return { ...doc, nodes: [...doc.nodes, ...strokes], [KEY]: others }
}

export function inkApart(doc: CanvasDoc): CanvasDoc {
  const strokes = doc.nodes.filter(isInk), kept = doc[KEY]
  if (!strokes.length && !Array.isArray(kept)) return doc
  const list = [...(Array.isArray(kept) ? kept : []), ...strokes.map(({ type: _t, width: _w, height: _h, ...s }) => ({ ...s, x: Math.round(s.x), y: Math.round(s.y) }))]
  const out: CanvasDoc = { ...doc, nodes: doc.nodes.filter((n) => !isInk(n)), [KEY]: list }
  if (!list.length) delete out[KEY]
  return out
}

export function simplify(pts: InkPt[], tol: number, width = 0): InkPt[] {
  const keep = new Set([0, pts.length - 1]), todo = [[0, pts.length - 1]]
  const off = (q: InkPt, a: InkPt, b: InkPt) => {
    const t = along(q, a, b), p = (a.p ?? 0) + ((b.p ?? 0) - (a.p ?? 0)) * t
    return Math.hypot(q.x - a.x - (b.x - a.x) * t, q.y - a.y - (b.y - a.y) * t, ((q.p ?? 0) - p) * width / 2)
  }
  for (let span = todo.pop(); span; span = todo.pop()) {
    const [from, to] = span
    let far = 0, at = -1
    for (let i = from + 1; i < to; i++) { const d = off(pts[i], pts[from], pts[to]); if (d > far) { far = d; at = i } }
    if (far > tol) { keep.add(at); todo.push([from, at], [at, to]) }
  }
  return pts.filter((_, i) => keep.has(i))
}

function along(q: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy
  return l ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l)) : 0
}
const toLine = (q: Pt, a: Pt, b: Pt) => { const t = along(q, a, b); return Math.hypot(q.x - a.x - (b.x - a.x) * t, q.y - a.y - (b.y - a.y) * t) }
const turn = (a: Pt, b: Pt, c: Pt) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))
const crosses = (a: Pt, b: Pt, c: Pt, d: Pt) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0

const lines = new WeakMap<Ink, [Pt, Pt][]>()
function linesOf(s: Ink) {
  let out = lines.get(s)
  if (!out) {
    const pts = pointsOf(s).map((q) => ({ x: q.x + s.x, y: q.y + s.y }))
    lines.set(s, out = pts.length > 1 ? pts.slice(1).map((q, i) => [pts[i], q]) : [[pts[0], pts[0]]])
  }
  return out
}

export function inkNear(s: Ink, a: Pt, b: Pt, reach: number): boolean {
  if (Math.max(a.x, b.x) < s.x - reach || Math.min(a.x, b.x) > s.x + s.width + reach || Math.max(a.y, b.y) < s.y - reach || Math.min(a.y, b.y) > s.y + s.height + reach) return false
  const r = reach + s.size / 2
  return linesOf(s).some(([c, d]) => Math.min(toLine(a, c, d), toLine(b, c, d), toLine(c, a, b), toLine(d, a, b)) <= r || crosses(a, b, c, d))
}

export function inkIn(s: Ink, r: Rect): boolean {
  const has = (q: Pt) => q.x >= r.x0 && q.x <= r.x1 && q.y >= r.y0 && q.y <= r.y1
  const corners = [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }]
  return linesOf(s).some(([a, b]) => has(a) || has(b) || corners.some((c, i) => crosses(a, b, c, corners[(i + 1) % 4])))
}

export function inkSummary(strokes: Ink[]): string {
  const marks = strokes.filter((s) => s.tool === "highlighter").length
  return `- Drawing: ${strokes.length} ${strokes.length === 1 ? "stroke" : "strokes"}${marks ? ` (${marks} highlighter)` : ""}`
}
