import type { ComponentProps } from "react"
import type { IconType } from "@/core/icons"
import { imageOf, type GlyphImage, type LinkedFile } from "@/core/fileimage"
import { getStore } from "@/core/data"
import { fileAt } from "@/core/pages"
import { fileIcon, iconAt } from "@/components/FileTree"
import type { VaultFile } from "@/core/files"
import type { FileIcon } from "@/core/define"
import { rawUrl } from "@/components/FileViewers"
import { Picture } from "@/components/FileGlyph"

export type DrawnIcon = { icon: IconType; tint?: string; image?: GlyphImage }

export function pictureOf(given: FileIcon["image"]) {
  const s = getStore()
  return s ? imageOf(given, (p) => fileAt(s.files.others, p) ?? fileAt(s.files.files, p)) : undefined
}

const kept = new Map<IconType, Map<string, IconType>>()

export function withPicture(icon: IconType, image: GlyphImage): IconType {
  const byImage = kept.get(icon) ?? new Map<string, IconType>()
  kept.set(icon, byImage)
  const key = `${image.path}\0${image.v}\0${image.round}`
  const drawn = byImage.get(key) ?? function FilePicture(p: Omit<ComponentProps<typeof Picture>, "image" | "fallback">) { return <Picture {...p} image={image} fallback={icon} /> }
  byImage.set(key, drawn)
  return drawn
}

export function titlePicture(path: string, file: VaultFile | undefined, disabled: string[]) {
  const given = fileIcon(path, file?.type ?? null, disabled, file)
  return given.image ? given.icon : undefined
}

export function linkedFile(file: string, absolute = false): LinkedFile {
  const s = getStore(), row = s ? fileAt(s.files.files, file) : undefined, { image } = iconAt(file)
  const src = image && rawUrl(image.path, { v: image.v })
  return { type: row?.type ?? null, glyph: image && src ? { src: absolute ? new URL(src, document.baseURI).href : src, round: image.round } : undefined }
}
