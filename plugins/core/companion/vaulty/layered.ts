import { type Skin, type Vec, FACET_IDS, FACET_SHADE, FACETS, GRID, GRID_X, GRID_Y, CELL_S, OUTLINE_PTS, gridFace, inPoly, lightOf, rotate, shade } from "./gem.ts"
import type { Pose } from "./smooth.ts"
import { outline, overlay, setPx, sparkle } from "./pixels.ts"

const N = GRID, D = 8, HALF = [0, 1.5, 2.5, 3.5, 4]
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]]

function cells(): (number | null)[][] {
  const g = Array.from({ length: N }, (_, j) => Array.from({ length: N }, (_, i) => {
    const x = (i + 0.5 - GRID_X) / CELL_S, y = (j + 0.5 - GRID_Y) / CELL_S
    return inPoly(x, y, OUTLINE_PTS) ? FACET_SHADE[FACET_IDS.find((id) => inPoly(x, y, FACETS[id])) ?? "ctr"] : null
  }))
  for (let pass = 0; pass < 2; pass++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (g[j][i] !== null && SIDES.filter(([a, b]) => (g[j + b]?.[i + a] ?? null) !== null).length <= 1) g[j][i] = null
  }
  return g
}

function model() {
  const g = cells(), dist = g.map((r) => r.map((v): number => (v === null ? 0 : 99)))
  for (let it = 0; it < 6; it++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (dist[j][i]) dist[j][i] = Math.min(dist[j][i], Math.min(...SIDES.map(([a, b]) => dist[j + b]?.[i + a] ?? 0)) + 1)
  }
  const occ = new Uint8Array(N * N * D), front = g.map((r) => r.map(() => -1))
  let x0 = N, x1 = 0, y0 = N, y1 = 0
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (!dist[j][i]) continue
    x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j)
    for (let k = 0; k < D; k++) if (Math.abs(k + 0.5 - D / 2) <= HALF[Math.min(dist[j][i], 4)]) { occ[(k * N + j) * N + i] = 1; front[j][i] = k }
  }
  return { g, occ, front, cx: (x0 + x1 + 1) / 2, cy: (y0 + y1 + 1) / 2, bottom: -(y1 + 1 - y0) / 2 }
}
const M = model()
const has = (i: number, j: number, k: number) => i >= 0 && j >= 0 && k >= 0 && i < N && j < N && k < D && M.occ[(k * N + j) * N + i] === 1

const normals = new Map<number, Vec>()
function normalOf(i: number, j: number, k: number): Vec {
  const id = (k * N + j) * N + i
  let n = normals.get(id)
  if (n) return n
  let x = 0, y = 0, z = 0
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) if ((a || b || c) && !has(i + a, j + b, k + c)) { x += a; y -= b; z += c }
  const l = Math.hypot(x, y, z)
  n = l ? [x / l, y / l, z / l] : [0, 1, 0]
  normals.set(id, n)
  return n
}

export type Box = { w: number; r: number; cy: number }
export const LAYERED_TINY: Box = { w: 22, r: 1, cy: 11 }
export const LAYERED_BIG: Box = { w: 36, r: 1, cy: 19 }

function hit(x: number, y: number, o: Pose, trig: number[]): [number, number, number] | null {
  const [cp, sp, ca, sa] = trig
  for (let t = 14; t > -14; t -= 0.08) {
    let yy = y * cp + t * sp, z = t * cp - y * sp
    const xx = (x * ca - z * sa) / o.sx
    z = (x * sa + z * ca) / o.sx
    yy = M.bottom + (yy - M.bottom) / o.sy
    const i = Math.floor(xx + M.cx), j = Math.floor(M.cy - yy), k = Math.floor(z + D / 2)
    if (has(i, j, k)) return [i, j, k]
  }
  return null
}

export function renderLayered(skin: Skin, o: Pose, b: Box): ImageData {
  const img = new ImageData(b.w, b.w), p = (o.pitch * Math.PI) / 180, a = (o.yaw * Math.PI) / 180
  const trig = [Math.cos(p), Math.sin(p), Math.cos(a), Math.sin(a)], rest = lightOf(rotate([0, 0, 1], { yaw: 0, pitch: o.pitch }))
  const lift = Math.round(o.ty * 15 * b.r), off = (((M.cy - b.cy - (D / 2) * Math.tan(p)) % 1) + 1) % 1, offx = -(((M.cx % 1) + 1) % 1)
  const face = gridFace(o.face, skin)
  for (let py = 0; py < b.w; py++) for (let px = 0; px < b.w; px++) {
    const v = hit((px + 0.5 - b.w / 2 + offx) / b.r, ((b.cy + off - lift - py - 0.5) * trig[0]) / b.r, o, trig)
    if (!v) continue
    const [i, j, k] = v, eye = k === M.front[j][i] ? face.get(`${i},${j}`) : undefined
    setPx(img, px, py, eye ?? shade(skin, M.g[j][i] ?? 3, rotate(normalOf(i, j, k), o), rest, 2.5))
  }
  outline(img, skin.outline)
  if (o.spark) overlay(img, [[-8, 7.5], [8, 9.5]].flatMap(([x, y]) => sparkle(Math.round(b.w / 2 + x * b.r), Math.round(b.cy - lift - y * b.r), 1, skin)), skin.outline)
  return img
}
