import { newId, previewSize, type CanvasDoc, type CanvasEdge, type CanvasNode } from "./codec.ts"
import { isUrl } from "./edit.ts"
import { overlaps, type Box } from "./geometry.ts"

const LEAST_FOR_A_PAGE = { width: 320, height: 240 }
export const PAGE = { width: 800, height: 600 }, PREVIEW = { width: 400, height: 120 }
const GAP = 80

const room = (n: CanvasNode) => n.width >= LEAST_FOR_A_PAGE.width && n.height >= LEAST_FOR_A_PAGE.height
export const holdsPage = (n: CanvasNode) => n.type === "link" && isUrl(String(n.url ?? "")) && room(n) && n.vaultitePreview !== true

const expanded = ({ width, height }: Pick<CanvasNode, "width" | "height">) => ({ width: Math.max(width, PAGE.width), height: Math.max(height, PAGE.height) })

export function pagePatch(n: CanvasNode) {
  const { width, height } = n
  return room(n) ? { width, height, vaultitePreview: undefined }
    : { ...expanded(n), vaultitePreview: undefined, vaultitePreviewSize: { width, height } }
}

export function previewPatch(n: CanvasNode) {
  const size = previewSize(n)
  const preview = { vaultitePreview: true, vaultitePreviewSize: undefined }
  if (!size) return preview
  const page = expanded(size)
  return n.width === page.width && n.height === page.height ? { ...preview, ...size } : preview
}

function besideBox(nodes: CanvasNode[], n: Box, { width, height }: { width: number; height: number }): Box {
  const others = nodes.filter((o) => ["text", "file", "link"].includes(o.type)), at = { x: n.x + n.width + GAP, y: n.y, width, height }
  for (;;) {
    const hit = others.find((o) => overlaps(o, { x0: at.x, y0: at.y, x1: at.x + width, y1: at.y + height }))
    if (!hit) return at
    at.y = hit.y + hit.height + GAP / 2
  }
}

export type New = { type: "link" | "file"; width: number; height: number; url?: string; container?: string; file?: string; subpath?: string }
export function openedBeside(doc: CanvasDoc, from: CanvasNode, card: New) {
  const taken = new Set([...doc.nodes, ...doc.edges].map((x) => x.id)), id = newId(taken)
  const node: CanvasNode = { ...card, id, ...besideBox(doc.nodes, from, card) }
  const edge: CanvasEdge = { id: newId(taken.add(id)), fromNode: from.id, fromSide: "right", toNode: id, toSide: "left" }
  const next: CanvasDoc = { ...doc, nodes: [...doc.nodes, node], edges: [...doc.edges, edge] }
  return { id, doc: next }
}

export const containerOf = (n: CanvasNode) => (n.container === undefined ? undefined : String(n.container))
