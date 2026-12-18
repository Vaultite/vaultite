// Copies are JSON Canvas text, so Obsidian pastes them too.
import { inside, newId, parseCanvas, type CanvasDoc, type CanvasEdge } from "./codec.ts"

const taken = (doc: CanvasDoc) => new Set([...doc.nodes.map((n) => n.id), ...doc.edges.map((e) => e.id)])
export const isUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim())

export function withContents(doc: CanvasDoc, ids: Set<string>): Set<string> {
  const out = new Set(ids)
  for (const g of doc.nodes) if (g.type === "group" && ids.has(g.id)) for (const n of doc.nodes) if (inside(n, g)) out.add(n.id)
  return out
}

export function slice(doc: CanvasDoc, ids: Set<string>): CanvasDoc {
  return { nodes: doc.nodes.filter((n) => ids.has(n.id)), edges: doc.edges.filter((e) => ids.has(e.fromNode) && ids.has(e.toNode)) }
}

export const copyText = (part: CanvasDoc) => JSON.stringify({ nodes: part.nodes, edges: part.edges }, null, "\t")

export function pastedCanvas(text: string): CanvasDoc | null {
  const t = text.trim()
  if (!t.startsWith("{")) return null
  try {
    const { nodes, edges } = parseCanvas(t)
    return nodes.length ? { nodes, edges } : null
  } catch { return null }
}

export function insert(doc: CanvasDoc, part: CanvasDoc, dx: number, dy: number): { doc: CanvasDoc; ids: Set<string> } {
  const used = taken(doc)
  const map = new Map<string, string>()
  for (const n of part.nodes) { const id = newId(used); used.add(id); map.set(n.id, id) }
  const nodes = part.nodes.map((n) => ({ ...n, id: map.get(n.id)!, x: Math.round((Number(n.x) || 0) + dx), y: Math.round((Number(n.y) || 0) + dy),
    width: Number(n.width) || 250, height: Number(n.height) || 60 }))
  const edges = part.edges.filter((e) => map.has(e.fromNode) && map.has(e.toNode)).map((e) => {
    const id = newId(used); used.add(id)
    return { ...e, id, fromNode: map.get(e.fromNode)!, toNode: map.get(e.toNode)! }
  })
  const groups = nodes.filter((n) => n.type === "group"), cards = nodes.filter((n) => n.type !== "group")
  return { doc: { ...doc, nodes: [...groups, ...doc.nodes, ...cards], edges: [...doc.edges, ...edges] }, ids: new Set(nodes.map((n) => n.id)) }
}

export function duplicate(doc: CanvasDoc, ids: Set<string>, dx = 30, dy = 30) {
  return insert(doc, slice(doc, withContents(doc, ids)), dx, dy)
}

export function remove(doc: CanvasDoc, ids: Set<string>): CanvasDoc {
  return { ...doc, nodes: doc.nodes.filter((n) => !ids.has(n.id)), edges: doc.edges.filter((e) => !ids.has(e.fromNode) && !ids.has(e.toNode)) }
}

export function ungroup(doc: CanvasDoc, ids: Set<string>): CanvasDoc {
  const gone = new Set(doc.nodes.filter((n) => ids.has(n.id) && n.type === "group").map((n) => n.id))
  return remove(doc, gone)
}

export type Align = "left" | "center" | "right" | "top" | "middle" | "bottom"
export function align(doc: CanvasDoc, ids: Set<string>, how: Align): CanvasDoc {
  const sel = doc.nodes.filter((n) => ids.has(n.id))
  if (sel.length < 2) return doc
  const x0 = Math.min(...sel.map((n) => n.x)), x1 = Math.max(...sel.map((n) => n.x + n.width))
  const y0 = Math.min(...sel.map((n) => n.y)), y1 = Math.max(...sel.map((n) => n.y + n.height))
  const shift = new Map<string, { dx: number; dy: number }>()
  for (const n of sel) {
    const x = how === "left" ? x0 : how === "right" ? x1 - n.width : how === "center" ? (x0 + x1) / 2 - n.width / 2 : n.x
    const y = how === "top" ? y0 : how === "bottom" ? y1 - n.height : how === "middle" ? (y0 + y1) / 2 - n.height / 2 : n.y
    const d = { dx: Math.round(x - n.x), dy: Math.round(y - n.y) }
    shift.set(n.id, d)
    if (n.type === "group") for (const m of doc.nodes) if (!ids.has(m.id) && inside(m, n)) shift.set(m.id, d)
  }
  return { ...doc, nodes: doc.nodes.map((n) => { const d = shift.get(n.id); return d ? { ...n, x: n.x + d.dx, y: n.y + d.dy } : n }) }
}

export type Direction = "none" | "forward" | "both"
export const directionOf = (e: CanvasEdge): Direction => {
  const from = (e.fromEnd ?? "none") === "arrow", to = (e.toEnd ?? "arrow") === "arrow"
  return from && to ? "both" : !from && !to ? "none" : "forward"
}
// Obsidian writes only the heads that aren't the default.
export function setDirection(e: CanvasEdge, d: Direction): CanvasEdge {
  const y = { ...e }
  delete y.fromEnd; delete y.toEnd
  if (d === "both") y.fromEnd = "arrow"
  if (d === "none") y.toEnd = "none"
  return y
}
export function reverse(e: CanvasEdge): CanvasEdge {
  const y: CanvasEdge = { ...e, fromNode: e.toNode, toNode: e.fromNode }
  delete y.fromSide; delete y.toSide
  if (e.toSide) y.fromSide = e.toSide
  if (e.fromSide) y.toSide = e.fromSide
  return y
}

export function nameFromText(text: string): string {
  const line = text.split("\n").map((l) => l.trim()).find(Boolean) ?? ""
  const plain = line.replace(/^#{1,6}\s+/, "").replace(/^[-*+]\s+(\[.\]\s+)?/, "")
    .replace(/\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (_, t: string, a?: string) => a || t)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`~=]/g, "")
    .replace(/[:/\\?*"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim()
  const cut = plain.length > 60 ? plain.slice(0, 60).replace(/\s+\S*$/, "") : plain
  return cut.replace(/^\.+/, "").trim() || "Untitled"
}

export function arrange(doc: CanvasDoc, ids: Set<string>, layout: "row" | "column"): CanvasDoc {
  const cards = doc.nodes.filter(n => ids.has(n.id))
  if (cards.length < 2 || cards.some(n => n.type === "group")) return doc
  const row = layout === "row"
  cards.sort((a, b) => row ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x)
  let x = Math.min(...cards.map(n => n.x)), y = Math.min(...cards.map(n => n.y))
  const moved = new Map(cards.map(n => {
    const next = { ...n, x, y }
    if (row) x += n.width + 60
    else y += n.height + 60
    return [n.id, next]
  }))
  return { ...doc, nodes: doc.nodes.map(n => moved.get(n.id) ?? n) }
}

const PAD = 20
export function enlarge(doc: CanvasDoc, id: string, size: { width: number; height: number }): CanvasDoc {
  const card = doc.nodes.find((n) => n.id === id)
  if (!card) return doc
  const big = { ...card, ...size }, x = big.x + big.width + PAD, y = big.y + big.height + PAD
  return { ...doc, nodes: doc.nodes.map((n) => {
    if (n.id === id) return big
    if (n.type !== "group" || !inside(card, n)) return n
    return inside(big, n) ? n : { ...n, width: Math.max(n.width, x - n.x), height: Math.max(n.height, y - n.y) }
  }) }
}
