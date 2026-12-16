import { esc } from "./sanitize"

export type GlyphImage = { path: string; round: boolean; v: number }

const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg|bmp|heic|heif)$/i

export function imageOf(given: { path: string; round?: boolean } | undefined, find: (path: string) => { path: string; mtime: number } | undefined): GlyphImage | undefined {
  const f = given && IMAGE.test(given.path) ? find(given.path) : undefined
  return f ? { path: f.path, v: f.mtime, round: !!given?.round } : undefined
}

export type LinkedFile = { type: string | null; glyph?: { src: string; round: boolean } }

const linkGlyph = (g: NonNullable<LinkedFile["glyph"]>) =>
  `<img class="link-glyph"${g.round ? " data-round" : ""} src="${esc(g.src)}" alt="" aria-hidden="true" loading="lazy" decoding="async">`

export function aboutFile(file: string | undefined, linked: ((file: string) => LinkedFile | null) | undefined, embed: boolean) {
  const about = file && linked ? linked(file) : null
  const data = file ? ` data-file="${esc(file)}"${about?.type ? ` data-type="${esc(about.type)}"` : ""}` : ""
  return { data, glyph: about?.glyph && !embed ? linkGlyph(about.glyph) : "" }
}
