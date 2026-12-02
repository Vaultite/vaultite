import type { PointerEvent } from "react"
import { Play, ZoomIn } from "lucide-react"
import { cn, getStore, openFile, openViewer, rawUrl, resolver, startDrag } from "@vaultite"

const VIDEO = /\.(mp4|m4v|mov|webm)$/i
const nameOf = (path: string) => path.split("/").pop() ?? path

export const dragFile = (path: string, label: string) => (e: PointerEvent<HTMLElement>) => {
  if (e.pointerType !== "touch") e.stopPropagation()
  startDrag(e, { from: "row", path, to: `file:${path}`, label })
}

export function filesNamed(targets: string[], from: string): string[] {
  const store = getStore()
  if (!store || !targets.length) return []
  const resolve = resolver(store)
  return [...new Set(targets.flatMap((t) => resolve(t, from)?.file ?? []))]
}

export function Picture({ path, label, className, fill }: { path: string; label?: string; className?: string; fill?: boolean }) {
  const video = VIDEO.test(path)
  const Badge = video ? Play : ZoomIn
  return (
    <button type="button" data-decision-picture={path} data-own-clicks aria-label={`${video ? "Play" : "Look closer at"} ${label ?? nameOf(path)}`}
      onPointerDown={dragFile(path, nameOf(path))} onClick={(e) => { e.stopPropagation(); if (video) openFile(path); else openViewer({ path }) }}
      className={cn("group/pic relative flex cursor-zoom-in justify-center overflow-hidden bg-foreground/[0.04] outline-none focus-visible:ring-2 focus-visible:ring-primary/50", className)}>
      {video ? <video src={rawUrl(path)} muted playsInline preload="metadata" className={fill ? "size-full object-contain" : "h-full w-auto"} />
        : <img src={rawUrl(path)} alt="" loading="lazy" decoding="async" draggable={false} className={fill ? "size-full object-contain" : "h-full w-auto max-w-[min(26rem,80cqw)] object-cover object-left-top"} />}
      <span aria-hidden className={cn("absolute right-1.5 bottom-1.5 grid size-6 place-items-center rounded-chip bg-black/55 text-white", !video && "opacity-0 transition-opacity group-hover/pic:opacity-100 group-focus-visible/pic:opacity-100 max-md:hidden")}>
        <Badge className="size-3.5" strokeWidth={2.25} />
      </span>
    </button>
  )
}

const MOST = 8
const HEIGHT = ["h-60", "h-60", "h-48"]
export function PictureStrip({ paths, all, className }: { paths: string[]; all?: () => void; className?: string }) {
  const height = HEIGHT[paths.length] ?? "h-36", over = paths.length - MOST
  return (
    <div data-decision-pictures={paths.length} className={cn("flex touch-pan-x touch-pan-y gap-2 overflow-x-auto overscroll-x-contain", className)}
      onPointerDown={(e) => { if (e.pointerType === "touch") e.stopPropagation() }}>
      {paths.slice(0, MOST).map((p) => <Picture key={p} path={p} className={cn("w-auto min-w-12 max-w-full shrink-0 rounded-chip border-[0.5px] border-border", height)} />)}
      {over > 0 && all && <button type="button" onClick={all} className={cn("w-24 shrink-0 cursor-pointer rounded-chip border-[0.5px] border-border text-[13px] font-medium text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground max-md:text-[15px]", height)}>{over} more</button>}
    </div>
  )
}
