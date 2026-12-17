import { useEffect, useRef } from "react"
import { cn } from "@vaultite"

export function LabelEditor({ value, className, onDone }: { value: string; className: string; onDone: (text: string) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const done = useRef(false)
  useEffect(() => { ref.current?.focus({ preventScroll: true }); ref.current?.select() }, [])
  const finish = () => { if (done.current) return; done.current = true; onDone(ref.current!.value.trim()) }
  return (
    <input ref={ref} defaultValue={value} onBlur={finish} className={cn("outline-none", className)} data-canvas-label-editor
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); finish() } }}
      onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} />
  )
}
