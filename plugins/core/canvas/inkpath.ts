import { getStroke } from "perfect-freehand"
import type { InkPt } from "./ink.ts"

const n = (v: number) => String(Math.round(v * 100) / 100)

type Bend = { from: InkPt; c1: InkPt; c2: InkPt; to: InkPt }

function bends(pts: InkPt[]): Bend[] {
  const lean = pts.map((q, i) => {
    const a = pts[i - 1], b = pts[i + 1]
    if (!a || !b) return { x: 0, y: 0 }
    const la = Math.hypot(q.x - a.x, q.y - a.y) || 1, lb = Math.hypot(b.x - q.x, b.y - q.y) || 1
    const ux = (q.x - a.x) / la, uy = (q.y - a.y) / la, vx = (b.x - q.x) / lb, vy = (b.y - q.y) / lb
    const smooth = Math.max(0, Math.min(1, (ux * vx + uy * vy + 0.2) / 0.9)), l = Math.hypot(ux + vx, uy + vy) || 1
    const shorter = Math.min(la, lb), reach = smooth * shorter / 3 / l
    return { x: (ux + vx) * reach, y: (uy + vy) * reach }
  })
  return pts.slice(1).map((to, i) => {
    const from = pts[i]
    return { from, c1: { x: from.x + lean[i].x, y: from.y + lean[i].y }, c2: { x: to.x - lean[i + 1].x, y: to.y - lean[i + 1].y }, to }
  })
}

function sampled(pts: InkPt[], step: number): [number, number, number][] {
  const out: [number, number, number][] = [[pts[0].x, pts[0].y, pts[0].p ?? 0.5]]
  for (const { from, c1, c2, to } of bends(pts)) {
    const many = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / step)), p0 = from.p ?? 0.5, p1 = to.p ?? 0.5
    for (let i = 1; i <= many; i++) {
      const t = i / many, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t
      out.push([a * from.x + b * c1.x + c * c2.x + d * to.x, a * from.y + b * c1.y + c * c2.y + d * to.y, p0 + (p1 - p0) * t])
    }
  }
  return out
}

function outline(pts: InkPt[], size: number) {
  const o = getStroke(sampled(pts, Math.max(1.5, size / 2)), { size, thinning: 0.5, smoothing: 0.5, streamline: 0, simulatePressure: false, last: true })
  if (o.length < 3) return ""
  const d = o.map(([x, y], i) => { const [x1, y1] = o[(i + 1) % o.length]; return `${n(x)} ${n(y)} ${n((x + x1) / 2)} ${n((y + y1) / 2)}` })
  return `M${n(o[0][0])} ${n(o[0][1])}Q${d.join(" ")}Z`
}

function line(pts: InkPt[]) {
  const [first] = pts, start = `M${n(first.x)} ${n(first.y)}`
  if (pts.length < 2) return `${start}h0.01`
  return `${start}C${bends(pts).map(({ c1, c2, to }) => `${n(c1.x)} ${n(c1.y)} ${n(c2.x)} ${n(c2.y)} ${n(to.x)} ${n(to.y)}`).join(" ")}`
}

export function inkPath(pts: InkPt[], size: number) {
  const filled = pts.length > 1 && pts.every((q) => q.p !== undefined)
  return { d: filled ? outline(pts, size) : line(pts), filled }
}
