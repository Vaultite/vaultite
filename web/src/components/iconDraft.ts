import { useMemo, useState } from "react"
import { iconImages, imageName } from "../../../core/imageicons.ts"
import { saveAttachments } from "@/core/conventions"
import { getStore, useStoreWith } from "@/core/data"
import type { IconAsk } from "@/core/iconask"
import { fileAt } from "@/core/pages"
import { rawUrl } from "@/core/rawurl"
import type { CropSource } from "./IconCrop"

export type Mode = "light" | "dark"
export type Draft = string | File
export type Pair = Partial<Record<Mode, Draft>>

async function saveImages(from: string, light: Draft, dark?: Draft) {
  const store = getStore()
  if (!store) throw new Error("The vault is unavailable.")
  const uploads = [light, dark].filter((d): d is File => d instanceof File)
  const saved = uploads.length ? await saveAttachments(store, from, uploads) : []
  const path = (d: Draft) => d instanceof File ? saved.shift()! : d
  return imageName(path(light), dark && path(dark))
}

export function useIconImages(a: IconAsk, onClose: () => void, browse: () => void) {
  const [pair, setPair] = useState<Pair>(() => iconImages(a.current) ?? {})
  const [mode, select] = useState<Mode | undefined>(pair.dark ? "light" : undefined)
  const [crop, setCrop] = useState<CropSource>()
  const path = crop && !(crop instanceof File) ? crop.path : undefined
  const file = useStoreWith((s) => s && path ? fileAt(s.files.others, path) : undefined)
  const src = file && rawUrl(file.path, { v: file.mtime })
  const active = mode && pair[mode]
  const current = active && !(active instanceof File) ? imageName(active) : mode ? undefined : a.current
  const save = async (light: Draft, dark?: Draft) => {
    const id = await saveImages(a.imageFor ?? "", light, dark)
    onClose()
    a.onPick(id)
  }
  const framed = async (draft: Draft) => {
    if (!mode) return save(draft)
    setPair({ ...pair, [mode]: draft })
    select(mode === "light" ? "dark" : "light")
    setCrop(undefined)
    browse()
  }
  const commit = async () => { if (pair.light && pair.dark) await save(pair.light, pair.dark) }
  const source = useMemo(() => path && src ? { path, src } : crop, [path, src, crop])
  const editor = source && { key: src, props: { source, mode, onCancel: () => setCrop(undefined), onPick: framed } }
  return { current, setCrop, editor, controls: { pair, mode, select, save: commit }, mode }
}
