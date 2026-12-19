import { useEffect, useMemo, useState } from "react"
import { createFile, folderOf, isOutside, notify, notifyError, openFile, put, readFile, useLive, useVaultChange, type FormatCtx } from "@vaultite"
import { cleanLines, rotateBox } from "./pages"
import { type Box, rectangle } from "./engine"
import type { RefObject } from "react"

export type Mark = { n: number; rect?: Box; text: string; source?: string }
export function link(path: string, mark: Mark) {
  const box = mark.rect
  const rect = box ? "&rect=" + [box.x, box.y, box.w, box.h].map((v) => v.toFixed(5)).join(",") : ""
  return `[[${path}#page=${mark.n}${rect}]]`
}

function relative(a: DOMRect, b: DOMRect) {
  return { x: Math.max(0, (a.left - b.left) / b.width), y: Math.max(0, (a.top - b.top) / b.height),
    w: Math.min(1, a.width / b.width), h: Math.min(1, a.height / b.height) }
}

function selection(el: HTMLElement, rotation: number): Mark | null {
  const s = document.getSelection()
  if (!s || !s.rangeCount || s.isCollapsed || !s.anchorNode || !el.contains(s.anchorNode)) return null
  const page = s.anchorNode.parentElement?.closest<HTMLElement>(".page")
  if (!page) return null
  const text = cleanLines(s.toString())
  const box = relative(s.getRangeAt(0).getBoundingClientRect(), page.getBoundingClientRect())
  return { n: Number(page.dataset.pageNumber), text, rect: page.contains(s.focusNode) ? rotateBox(box, -rotation) : undefined }
}

type Linked = { linked: { path: string; line: string }[] }
export function useMarks(path: string, container: RefObject<HTMLDivElement | null>, rotation: number) {
  const [mark, pick] = useState<Mark | null>(null)
  const [version, update] = useState(0)
  useVaultChange(() => update((v) => v + 1), (p) => p.endsWith(".md"))
  const links = useLive<Linked>(isOutside(path) ? null : `file/linked?all=1&path=${encodeURIComponent(path)}`, version)
  const marks = useMemo(() => (links.data?.linked ?? []).map(({ path: source, line }) => {
    const part = /#(page=\d+[^|\]]*)/.exec(line)?.[1] ?? ""
    return { source, n: Number(new URLSearchParams(part).get("page")), rect: rectangle(part), text: line.replace(/!?\[\[.*?\]\]/g, "").replace(/^[- >]+/, "").trim() }
  }), [links.data])
  useEffect(() => {
    const el = container.current!
    const changed = () => { const m = selection(el, rotation); if (m) pick(m) }
    const reset = () => pick(null)
    el.addEventListener("pointerdown", reset)
    document.addEventListener("selectionchange", changed)
    return () => { el.removeEventListener("pointerdown", reset); document.removeEventListener("selectionchange", changed) }
  }, [container, rotation])
  return { marks, mark, pick, refresh: () => update((v) => v + 1) }
}
export type Notes = ReturnType<typeof useMarks>

export function safe(text: string) {
  return text.replace(/[[\]<>\u0060*_\\]/g, "\\$&")
}

export function saveMark({ store, path }: FormatCtx, m: Mark, notes: Notes, comment = "") {
  const name = path.split("/").pop()!.replace(/\.pdf$/i, "") + " — Highlights"
  const file = path.replace(/[^/]+$/, name + ".md")
  const addition = `\n- ${link(path, m).slice(0, -2)}|Page ${m.n}]] ${safe(m.text || (m.rect ? "Area" : "Bookmark"))}${comment ? " — " + comment : ""}\n`
  const save = async () => {
    if (store.files.files.some((x) => x.path === file)) {
      const { text: base } = await readFile(file)
      await put("file", { path: file, base, text: base + addition })
      return file
    }
    return (await createFile(folderOf(path), name, `# ${name}\n` + addition)).path
  }
  void save().then((target) => {
    notes.refresh()
    notes.pick(null)
    document.getSelection()?.removeAllRanges()
    notify("Saved to highlights", { action: { label: "Open", run: () => openFile(target) } })
  }, (e) => notifyError(e, "Couldn't save the highlight"))
}
