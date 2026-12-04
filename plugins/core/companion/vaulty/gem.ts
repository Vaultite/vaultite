
export type Pt = readonly [number, number]
export type Vec = [number, number, number]
export type Face = "awake" | "half" | "closed" | "up" | "wide" | "happy"
export type Mood = "idle" | "thinking" | "happy" | "oops"
export const MOOD_FACE: Record<Mood, Face> = { idle: "awake", thinking: "up", happy: "happy", oops: "wide" }

export const FACETS = {
  tl: [[95, 150], [150, 98], [218, 103], [207, 140], [108, 165]],
  top: [[218, 103], [378, 123], [422, 180], [330, 245], [237, 166], [207, 140]],
  left: [[82, 175], [95, 150], [108, 165], [130, 262], [152, 352], [97, 350]],
  ctr: [[108, 165], [207, 140], [237, 166], [330, 245], [318, 328], [152, 352], [130, 262]],
  right: [[422, 180], [430, 226], [390, 327], [318, 328], [330, 245]],
  bd: [[152, 352], [318, 328], [178, 413]],
  bot: [[318, 328], [390, 327], [349, 363], [178, 413]],
  bl: [[97, 350], [152, 352], [178, 413], [110, 382]],
} satisfies Record<string, Pt[]>
export type FacetId = keyof typeof FACETS
export const FACET_IDS: FacetId[] = ["tl", "top", "left", "ctr", "right", "bd", "bot", "bl"]
export const OUTLINE_PTS: Pt[] = [[82, 175], [95, 150], [150, 98], [218, 103], [378, 123], [422, 180], [430, 226], [390, 327], [349, 363], [178, 413], [110, 382], [97, 350]]
export const FACET_SHADE: Record<FacetId, number> = { tl: 1, left: 2, top: 3, ctr: 3, bl: 4, right: 5, bot: 5, bd: 6 }

export type Skin = { ramp: string[]; eye: string; shine: string; outline: string; scan?: boolean; spark: string }
const TEAL = ["#e4fbf6", "#b5f2e8", "#7fe7d8", "#3fcfbc", "#2fb8a6", "#23998b", "#1a7d71", "#14625a", "#0f4b45"]
export const SKINS: Record<"vaulty" | "layered" | "terminal" | "holo", Skin> = {
  vaulty: { ramp: TEAL, eye: "#0b1a1f", shine: "#ffffff", outline: "#061014", spark: "#b5f2e8" },
  layered: { ramp: TEAL, eye: "#0b1a1f", shine: "#ffffff", outline: "#061014", spark: "#b5f2e8" },
  terminal: { ramp: ["#6a7898", "#525f7d", "#414b65", "#353d53", "#2b3245", "#232939", "#1c212e", "#161a24", "#11141c"], eye: "#7dffb4", shine: "#d9ffe9", outline: "#05070a", scan: true, spark: "#7dffb4" },
  holo: { ramp: ["#fff3fc", "#ffd3f1", "#e9b8ff", "#bfa8ff", "#93b9ff", "#72d5f2", "#4f9fdc", "#3c6fb3", "#2d4c84"], eye: "#0b1a1f", shine: "#ffffff", outline: "#0b0d1c", spark: "#ffd3f1" },
}
export type Drawn = keyof typeof SKINS
export const SPARK_CORE = "#ffffff", OOPS_MARK = "#ffd76a"

export function inPoly(x: number, y: number, p: readonly Pt[]) {
  let c = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

export const GRID = 28, CELL_S = 16 / 348
export const GRID_X = (GRID - 348 * CELL_S) / 2 - 82 * CELL_S, GRID_Y = (GRID - 315 * CELL_S) / 2 - 98 * CELL_S + 0.5

const SHIFT: Partial<Record<Face, [number, number]>> = { up: [1, -1], wide: [0, -1] }
const ROWS: Partial<Record<Face, [number, number]>> = { closed: [2.1, 2.8], half: [1.2, 3] }
function eyeCell(face: Face, a0: number, b0: number, skin: Skin): string | null {
  const [dx, dy] = SHIFT[face] ?? [0, 0], a = a0 - dx, b = b0 - dy
  if (face === "happy") return Math.min(segment(a, b, 0.05, 2.2, 1, 1.1), segment(a, b, 1, 1.1, 1.95, 2.2)) < 0.4 ? skin.eye : null
  const [lo, hi] = ROWS[face] ?? [0, 3]
  if (a < 0 || a >= 2 || b < lo || b >= hi) return null
  return !ROWS[face] && a >= 1 && b < 1 ? skin.shine : skin.eye
}
function segment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}

export function faceAt(face: Face, gx: number, gy: number, skin: Skin): string | null {
  if (face === "wide" && gx >= 13 && gx < 14 && gy >= 18 && gy < 19.6) return skin.eye
  for (const ex of [11, 14]) {
    const c = eyeCell(face, gx - ex, gy - 14, skin)
    if (c) return c
  }
  return null
}

const LIGHT: Vec = (() => { const v: Vec = [-0.45, 0.7, 0.55], l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l] })()
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const rad = (d: number) => (d * Math.PI) / 180
export type Turn = { yaw: number; pitch: number }
export function rotate(n: Vec, o: Turn): Vec {
  let [x, y, z] = n
  const a = rad(o.yaw), ca = Math.cos(a), sa = Math.sin(a)
  ;[x, z] = [x * ca + z * sa, -x * sa + z * ca]
  const p = rad(o.pitch), cp = Math.cos(p), sp = Math.sin(p)
  ;[y, z] = [y * cp - z * sp, z * cp + y * sp]
  return [x, y, z]
}
export function shade(skin: Skin, base: number, n: Vec, rest: number, k = 3) {
  const r = skin.ramp
  return r[Math.max(0, Math.min(r.length - 1, base + Math.round((rest - dot(n, LIGHT)) * k)))]
}
export const lightOf = (n: Vec) => dot(n, LIGHT)

export function gridFace(face: Face, skin: Skin): Map<string, string> {
  const m = new Map<string, string>(), put = (i: number, j: number, c = skin.eye) => m.set(`${i},${j}`, c)
  const open = (dx: number, dy: number) => {
    for (const ex of [11, 14]) {
      for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) put(ex + a + dx, 14 + b + dy)
      put(ex + 1 + dx, 14 + dy, skin.shine)
    }
  }
  if (face === "awake") open(0, 0)
  else if (face === "up") open(1, -1)
  else if (face === "wide") { open(0, -1); put(13, 18); put(13, 19) }
  else if (face === "happy") for (const ex of [10, 14]) { put(ex, 16); put(ex + 1, 15); put(ex + 2, 16) }
  else for (const ex of [11, 14]) for (let a = 0; a < 2; a++) { put(ex + a, 16); if (face === "half") put(ex + a, 15) }
  return m
}
