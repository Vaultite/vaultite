import { useState } from "react"
import { get, notify } from "@vaultite"
import type { CanvasNode } from "./codec"
import { hostOf } from "./look"
import type { LinkPreview } from "./preview"

const SMALL = { width: 480, height: 360 }, USABLE = { width: 640, height: 480 }

export function usable<T extends { width: number; height: number }>(n: T): T {
  if (n.width >= SMALL.width && n.height >= SMALL.height) return n
  return { ...n, width: Math.max(n.width, USABLE.width), height: Math.max(n.height, USABLE.height) }
}

const refuses = (url: string) => get<LinkPreview>(`canvas/link?url=${encodeURIComponent(url)}`).then((p) => p.framed === false, () => false)

export function usePages() {
  const [open, setOpen] = useState<ReadonlyMap<string, string>>(() => new Map())
  const isLive = (n: CanvasNode) => n.type === "link" && open.get(n.id) === String(n.url)
  const close = (id: string) => setOpen((m) => { const next = new Map(m); next.delete(id); return next })
  const show = async (n: CanvasNode, still: () => boolean, outside: () => void) => {
    const url = String(n.url), answer = refuses(url)
    const tell = () => notify(`${hostOf(url)} can't be shown inside other apps`, { action: { label: "Open in browser", run: outside } })
    const refused = await Promise.race([answer, new Promise<null>((r) => setTimeout(r, 1500, null))])
    if (!still()) return false
    if (refused) { tell(); return false }
    setOpen((m) => new Map(m).set(n.id, url))
    if (refused === null) void answer.then((late) => { if (late) { close(n.id); tell() } })
    return true
  }
  return { isLive, show, close }
}
