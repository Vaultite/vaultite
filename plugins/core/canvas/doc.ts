import { useCallback, useLayoutEffect, useEffect, type Dispatch, type SetStateAction, useRef, useState } from "react"
import { plainError, trackSoon, type FormatCtx } from "@vaultite"
import { parseCanvas, unfoldOnDrop, writeCanvas, type CanvasDoc } from "./codec"

export function useBoardDoc(text: string, editable: boolean, onChange: FormatCtx["onChange"], setSel: Dispatch<SetStateAction<Set<string>>>) {
  const { doc, setDoc, docRef, error, setWritten, last } = useSyncedDoc(text, setSel)
  const undo = useRef<CanvasDoc[]>([])
  const redo = useRef<CanvasDoc[]>([])
  const [, setHistory] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const flush = useRef<() => void>(() => {})
  const save = useCallback((next: CanvasDoc) => {
    flush.current = () => {
      timer.current = null
      const out = writeCanvas(next, last.current)
      if (out === last.current) return
      setWritten(out)
      onChange(out)
    }
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => flush.current(), 300)
  }, [onChange, last, setWritten])
  useEffect(() => {
    const off = trackSoon("the board's save", () => timer.current !== null, true)
    return () => { off(); if (timer.current) { clearTimeout(timer.current); flush.current() } }
  }, [])

  const live = (next: CanvasDoc) => { docRef.current = next; setDoc(next); save(next) }
  const remember = (before: CanvasDoc) => {
    undo.current.push(before)
    if (undo.current.length > 200) undo.current.shift()
    redo.current = []
    setHistory((h) => h + 1)
  }
  const commit = (next: CanvasDoc, before: CanvasDoc = docRef.current) => {
    if (!editable || next === before) return
    remember(before)
    live(unfoldOnDrop(before, next))
  }
  const run = useRef<CanvasDoc | null>(null)
  const follow = (next: CanvasDoc) => {
    if (!editable) return
    if (run.current !== docRef.current) remember(docRef.current)
    run.current = next
    live(next)
  }
  const settle = useCallback(() => { run.current = null }, [])
  return { doc, setDoc, error, docRef, undo, redo, setHistory, remember, live, commit, follow, settle }
}

function useSyncedDoc(text: string, setSel: Dispatch<SetStateAction<Set<string>>>) {
  const [doc, setDoc] = useState<CanvasDoc>(() => { try { return parseCanvas(text) } catch { return { nodes: [], edges: [] } } })
  const [error, setError] = useState<string | null>(() => { try { parseCanvas(text); return null } catch (e) { return plainError(e).reason ?? "" } })
  const docRef = useRef(doc)
  // oxlint-disable-next-line react/refs -- handlers between renders read the doc they just set, before React draws it
  docRef.current = doc
  const last = useRef(text)
  const [seen, setSeen] = useState(text)
  const [written, setWritten] = useState<string | null>(null)
  if (text !== seen) {
    setSeen(text)
    setWritten(null)
    if (text !== written) {
      try {
        const next = parseCanvas(text)
        setDoc(next)
        setError(null)
        setSel((s) => new Set([...s].filter((id) => next.nodes.some((n) => n.id === id))))
      } catch (e) { setError(plainError(e).reason ?? "") }
    }
  }
  useLayoutEffect(() => { last.current = text }, [text])
  return { doc, setDoc, docRef, error, setWritten, last }
}
