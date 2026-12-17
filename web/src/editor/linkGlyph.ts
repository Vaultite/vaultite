import { Decoration, WidgetType } from "@codemirror/view"
import type { LinkedFile } from "@/core/fileimage"

export type LinkedTarget = LinkedFile & { file: string }

class LinkGlyph extends WidgetType {
  glyph: NonNullable<LinkedFile["glyph"]>; target: string
  constructor(glyph: NonNullable<LinkedFile["glyph"]>, target: string) { super(); this.glyph = glyph; this.target = target }
  eq(o: LinkGlyph) { return o.glyph.src === this.glyph.src && o.glyph.round === this.glyph.round && o.target === this.target }
  toDOM() {
    const img = document.createElement("img")
    Object.assign(img, { className: "link-glyph", src: this.glyph.src, alt: "", loading: "lazy", decoding: "async" })
    if (this.glyph.round) img.dataset.round = ""
    img.dataset.wiki = this.target
    img.setAttribute("aria-hidden", "true")
    return img
  }
  ignoreEvent() { return false }
}

export const linkedOf = (linked: ((target: string) => LinkedTarget | null) | undefined, kind: string | null, target: string) => (kind === null ? null : linked?.(target) ?? null)
export const linkAttrs = (target: string, about: LinkedTarget | null): Record<string, string> =>
  ({ "data-wiki": target.trim(), ...(about && { "data-file": about.file }), ...(about?.type && { "data-type": about.type }) })
export const glyphBefore = (about: LinkedFile | null, target: string, at: number) =>
  (about?.glyph ? [Decoration.widget({ widget: new LinkGlyph(about.glyph, target.trim()), side: -1 }).range(at)] : [])
