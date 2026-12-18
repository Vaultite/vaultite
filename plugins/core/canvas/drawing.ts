import { useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react"
import { useScopedState } from "@vaultite"
import type { CanvasDoc } from "./codec"
import { remove } from "./edit"
import { dry, followLine, followRub, startLine, startRub, unrub, withLine, type Sheet, type Underway } from "./strokes"

export type Nib = "pen" | "highlighter"
export type DrawTool = Nib | "eraser"
type Kept = Record<Nib, { size: number; color?: string }>
const KEPT: Kept = { pen: { size: 4 }, highlighter: { size: 20, color: "3" } }
export const WIDTHS: Record<Nib, number[]> = { pen: [2, 4, 8], highlighter: [12, 20, 32] }

const ERASER_END = 32
let pencil = false

export function useDrawing(sheet: Sheet, doc: CanvasDoc, commit: (next: CanvasDoc) => void, letGo: () => void) {
  const [tool, setTool] = useState<DrawTool | null>(null)
  const [kept, keep] = useScopedState<Kept>("canvas:drawing", KEPT, "device")
  const now = useRef<Underway | null>(null)
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- the wet line goes once the board has drawn the document with it
  useLayoutEffect(() => { if (!now.current) dry(sheet) }, [doc])

  const drop = () => {
    const s = now.current
    now.current = null
    if (s?.kind === "rub") unrub(sheet, s)
    dry(sheet)
  }
  const down = ({ nativeEvent: e }: RPointerEvent) => {
    const busy = now.current
    if (!tool) return false
    if (e.pointerType === "pen") { pencil = true; drop(); letGo() }
    else if (busy?.type === "touch") { drop(); return false }
    else if (busy) return true
    else if (e.pointerType === "touch" && pencil) return false
    now.current = tool === "eraser" || e.buttons & ERASER_END ? startRub(sheet, e)
      : startLine(sheet, e, tool === "highlighter" ? { ...kept.highlighter, tool } : kept.pen)
    return true
  }
  const move = ({ nativeEvent: e }: RPointerEvent) => {
    const s = now.current
    if (s?.pointer !== e.pointerId) return false
    if (s.kind === "line") followLine(sheet, s, e)
    else followRub(sheet, s, e)
    return true
  }
  const up = (e: RPointerEvent) => {
    const s = now.current
    if (s?.pointer !== e.pointerId) return false
    now.current = null
    if (s.kind === "line") commit(withLine(sheet, s))
    else if (s.gone.size) commit(remove(sheet.docRef.current, s.gone))
    return true
  }
  const cancel = (pointer = now.current?.pointer) => {
    const mine = !!now.current && now.current.pointer === pointer
    if (mine) drop()
    return mine
  }
  const choose = (next: DrawTool | null) => { drop(); setTool(next) }
  const escape = () => { if (cancel()) return true; if (tool) setTool(null); return !!tool }
  return { tool, choose, down, move, up, cancel, escape, kept, keep }
}
