import { useEffect, useRef } from "react"
import type { WebPages } from "@vaultite"
import { setTitle } from "./state"
import { NOTHING, type Guest } from "./useguest"

const SETTLED_MS = 800
const http = (u: string) => /^https?:\/\//i.test(u)

type Moves = { page: Guest | null; url: string; active: boolean; move: (to: string) => void }

export function useMoves(web: WebPages, { page, url, active, move }: Moves) {
  const told = useRef(url), used = useRef(false), now = useRef({ move, page })
  useEffect(() => { now.current = { move, page } })
  const id = page?.id, { url: at, title, loading, error, opened } = page?.state ?? NOTHING
  const followed = !loading && !error && !opened && http(at)
  useEffect(() => { used.current = false }, [id])
  useEffect(() => { if (active && id) used.current = true }, [active, id])
  useEffect(() => {
    if (url === told.current) return
    told.current = url
    const p = now.current.page
    if (p && p.state.url !== url) void web.go(p.id, "load", url)
  }, [web, url])
  useEffect(() => { if (http(at)) setTitle(at, title) }, [at, title])
  useEffect(() => {
    if (!used.current || !followed || at === told.current) return
    const t = setTimeout(() => { told.current = at; now.current.move(at) }, SETTLED_MS)
    return () => clearTimeout(t)
  }, [at, followed])
  const go = (to: string) => {
    told.current = to
    now.current.move(to)
    if (id) void web.go(id, "load", to).then(() => web.go(id, "focus"))
  }
  return go
}

type Pictures = { page: Guest | null; url: string; active: boolean; take: (shot: Uint8Array | null) => void }
export function usePictures(web: WebPages, { page, url, active, take }: Pictures) {
  const id = page?.id, ready = !!page?.state.painted && !page.state.loading && !active
  useEffect(() => {
    if (!id || !ready) return
    let gone = false
    const t = setTimeout(() => void Promise.resolve(web.cardPicture?.(id, url)).then((shot) => { if (!gone) take(shot ?? null) }, () => {}), SETTLED_MS)
    return () => { gone = true; clearTimeout(t) }
  }, [web, id, url, ready, take])
}
