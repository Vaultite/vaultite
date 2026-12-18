import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react"
import type { CanvasNode } from "./codec"
import { fitView, type View } from "./geometry"
import type { Slide } from "./present"
import type { useView } from "./view"

const BAR = 88

export function usePresenting(play: Slide[], { box, viewRef, animateTo, setView }: ReturnType<typeof useView>) {
  const [at, setAt] = useState<{ id: string; index: number } | null>(null)
  const before = useRef<View | null>(null)
  const found = at ? play.findIndex((s) => s.node.id === at.id) : -1
  const index = !at || found >= 0 ? found : Math.min(at.index, play.length - 1)
  const slide: Slide | undefined = play[index]
  if (at && (at.index !== index || at.id !== slide?.node.id)) setAt(slide ? { id: slide.node.id, index } : null)

  const group = slide?.node
  useFlights(group, box, before, { viewRef, animateTo, setView })

  const jump = (i: number) => { const s = play[i]; if (s) setAt({ id: s.node.id, index: i }) }
  const end = () => setAt(null)
  const key = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || (e.key === " " && e.target instanceof HTMLButtonElement)) return
    if (e.key === "Escape") end()
    else if (["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key)) jump(index + 1)
    else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) jump(index - 1)
    else if (e.key === "Home") jump(0)
    else if (e.key === "End") jump(play.length - 1)
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  return { slide, index, jump, end, key, start: (id: string) => jump(play.findIndex((s) => s.node.id === id)) }
}

function useFlights(group: CanvasNode | undefined, box: RefObject<HTMLDivElement | null>, before: RefObject<View | null>,
  { viewRef, animateTo, setView }: Pick<ReturnType<typeof useView>, "viewRef" | "animateTo" | "setView">) {
  const place = group && [group.id, group.x, group.y, group.width, group.height].join()
  const aim = () => {
    const w = box.current?.clientWidth ?? 0, h = box.current?.clientHeight ?? 0
    return group && w && h ? fitView([group], w, Math.max(1, h - BAR), Math.min(40, w / 16), 3) : null
  }
  useLayoutEffect(() => {
    const to = group ? aim() : before.current
    if (group) before.current ??= viewRef.current
    else {
      if (before.current && box.current && document.fullscreenElement === box.current) void document.exitFullscreen()
      before.current = null
    }
    if (to) animateTo(to, true)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `place` is all of the group that aim() reads
  }, [place])
  useLayoutEffect(() => {
    const el = box.current
    if (!el || !place) return
    let was = `${el.clientWidth}x${el.clientHeight}`
    const ro = new ResizeObserver(() => {
      const now = `${el.clientWidth}x${el.clientHeight}`, to = aim()
      if (now === was || !to) return
      was = now
      setView(to)
    })
    ro.observe(el)
    return () => ro.disconnect()
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `place` is all of the group that aim() reads
  }, [place])
}
