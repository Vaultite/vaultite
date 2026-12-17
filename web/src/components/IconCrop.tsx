import { useEffect, useLayoutEffect, useRef, useState, type RefObject, type Dispatch, type SetStateAction } from "react"
import { Minus, Plus, RotateCcw } from "lucide-react"
import { PaletteFrame } from "@/components/Palette"

export type CropSource = File | { path: string; src: string }
type Crop = { x: number; y: number; zoom: number }
const centered = { x: 0, y: 0, zoom: 1 }
const maxZoom = 5
const boundZoom = (z: number) => Math.min(maxZoom, Math.max(1, z))

type Point = { x: number; y: number }
function point(el: HTMLCanvasElement, e: { clientX: number; clientY: number }): Point {
  const box = el.getBoundingClientRect()
  return { x: (e.clientX - box.left) / box.width - 0.5, y: (e.clientY - box.top) / box.height - 0.5 }
}
function gesture(points: Map<number, Point>) {
  const [a, b] = points.values()
  if (!b) return { ...a, span: 1 }
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.max(0.01, Math.hypot(a.x - b.x, a.y - b.y)) }
}

function side(img: HTMLImageElement, zoom: number) {
  return Math.min(img.naturalWidth, img.naturalHeight) / zoom
}
function constrain(img: HTMLImageElement, crop: Crop) {
  const size = side(img, crop.zoom)
  const clamp = (n: number, extent: number) => Math.max(-extent, Math.min(extent, n))
  return { zoom: crop.zoom, x: clamp(crop.x, (img.naturalWidth - size) / 2), y: clamp(crop.y, (img.naturalHeight - size) / 2) }
}

function move(img: HTMLImageElement, crop: Crop, before: Point, after: Point, factor: number) {
  const zoom = boundZoom(crop.zoom * factor)
  const oldSize = side(img, crop.zoom), size = side(img, zoom)
  return constrain(img, { zoom, x: crop.x + before.x * oldSize - after.x * size, y: crop.y + before.y * oldSize - after.y * size })
}

function draw(canvas: HTMLCanvasElement, img: HTMLImageElement, crop: Crop) {
  const size = side(img, crop.zoom)
  const ctx = canvas.getContext("2d")!
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(img, (img.naturalWidth - size) / 2 + crop.x, (img.naturalHeight - size) / 2 + crop.y,
    size, size, 0, 0, canvas.width, canvas.height)
}

async function frame(source: CropSource, img: HTMLImageElement, crop: Crop) {
  if (!(source instanceof File) && crop.zoom === 1 && img.naturalWidth === img.naturalHeight) return source.path
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 96
  draw(canvas, img, crop)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve))
  if (!blob) throw new Error("Couldn't make an icon from this image.")
  const filename = source instanceof File ? source.name : source.path.split("/").pop()!
  const name = filename.replace(/( icon)?\.[^.]+$/i, "") + " icon.png"
  return new File([blob], name, { type: "image/png" })
}

const control = "grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-foreground/[0.06] disabled:opacity-40 md:size-8"

function useImage(source: CropSource, setError: (s: string) => void) {
  const [img, setImg] = useState<HTMLImageElement>()
  useEffect(() => {
    const image = new Image()
    const url = source instanceof File ? URL.createObjectURL(source) : source.src
    image.src = url
    let active = true
    image.decode().then(() => {
      if (active && image.naturalWidth && image.naturalHeight) setImg(image)
      else if (active) setError("This image has no dimensions.")
    }, () => { if (active) setError("Couldn't open this image. Try a PNG or JPEG.") })
    return () => { active = false; if (source instanceof File) URL.revokeObjectURL(url) }
  }, [source, setError])
  return img
}

function useCropWheel(canvas: RefObject<HTMLCanvasElement | null>, img: HTMLImageElement | undefined, busy: boolean, setCrop: Dispatch<SetStateAction<Crop>>) {
  useEffect(() => {
    const el = canvas.current
    if (!el || !img || busy) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const anchor = point(el, e)
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 0 ? 0.002 : 0.04))
      setCrop((c) => move(img, c, anchor, anchor, factor))
    }
    el.addEventListener("wheel", wheel, { passive: false })
    return () => el.removeEventListener("wheel", wheel)
  }, [canvas, img, busy, setCrop])
}

