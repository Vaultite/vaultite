import { useState } from "react"
import { createPortal } from "react-dom"
import { askAbout, askText, copyText, isOutside, notify, openFile, stem, useAi, type FormatCtx } from "@vaultite"
import { rotateBox, type Box } from "./pages"
import type { ReaderState } from "./state"
import { link, safe, saveMark, type Notes } from "./notes"

export function Actions({ ctx, notes }: { ctx: FormatCtx; notes: Notes }) {
  const m = notes.mark, ai = useAi()
  if (!m || isOutside(ctx.path)) return null
  const ref = link(ctx.path, m)
  const quote = m.text ? `> ${safe(m.text)}\n\n${ref}` : ref
  return <div className="pdf-actions">
    <button onClick={() => saveMark(ctx, m, notes)}>Highlight</button>
    <button onClick={() => askText({ title: "Comment", placeholder: "Your comment", hint: m.text, label: () => "Save comment",
      onText: (t) => saveMark(ctx, m, notes, t) })}>Comment</button>
    <button draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", quote)} onClick={() => copyText(quote)}>Copy quote</button>
    <button draggable data-tip="Drag into a note or canvas" onDragStart={(e) => {
      e.dataTransfer.setData("text/plain", "!" + ref)
      e.dataTransfer.setData("application/x-vaultite-embed", "!" + ref)
    }} onClick={() => copyText("!" + ref)}>Copy embed</button>
    {ai && <button onClick={() => { if (!askAbout(m.text + "\n" + ref, ctx.path)) notify("No agent available") }}>Ask AI</button>}
    <button onClick={() => notes.pick(null)}>Close</button>
  </div>
}

function area(rect: Box) {
  return { left: rect.x * 100 + "%", top: rect.y * 100 + "%", width: rect.w * 100 + "%", height: rect.h * 100 + "%" }
}

export function Overlays({ s, notes }: { s: ReaderState; notes: Notes }) {
  const [start, setStart] = useState<{ x: number; y: number }>()
  const [draft, setDraft] = useState<Box>()
  const shown = [...(s.book?.view.container.querySelectorAll<HTMLElement>(".page[data-loaded]") ?? [])]
  return <>{shown.map((page) => {
    const host = page.querySelector(".pdf-overlay")
    if (!host) return null
    const n = Number(page.dataset.pageNumber)
    return createPortal(<>
      {notes.marks.filter((m) => m.n === n && m.rect).map((m, i) =>
        <button className="pdf-mark" key={i} style={area(rotateBox(m.rect!, s.book?.view.pagesRotation ?? 0))} data-tip={m.text || stem(m.source)} aria-label={stem(m.source)} onClick={() => openFile(m.source)} />)}
      {s.crop && <div className="absolute inset-0 z-10 touch-none cursor-crosshair" onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        const b = page.getBoundingClientRect()
        setStart({ x: e.clientX - b.x, y: e.clientY - b.y })
      }} onPointerMove={(e) => {
        if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return
        const b = page.getBoundingClientRect()
        const x = Math.max(0, Math.min(b.width, e.clientX - b.left)), y = Math.max(0, Math.min(b.height, e.clientY - b.top))
        setDraft({ x: Math.min(start.x, x) / b.width, y: Math.min(start.y, y) / b.height,
          w: Math.abs(start.x - x) / b.width, h: Math.abs(start.y - y) / b.height })
      }} onPointerUp={() => {
        if (draft && draft.w > .005 && draft.h > .005) notes.pick({ n, text: "", rect: rotateBox(draft, -(s.book?.view.pagesRotation ?? 0)) })
        setDraft(undefined); setStart(undefined); s.select(false)
      }}>{draft && <div className="pdf-mark" style={area(draft)} />}</div>}
    </>, host, String(n))
  })}</>
}
