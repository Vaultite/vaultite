import { createContext, useContext, useEffect, useMemo, useRef, type MouseEvent, type RefObject } from "react"
import { drawnLink, linkPlace, useWebCard, type Store } from "@vaultite"
import { holdsPage, openedBeside, PAGE, PREVIEW, type New } from "./beside"
import type { CanvasDoc, CanvasNode } from "./codec"
import { fileSize } from "./look"

type Actions = { moved: (id: string, url: string, container?: string) => void; inContainer: (id: string, container: string) => void
  open: (id: string, url: string, container: string | undefined, front: boolean) => void; leave: () => void }
type WebBoard = { path: string; one: string | null; on: RefObject<Actions> }
export const WebBoardContext = createContext<WebBoard | null>(null)
export const useWebBoard = () => useContext(WebBoardContext)

const asksBeside = (e: MouseEvent) => e.button === 0 && (e.metaKey || e.ctrlKey) && !e.altKey

function linkIn(target: EventTarget, doc: CanvasDoc, store: Store, canvas: string) {
  const link = drawnLink(target), id = link?.el.closest<HTMLElement>("[data-canvas-node]")?.dataset.canvasNode
  const n = doc.nodes.find((x) => x.id === id)
  if (!link || !n || n.type === "link") return null
  const from = n.type === "file" ? String(n.file) : canvas, to = linkPlace(store, link.link, from)
  return to?.url || to?.file ? { id: n.id, from, to } : null
}

type Options = { path: string; one: string | null; store: Store; editable: boolean; docRef: RefObject<CanvasDoc>; commit: (d: CanvasDoc) => void
  follow: (d: CanvasDoc) => void; settle: () => void; select: (ids: string[]) => void; show: (n: CanvasNode) => void; focusBoard: () => void }

export function useWebCards({ path, one, store, editable, docRef, commit, follow, settle, select, show, focusBoard }: Options) {
  const native = !!useWebCard(), size = native ? PAGE : PREVIEW
  const patched = (id: string, patch: Partial<CanvasNode>) => ({ ...docRef.current, nodes: docRef.current.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) })
  const beside = (id: string, card: New, front: boolean) => {
    const from = docRef.current.nodes.find((n) => n.id === id)
    if (!from || !editable) return false
    const next = openedBeside(docRef.current, from, card)
    commit(next.doc)
    if (front) { select([next.id]); show(next.doc.nodes.at(-1)!) }
    return true
  }
  const actions: Actions = {
    moved: (id, url, container) => follow(patched(id, container === undefined ? { url } : { url, container })),
    inContainer: (id, container) => commit(patched(id, { container })),
    open: (id, url, container, front) => {
      const from = docRef.current.nodes.find((n) => n.id === id), like = from && holdsPage(from) ? from : size
      beside(id, { type: "link", url, width: like.width, height: like.height, container }, front)
    },
    leave: focusBoard,
  }
  const on = useRef(actions)
  useEffect(() => { on.current = actions })
  useEffect(() => settle, [one, settle])
  const board = useMemo<WebBoard>(() => ({ path, one, on }), [path, one])

  const linkClicked = (e: MouseEvent) => {
    const at = editable && asksBeside(e) ? linkIn(e.target, docRef.current, store, path) : null
    if (!at) return
    e.preventDefault()
    e.stopPropagation()
    const { id, from, to } = at
    if (to.url) on.current.open(id, to.url, store.files.files.find((f) => f.path === from)?.container, e.shiftKey)
    else if (to.file) beside(id, { type: "file", file: to.file, subpath: to.anchor && `#${to.anchor}`, ...fileSize(to.file) }, e.shiftKey)
  }
  const kept = useRef(new Set<string>())
  return { native, size, board, linkClicked,
    stays: (n: CanvasNode) => native && kept.current.has(n.id) && holdsPage(n),
    met: (cards: CanvasNode[]) => { for (const n of cards) if (holdsPage(n)) kept.current.add(n.id) } }
}
