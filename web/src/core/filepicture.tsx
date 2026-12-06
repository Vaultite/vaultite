import type { CSSProperties } from "react"
import type { LucideIcon } from "lucide-react"
import type { IconType } from "@/core/icons"
import type { GlyphImage } from "@/core/fileimage"
import type { LinkedFile } from "@/core/markdown"
import { getStore } from "@/core/data"
import { fileAt } from "@/core/pages"
import { regionWrappers } from "@/core/plugins"
import { Glyph } from "@/components/FileGlyph"
import { fileIcon, iconAt } from "@/components/FileTree"
import type { VaultFile } from "@/core/files"
import { rawUrl } from "@/components/FileViewers"

const keptPerPicture = new Map<IconType, Map<string, IconType>>()

export function glyphOf(given: { icon: LucideIcon | IconType; image?: GlyphImage }): IconType {
  const { icon, image } = given
  if (!image) return icon
  const byImage = keptPerPicture.get(icon) ?? new Map<string, IconType>()
  keptPerPicture.set(icon, byImage)
  const key = `${image.path}\0${image.v}\0${image.round}`
  const glyph = byImage.get(key) ?? function FilePicture(p: { className?: string; strokeWidth?: number; style?: CSSProperties }) { return <Glyph {...p} of={given} /> }
  byImage.set(key, glyph)
  return glyph
}

export function titleGlyph(path: string, file: VaultFile | undefined, disabled: string[], wrapping: boolean) {
  const given = fileIcon(path, file?.type ?? null, disabled, file)
  return given.image && !(wrapping && regionWrappers(disabled, "note.title").length) ? glyphOf(given) : undefined
}

export function linkedFile(file: string, absolute = false): LinkedFile {
  const s = getStore(), row = s ? fileAt(s.files.files, file) : undefined, { image } = iconAt(file)
  const src = image && rawUrl(image.path, { v: image.v })
  return { type: row?.type ?? null, glyph: image && src ? { src: absolute ? new URL(src, document.baseURI).href : src, round: image.round } : undefined }
}
