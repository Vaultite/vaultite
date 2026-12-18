import { useLayoutEffect, useEffect, useRef, type RefObject } from "react"
import { useZoomTarget } from "@vaultite"
import type { CanvasDoc } from "./codec"
import { fitView, zoomAbout, type Pt } from "./geometry"
import { registerBoard, type BoardKeys } from "./keys"
import type { useView } from "./view"

type Context = {
  doc: CanvasDoc; docRef: RefObject<CanvasDoc>; embed: boolean; fitted: RefObject<boolean>
  sel: Set<string>; selEdge: string | null; lastPointer: RefObject<Pt | null>
  draw: BoardKeys["draw"]
}

function useFit({ box, viewRef, cull, paint }: ReturnType<typeof useView>, { doc, docRef, embed, fitted }: Context) {
  const fitKey = embed ? doc : null
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => {
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height) return
      if (fitted.current && !embed) { cull(); return }
      fitted.current = true
      viewRef.current = fitView(docRef.current.nodes, r.width, r.height, embed ? 16 : 48, 1)
      paint()
      cull()
    }
    fit()
    const ro = new ResizeObserver(() => { if (embed) fitted.current = false; fit() })
    ro.observe(el)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embed, fitKey])

}

export function useCamera(camera: ReturnType<typeof useView>, context: Context) {
  useFit(camera, context)
  const { box, viewRef, animateTo, setView } = camera
  const { docRef, embed, sel, selEdge, lastPointer, draw } = context
  const size = () => { const r = box.current!.getBoundingClientRect(); return { w: r.width, h: r.height } }
  const fitAll = () => { const { w, h } = size(); animateTo(fitView(docRef.current.nodes, w, h, 48, 1)) }
  const fitSelection = () => {
    const e = selEdge ? docRef.current.edges.find((x) => x.id === selEdge) : null
    const chosen = docRef.current.nodes.filter((n) => (e ? n.id === e.fromNode || n.id === e.toNode : sel.has(n.id)))
    if (!chosen.length) return fitAll()
    const { w, h } = size()
    animateTo(fitView(chosen, w, h, 80, 1.5))
  }
  const zoomBy = (f: number) => { const { w, h } = size(); animateTo(zoomAbout(viewRef.current, viewRef.current.k * f, w / 2, h / 2)) }
  const zoomTo100 = () => { const { w, h } = size(); animateTo(zoomAbout(viewRef.current, 1, w / 2, h / 2)) }
  const keyed = useRef<BoardKeys | null>(null)
  useLayoutEffect(() => {
    keyed.current = {
      box: box.current,
      pan: (dx, dy) => { const v = viewRef.current; setView({ ...v, x: v.x - dx, y: v.y - dy }) },
      zoom: zoomBy, fit: fitAll, fitSelection, zoom100: zoomTo100, selected: () => sel.size > 0 || !!selEdge, draw,
    }
  })
  useEffect(() => registerBoard(() => ({ ...keyed.current!, box: box.current })), [box])
  useZoomTarget(box, (step) => { if (step) zoomBy(step > 0 ? 1.25 : 0.8); else zoomTo100(); return null }, { fit: fitAll, keyboardIn: embed })

  const toWorld = (cx: number, cy: number): Pt => {
    const r = box.current!.getBoundingClientRect(), v = viewRef.current
    return { x: (cx - r.left - v.x) / v.k, y: (cy - r.top - v.y) / v.k }
  }
  const viewCentre = (): Pt => { const r = box.current!.getBoundingClientRect(); return toWorld(r.left + r.width / 2, r.top + r.height / 2) }
  const pastePoint = (): Pt => {
    const p = lastPointer.current, r = box.current?.getBoundingClientRect()
    return p && r && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom ? toWorld(p.x, p.y) : viewCentre()
  }
  return { size, fitAll, fitSelection, zoomBy, zoomTo100, toWorld, viewCentre, pastePoint }
}
