import { useEffect, useRef, useState } from "react"
import type { WebPages, WebPageState } from "@vaultite"
import { takeUnheard } from "./state"

export type Guest = { id: number; state: WebPageState }
export const NOTHING: WebPageState = { url: "", title: "", back: false, forward: false, loading: false }
const JUST_CAME_MS = 3000

export function useGuest(web: WebPages, { wants, url, profile, card, left }: { wants: boolean; url: string; profile: string; card: string; left: (shot: Uint8Array | null) => void }) {
  const [ticket, setTicket] = useState<string | null>(null)
  const [page, setPage] = useState<Guest | null>(null)
  const [again, setAgain] = useState(0)
  const now = useRef({ url, left }), leaving = useRef<Promise<void>>(Promise.resolve()), came = useRef(0)
  useEffect(() => { now.current = { url, left } })
  useEffect(() => {
    if (!wants || !web.card || !web.cardPage) return
    const { card: ask, cardPage } = web
    let gone = false, id = 0
    const leave = async () => {
      const shot = id ? await web.cardClose?.(id, now.current.url).catch(() => null) ?? null : null
      setTicket(null)
      setPage(null)
      if (shot) now.current.left(shot)
    }
    const arrive = async () => {
      await leaving.current
      if (gone) return
      const t = await ask(now.current.url, profile, card)
      if (gone) return
      setTicket(t)
      const p = await cardPage(t)
      id = p.id
      came.current = Date.now()
      if (gone) return leave()
      setPage({ id, state: takeUnheard(id) ?? p.state })
    }
    const coming = arrive().catch(() => { setTicket(null) })
    return () => { gone = true; leaving.current = id ? leave() : coming }
  }, [web, wants, profile, card, again])
  const ended = () => {
    setTicket(null)
    setPage(null)
    if (Date.now() - came.current > JUST_CAME_MS) setAgain((n) => n + 1)
  }
  const setState = (state: WebPageState) => setPage((p) => p && { ...p, state })
  return { ticket, page, id: page?.id ?? 0, state: page?.state ?? NOTHING, setState, gone: ended }
}
