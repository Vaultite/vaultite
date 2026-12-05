import { type Drawn, type Face, type Mood, MOOD_FACE, SKINS } from "./gem.ts"
import { BIG, type Pose, renderSmooth, TINY } from "./smooth.ts"
import { LAYERED_BIG, LAYERED_TINY, renderLayered } from "./layered.ts"
import { moodMarks, scanlines } from "./pixels.ts"
import type { Character } from "./look.ts"

export const CHARACTERS: { id: Character; name: string; sub: string }[] = [
  { id: "vaulty", name: "Vaulty", sub: "Faceted gem, smooth 3D turns" },
  { id: "layered", name: "Vaulty Layered", sub: "Chunky slices, eye level" },
  { id: "terminal", name: "Terminal", sub: "Graphite gem, phosphor eyes" },
  { id: "holo", name: "Holo", sub: "Iridescent facets" },
]

const kept = new Map<string, HTMLCanvasElement>()
function canvasOf(img: ImageData, scan: boolean) {
  if (scan) scanlines(img)
  const c = document.createElement("canvas")
  c.width = img.width; c.height = img.height
  c.getContext("2d")?.putImageData(img, 0, 0)
  return c
}
function art(ch: Drawn, size: "tiny" | "big", pose: Pose) {
  const k = `${ch}|${size}|${pose.face}|${pose.yaw}|${pose.ty}|${pose.sx}|${pose.sy}|${pose.spark ?? false}`
  let c = kept.get(k)
  if (!c) {
    const skin = SKINS[ch]
    c = canvasOf(ch === "layered" ? renderLayered(skin, pose, size === "tiny" ? LAYERED_TINY : LAYERED_BIG) : renderSmooth(skin, pose, size === "tiny" ? TINY : BIG), !!skin.scan)
    if (kept.size > 400) kept.clear()
    kept.set(k, c)
  }
  return c
}
const STILL: Pose = { yaw: 0, pitch: 0, ty: 0, sx: 1, sy: 1, face: "awake" }

export const faceArt = (ch: Drawn, face: Face, yaw = 0) => art(ch, "tiny", { ...STILL, pitch: ch === "layered" ? 12 : 0, face, yaw: Math.round(yaw) })
export const bigArt = (ch: Drawn, face: Face = "awake") => art(ch, "big", { ...STILL, pitch: 12, face })
export const moodArt = (ch: Drawn, mood: Mood) => faceArt(ch, MOOD_FACE[mood])
export const bigScale = (ch: Character) => (ch === "layered" ? 6 : 3)

export const HOP = 20, HOP_FPS = 20
export function hopPose(f: number, ch: Character): Pose {
  const p = (f % HOP) / HOP, land = p < 0.06 || p > 0.95, sy = land ? 0.88 : p > 0.2 && p < 0.8 ? 1.05 : 1
  return { pitch: 12, ty: Math.round(4 * p * (1 - p) * 0.17 * 100) / 100, sy, sx: Math.round((1 + (1 - sy) * 0.7) * 1000) / 1000,
    yaw: ch === "layered" ? 0 : Math.round(8 * Math.sin((2 * Math.PI * f) / (2 * HOP))), face: "happy", spark: p > 0.3 && p < 0.7 }
}
export const hopArt = (ch: Drawn, f: number) => art(ch, "big", hopPose(f, ch))

export const SPIN = 16
export const spinArt = (ch: Drawn, i: number) => faceArt(ch, "awake", (360 * i) / SPIN)

export function thumbArt(ch: Drawn, mood: Mood) {
  const k = `thumb|${ch}|${mood}`
  let c = kept.get(k)
  if (!c) {
    c = document.createElement("canvas")
    c.width = 30; c.height = 24
    const x = c.getContext("2d")
    x?.drawImage(moodArt(ch, mood), 4, 2)
    for (const [px, py, colour] of moodMarks(mood, 30, SKINS[ch])) if (x) { x.fillStyle = colour; x.fillRect(px, py, 1, 1) }
    kept.set(k, c)
  }
  return c
}

const trims = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()
export function trimmed(art: HTMLCanvasElement, pad = 1) {
  const was = trims.get(art)
  if (was) return was
  const x = art.getContext("2d", { willReadFrequently: true })
  const d = x?.getImageData(0, 0, art.width, art.height).data
  if (!d) return art
  let x0 = art.width, x1 = -1, y0 = art.height, y1 = -1
  for (let y = 0; y < art.height; y++) for (let i = 0; i < art.width; i++) {
    if (d[(y * art.width + i) * 4 + 3]) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  }
  if (x1 < 0) return art
  const c = document.createElement("canvas")
  c.width = x1 - x0 + 1 + 2 * pad; c.height = y1 - y0 + 1 + 2 * pad
  c.getContext("2d")?.drawImage(art, x0, y0, x1 - x0 + 1, y1 - y0 + 1, pad, pad, x1 - x0 + 1, y1 - y0 + 1)
  trims.set(art, c)
  return c
}
