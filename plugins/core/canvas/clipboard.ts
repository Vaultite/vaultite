import { useLayoutEffect, useEffect, useRef, type RefObject } from "react"
import { pastedFiles, saveAttachments, type FormatCtx } from "@vaultite"
import type { CanvasDoc, CanvasNode, Known } from "./codec"
import { copyText, insert, isUrl, pastedCanvas, remove, slice, withContents } from "./edit"
import { bounds, type Pt } from "./geometry"
import { typing } from "./keys"

type ClipboardOptions = Pick<FormatCtx, "store" | "path" | "editable"> & {
  docRef: RefObject<CanvasDoc>; box: RefObject<HTMLDivElement | null>; sel: Set<string>; enabled: boolean
  commit: (doc: CanvasDoc) => void; select: (ids: Iterable<string>) => void; pastePoint: () => Pt
  addFileAt: (file: string, at: Pt) => void; addLinkAt: (url: string, at: Pt) => void
  addNode: (node: Omit<Known<CanvasNode>, "id">) => void
}

function useClipboardEvents({ enabled, box, sel, editable }: ClipboardOptions, actions: {
  selectionText: () => string; cutSelection: () => void; pasteFiles: (files: File[]) => void; pasteText: (t: string) => void
}) {
  const { selectionText, cutSelection, pasteFiles, pasteText } = actions
  const clip = useRef({ copy: (_e: ClipboardEvent) => {}, cut: (_e: ClipboardEvent) => {}, paste: (_e: ClipboardEvent) => {} })
  useLayoutEffect(() => {
    clip.current = {
      copy: (e) => { if (sel.size && e.clipboardData) { e.preventDefault(); e.clipboardData.setData("text/plain", selectionText()) } },
      cut: (e) => { if (editable && sel.size && e.clipboardData) { e.preventDefault(); e.clipboardData.setData("text/plain", selectionText()); cutSelection() } },
      paste: (e) => {
        if (!editable || !e.clipboardData) return
        e.preventDefault()
        const files = pastedFiles(e.clipboardData)
        if (files.length) void pasteFiles(files)
        else pasteText(e.clipboardData.getData("text/plain"))
      },
    }
  })
  useEffect(() => {
    if (!enabled) return
    const mine = () => { const a = document.activeElement; return !!box.current && !!a && box.current.contains(a) && !typing(a) }
    const on = (k: "copy" | "cut" | "paste") => (e: ClipboardEvent) => { if (mine()) clip.current[k](e) }
    const copy = on("copy"), cut = on("cut"), paste = on("paste")
    document.addEventListener("copy", copy); document.addEventListener("cut", cut); document.addEventListener("paste", paste)
    return () => { document.removeEventListener("copy", copy); document.removeEventListener("cut", cut); document.removeEventListener("paste", paste) }
  }, [enabled, box])

}

export function useClipboard(options: ClipboardOptions) {
  const { docRef, commit, select, store, path, sel, pastePoint, addNode, addFileAt, addLinkAt } = options
  const selectionText = () => copyText(slice(docRef.current, withContents(docRef.current, sel)))
  const cutSelection = () => { commit(remove(docRef.current, withContents(docRef.current, sel))); select([]) }
  const pasteText = (t: string, at = pastePoint()) => {
    const embed = /^!\[\[([^#|\]\n]+\.pdf)(#page=[\d,-]+(?:&rect=[\d.,]+)?)\]\]$/i.exec(t.trim())
    if (embed && store.files.others.some((file) => file.path === embed[1])) {
      addNode({ type: "file", file: embed[1], subpath: embed[2], x: Math.round(at.x - 160), y: Math.round(at.y - 180), width: 320, height: 360 })
      return
    }
    const part = pastedCanvas(t)
    if (part) {
      const b = bounds(part.nodes)!
      const { doc: next, ids } = insert(docRef.current, part, Math.round(at.x - (b.x0 + b.x1) / 2), Math.round(at.y - (b.y0 + b.y1) / 2))
      commit(next)
      select(ids)
    } else if (isUrl(t)) addLinkAt(t.trim(), at)
    else if (t.trim()) {
      const lines = t.trim().split("\n").length
      addNode({ type: "text", text: t.trim(), x: Math.round(at.x - 150), y: Math.round(at.y - 40), width: 300, height: Math.min(480, 34 + lines * 21) })
    }
  }
  const pasteFiles = async (files: File[], at = pastePoint()) => {
    try {
      const paths = await saveAttachments(store, path, files)
      paths.forEach((p, i) => addFileAt(p, { x: at.x + i * 40, y: at.y + i * 40 }))
    } catch {}
  }
  const pasteFromMenu = async (at: Pt) => {
    try {
      for (const it of await navigator.clipboard.read()) {
        const img = it.types.find((t) => t.startsWith("image/"))
        if (img) {
          const b = await it.getType(img)
          const ext = /^image\/([a-z0-9]+)/i.exec(img)?.[1] ?? "png"
          await pasteFiles([new File([b], `Pasted image.${ext}`, { type: img })], at)
          return
        }
      }
      pasteText(await navigator.clipboard.readText(), at)
    } catch {}
  }
  const actions = { selectionText, cutSelection, pasteText, pasteFiles, pasteFromMenu }
  useClipboardEvents(options, actions)
  return actions
}