function CropCanvas({ img, busy, crop, setCrop, save }: {
  img?: HTMLImageElement; busy: boolean; crop: Crop; setCrop: Dispatch<SetStateAction<Crop>>; save: () => Promise<void>
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pointers = useRef(new Map<number, Point>())
  useLayoutEffect(() => canvas.current?.focus({ preventScroll: true }), [])
  useLayoutEffect(() => { if (img && canvas.current) draw(canvas.current, img, crop) }, [img, crop])

  useCropWheel(canvas, img, busy, setCrop)
  return (
    <div className="mx-auto w-[min(280px,75vw,36dvh)]">
      <canvas ref={canvas} tabIndex={0} width={560} height={560} aria-label="Crop preview" aria-describedby="crop-help"
        className="aspect-square w-full cursor-grab touch-none rounded-xl bg-foreground/[0.06] outline-none select-none focus-visible:ring-2 focus-visible:ring-primary/60 active:cursor-grabbing"
        onPointerDown={(e) => {
          if (!img || busy || e.button !== 0 || pointers.current.size >= 2) return
          e.currentTarget.setPointerCapture(e.pointerId)
          pointers.current.set(e.pointerId, point(e.currentTarget, e))
        }}
        onPointerMove={(e) => {
          const points = pointers.current
          if (!img || busy || !points.has(e.pointerId)) return
          const before = gesture(points)
          points.set(e.pointerId, point(e.currentTarget, e))
          const after = gesture(points)
          setCrop((c) => move(img, c, before, after, after.span / before.span))
        }}
        onLostPointerCapture={(e) => { pointers.current.delete(e.pointerId) }}
        onKeyDown={(e) => {
          const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft")
          const dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp")
          if (img && !busy && (dx || dy)) {
            e.preventDefault()
            setCrop((c) => move(img, c, centered, { x: dx / 40, y: dy / 40 }, 1))
          }
          if (e.key === "Enter") { e.preventDefault(); void save() }
        }} />
    </div>
    )
}

function previewClass(mode?: string) {
  return mode && `scheme-preview mx-auto w-fit rounded-xl bg-background ${mode === "dark" ? "dark" : ""}`
}

export function IconCrop({ source, mode, onCancel, onPick }: {
  source: CropSource; mode?: "light" | "dark"; onCancel: () => void; onPick: (draft: File | string) => Promise<void>
}) {
  const [crop, setCrop] = useState(centered)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const img = useImage(source, setError)
  const zoom = (value: number) => {
    if (img && !busy) setCrop(constrain(img, { ...crop, zoom: boundZoom(value) }))
  }
  const label = mode ? `Use for ${mode}` : "Set icon"
  const save = async () => {
    if (!img || busy) return
    setBusy(true)
    setError("")
    try { await onPick(await frame(source, img, crop)) }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); setBusy(false) }
  }
  return (
    <PaletteFrame label="Crop image" width="max-w-[380px]" onClose={() => { if (!busy) onCancel() }}>
      <div className="overflow-y-auto overscroll-contain">
        <div className="flex items-center justify-between px-5 py-3">
          <h2 className="text-[17px] font-semibold">{mode ? `Crop for ${mode} mode` : "Crop image"}</h2>
          <button type="button" className={control} aria-label="Reset crop" data-tip="Reset crop" disabled={busy || !img}
            onClick={() => setCrop(centered)}><RotateCcw className="size-4" /></button>
        </div>
        <div className={previewClass(mode)}>
          <CropCanvas img={img} busy={busy} crop={crop} setCrop={setCrop} save={save} />
        </div>
        <p id="crop-help" className="pt-3 text-center text-[13px] text-muted-foreground">
          {img ? <>Drag to reposition<span className="hidden md:inline"> · Scroll to zoom</span><span className="md:hidden"> · Pinch to zoom</span><span className="sr-only"> or use arrow keys to reposition</span></> : !error && "Opening image…"}
        </p>
        <div className="flex items-center gap-2 px-4 py-3">
          <button type="button" className={control} aria-label="Zoom out" disabled={busy || !img || crop.zoom <= 1} onClick={() => zoom(crop.zoom - 0.25)}><Minus className="size-4" /></button>
          <input type="range" min={1} max={maxZoom} step={0.01} aria-label="Zoom" aria-valuetext={Math.round(crop.zoom * 100) + "%"}
            disabled={busy || !img} value={crop.zoom} onChange={(e) => zoom(e.target.valueAsNumber)} className="h-11 min-w-0 flex-1 cursor-pointer accent-primary md:h-8" />
          <button type="button" className={control} aria-label="Zoom in" disabled={busy || !img || crop.zoom >= maxZoom} onClick={() => zoom(crop.zoom + 0.25)}><Plus className="size-4" /></button>
          <span className="w-11 text-right text-[13px] text-muted-foreground tabular-nums">{Math.round(crop.zoom * 100)}%</span>
        </div>
        {error && <p role="alert" className="px-5 pb-3 text-[14px] text-[var(--red)]">{error}</p>}
        <div className="flex justify-end gap-2 border-t-[0.5px] border-border px-4 py-3 text-[14px] font-medium">
          <button type="button" className="h-11 cursor-pointer rounded-lg px-4 hover:bg-foreground/[0.06] md:h-9" disabled={busy} onClick={onCancel}>Cancel</button>
          <button type="button" className="h-11 cursor-pointer rounded-lg bg-primary px-4 text-primary-foreground hover:opacity-90 disabled:opacity-50 md:h-9" disabled={busy || !img} onClick={save}>
            {busy ? "Saving…" : label}
          </button>
        </div>
      </div>
    </PaletteFrame>
  )
}
