import { useEffect, useState } from "react"
import { rawUrl } from "@vaultite"
import type { Mood } from "./gem.ts"

export type Sheet = { img: HTMLImageElement; size: number; frames: Record<Mood, number> }
const ROWS: Mood[] = ["idle", "thinking", "happy", "oops"]
const loads = new Map<string, Promise<Sheet | null>>()

function framesIn(img: HTMLImageElement, size: number, row: number) {
  const c = document.createElement("canvas"), cols = Math.floor(img.naturalWidth / size)
  c.width = cols * size; c.height = size
  const x = c.getContext("2d", { willReadFrequently: true })
  if (!x) return 1
  x.drawImage(img, 0, -row * size)
  let n = 0
  for (let i = 0; i < cols; i++) if (x.getImageData(i * size, 0, size, size).data.some((v, k) => k % 4 === 3 && v > 0)) n = i + 1
  return Math.max(1, n)
}

export function loadSheet(path: string): Promise<Sheet | null> {
  let p = loads.get(path)
  if (!p) {
    p = new Promise<Sheet | null>((done) => {
      const img = new Image()
      img.onload = () => {
        const size = Math.floor(img.naturalHeight / 4)
        if (size < 4 || img.naturalWidth < size) return done(null)
        const counts = ROWS.map((_, r) => framesIn(img, size, r))
        done({ img, size, frames: { idle: counts[0], thinking: counts[1], happy: counts[2], oops: counts[3] } })
      }
      img.onerror = () => done(null)
      img.src = rawUrl(path)
    })
    loads.set(path, p)
  }
  return p
}

export function useSheet(path: string | null) {
  const [got, setGot] = useState<{ path: string; sheet: Sheet | null } | null>(null)
  useEffect(() => {
    if (!path) return
    let on = true
    void loadSheet(path).then((sheet) => { if (on) setGot({ path, sheet }) })
    return () => { on = false }
  }, [path])
  return got && got.path === path ? got.sheet : null
}

const frames = new Map<string, HTMLCanvasElement>()
export function sheetFrame(s: Sheet, mood: Mood, i: number) {
  const row = ROWS.indexOf(mood), col = i % s.frames[mood], k = `${s.img.src}|${row}|${col}`
  let c = frames.get(k)
  if (!c) {
    c = document.createElement("canvas")
    c.width = c.height = s.size
    c.getContext("2d")?.drawImage(s.img, col * s.size, row * s.size, s.size, s.size, 0, 0, s.size, s.size)
    frames.set(k, c)
  }
  return c
}
