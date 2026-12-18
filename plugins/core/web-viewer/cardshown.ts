import { useEffect, useRef, useState } from "react"
import { notify, notifyError, post, usePane, webPages } from "@vaultite"
import { findOpen, setFindOpen, type Found } from "./FindBar"
import { cards, type CardEvents } from "./cardevents"
import { setFocusedPage, shown, type FindAsk, type Shown } from "./state"
import { NOTHING, type Guest } from "./useguest"

async function clip(id: number) {
  try {
    const page = await webPages!.html(id), r = await post<{ title: string }>("clip", { url: page.url, html: page.html })
    notify(`Saved "${r.title}"`)
  } catch (e) { notifyError(e, "Couldn't save the page") }
}

type Entry = Pick<Shown, "tab" | "container" | "onState" | "find" | "found" | "editStyle" | "focusAddress"> & CardEvents
export function useShown(page: Guest | null, active: boolean, entry: Entry) {
  const { pane, focused } = usePane(), id = page?.id, now = useRef({ page, entry })
  useEffect(() => { now.current = { page, entry } })
  useEffect(() => {
    if (!id) return
    const state = () => now.current.page?.state ?? NOTHING, of = () => now.current.entry
    const { tab, container } = of()
    shown.set(id, { group: pane, tab, container, url: () => state().url, state, onState: (s) => of().onState(s), clip: () => void clip(id), editStyle: () => of().editStyle(),
      find: (how) => of().find(how), found: (a, m) => of().found(a, m), focusAddress: () => of().focusAddress(), inPlayer: () => false })
    cards.set(id, { open: (u, front) => of().open(u, front), leave: () => of().leave(), gone: () => of().gone() })
    return () => { shown.delete(id); cards.delete(id) }
  }, [id, pane])
  useEffect(() => {
    if (!id) return
    setFocusedPage(id, active && focused)
    return () => setFocusedPage(id, false)
  }, [id, active, focused])
}

export function useFind(card: string) {
  const [how, setHow] = useState<{ n: number; how: FindAsk } | null>(null)
  const [at, setAt] = useState<Found | null>(null)
  return { how, at, ask: (h: FindAsk) => { setFindOpen(card, true); setHow((a) => ({ n: (a?.n ?? 0) + 1, how: h })) },
    found: (active: number, matches: number) => { if (findOpen(card)) setAt({ active, matches }) },
    close: () => { setFindOpen(card, false); setHow(null); setAt(null) } }
}
