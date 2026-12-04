import { type Face, type Pt, type Skin, type Vec, CELL_S, FACET_IDS, FACET_SHADE, FACETS, GRID_X, GRID_Y, OUTLINE_PTS, faceAt, gridFace, lightOf, rotate, shade } from "./gem.ts"
import { outline, overlay, rgb, sparkle } from "./pixels.ts"

type Corner = { p: Vec; uv: Pt }
type Facet = { front: boolean; base: number; n: Vec; rest: Vec; tris: [Corner, Corner, Corner][] }
const RIM_Z = 34, FRONT_Z = 72, BOTTOM = 255.5 - 413
const rim = new Set(OUTLINE_PTS.map((p) => p.join()))
const at3 = (p: Pt, side: number): Vec => [p[0] - 256, 255.5 - p[1], side * (rim.has(p.join()) ? RIM_Z : FRONT_Z)]

function newell(ps: Vec[]): Vec {
  const n: Vec = [0, 0, 0]
  ps.forEach((a, i) => {
    const b = ps[(i + 1) % ps.length]
    n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1])
  })
  const l = Math.hypot(...n)
  return [n[0] / l, n[1] / l, n[2] / l]
}
const mean = (ps: Vec[]): Vec => ps.reduce<Vec>((s, p) => [s[0] + p[0] / ps.length, s[1] + p[1] / ps.length, s[2] + p[2] / ps.length], [0, 0, 0])

function fan(ps: Corner[]): [Corner, Corner, Corner][] {
  const uv = mean(ps.map((x): Vec => [x.uv[0], x.uv[1], 0]))
  const c: Corner = { p: mean(ps.map((x) => x.p)), uv: [uv[0], uv[1]] }
  return ps.map((x, i) => [c, x, ps[(i + 1) % ps.length]])
}

function mesh(): Facet[] {
  const out: Facet[] = []
  for (const id of FACET_IDS) for (const side of [1, -1]) {
    const ps = FACETS[id].map((uv) => ({ p: at3(uv, side), uv }))
    let n = newell(ps.map((x) => x.p))
    if (n[2] * side < 0) n = [-n[0], -n[1], -n[2]]
    out.push({ front: side > 0, base: FACET_SHADE[id] + (side > 0 ? 0 : 1), n, rest: [n[0], n[1], Math.abs(n[2])], tris: fan(ps) })
  }
  OUTLINE_PTS.forEach((a, i) => {
    const b = OUTLINE_PTS[(i + 1) % OUTLINE_PTS.length], ps = [at3(a, 1), at3(b, 1), at3(b, -1), at3(a, -1)], c = mean(ps)
    let n = newell(ps)
    if (n[0] * c[0] + n[1] * c[1] < 0) n = [-n[0], -n[1], -n[2]]
    const k = (p: Vec): Corner => ({ p, uv: a })
    out.push({ front: false, base: 4, n, rest: [0, 0, 1], tris: [[k(ps[0]), k(ps[1]), k(ps[2])], [k(ps[0]), k(ps[2]), k(ps[3])]] })
  })
  return out
}
const MESH = mesh()

export type Pose = { yaw: number; pitch: number; ty: number; sx: number; sy: number; face: Face; spark?: boolean }
export type Canvas = { w: number; u: number; cy: number }
export const TINY: Canvas = { w: 22, u: CELL_S, cy: 11.5 }
export const BIG: Canvas = { w: 72, u: 2 * CELL_S, cy: 38 }

type Px = [number, number, number, number, number]
function raster(img: ImageData, z: Float32Array, [a, b, c]: Px[], colour: (u: number, v: number) => string) {
  const w = img.width, area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  if (Math.abs(area) < 1e-9) return
  const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0], c[0])))
  const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(img.height - 1, Math.ceil(Math.max(a[1], b[1], c[1])))
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5, py = y + 0.5
    const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area, w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area, w2 = 1 - w0 - w1
    if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue
    const depth = w0 * a[2] + w1 * b[2] + w2 * c[2], i = y * w + x
    if (depth <= z[i]) continue
    z[i] = depth
    const col = rgb(colour(w0 * a[3] + w1 * b[3] + w2 * c[3], w0 * a[4] + w1 * b[4] + w2 * c[4]))
    img.data.set([col[0], col[1], col[2], 255], i * 4)
  }
}

function faceColour(skin: Skin, face: Face, u: number) {
  if (u > CELL_S * 1.01) return (x: number, y: number) => faceAt(face, x * CELL_S + GRID_X, y * CELL_S + GRID_Y, skin)
  const cells = gridFace(face, skin)
  return (x: number, y: number) => cells.get(`${Math.floor(x * CELL_S + GRID_X)},${Math.floor(y * CELL_S + GRID_Y)}`) ?? null
}

export function renderSmooth(skin: Skin, o: Pose, c: Canvas): ImageData {
  const img = new ImageData(c.w, c.w), z = new Float32Array(c.w * c.w).fill(-1e9), lift = o.ty * 315
  const proj = ({ p, uv }: Corner): Px => {
    const [x, y, zz] = rotate([p[0] * o.sx, BOTTOM + (p[1] - BOTTOM) * o.sy, p[2] * o.sx], o)
    return [c.w / 2 + x * c.u, c.cy - (y + lift) * c.u, zz, uv[0], uv[1]]
  }
  const eyes = faceColour(skin, o.face, c.u)
  for (const f of MESH) {
    const n = rotate(f.n, o)
    if (n[2] <= 1e-4) continue
    const col = shade(skin, f.base, n, lightOf(rotate(f.rest, { yaw: 0, pitch: o.pitch })))
    const paint = f.front ? (x: number, y: number) => eyes(x, y) ?? col : () => col
    for (const t of f.tris) raster(img, z, [proj(t[0]), proj(t[1]), proj(t[2])], paint)
  }
  outline(img, skin.outline)
  if (o.spark) {
    const t = Math.max(1, Math.round((174 * c.u) / 20)), cx = c.w / 2, cy = c.cy - lift * c.u
    overlay(img, [[-1.35, 0.75], [1.3, 1.0]].flatMap(([x, y]) => sparkle(Math.round(cx + x * 174 * c.u - t / 2), Math.round(cy - y * 157 * c.u - t / 2), t, skin)), skin.outline)
  }
  return img
}
