import { useCallback, useEffect, useState } from "react"
import type { WebPages } from "@vaultite"

const jpeg = (data: Uint8Array) => URL.createObjectURL(new Blob([new Uint8Array(data)], { type: "image/jpeg" }))

export function usePicture(web: WebPages, card: string, url: string, profile: string) {
  const [picture, setPicture] = useState<{ of: string; src: string | null } | undefined>()
  const of = `${profile} ${url}`
  const put = useCallback((data: Uint8Array | null) => setPicture({ of, src: data && jpeg(data) }), [of])
  const known = picture?.of === of
  useEffect(() => {
    if (known) return
    let gone = false
    void Promise.resolve(web.frame?.(card, url, profile)).then((f) => f?.data ?? null, () => null).then((data) => { if (!gone) put(data) })
    return () => { gone = true }
  }, [web, card, url, profile, known, put])
  const src = picture?.src ?? null
  useEffect(() => () => { if (src) URL.revokeObjectURL(src) }, [src])
  return { src: known ? src : known === false && picture ? null : undefined, put }
}
