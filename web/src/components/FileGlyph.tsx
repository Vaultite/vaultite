import { useState, type CSSProperties } from "react"
import type { IconType } from "@/core/icons"
import type { GlyphImage } from "@/core/fileimage"
import { iconAt } from "@/components/FileTree"
import { rawUrl, thumbUrl } from "@/components/FileViewers"
import { cn } from "@/lib/utils"

type Props = { className?: string; strokeWidth?: number; style?: CSSProperties }

function Picture({ image, fallback: Icon, className, strokeWidth, style }: Props & { image: GlyphImage; fallback: IconType }) {
  const [step, setStep] = useState(/\.svg$/i.test(image.path) ? 1 : 0)
  if (step > 1) return <Icon className={className} strokeWidth={strokeWidth} style={style} />
  const src = step === 0 ? thumbUrl(image.path, 64, image.v) : rawUrl(image.path, { v: image.v })
  return (
    <img src={src} alt="" aria-hidden loading="lazy" decoding="async" draggable={false} data-file-image={image.round ? "round" : "square"} onError={() => setStep(step + 1)}
      className={cn(className, "object-cover", image.round ? "rounded-full" : "rounded-[3px]")} style={style && { width: style.width, height: style.height }} />
  )
}

export function Glyph({ of, ...props }: Props & { of: { icon: IconType; image?: GlyphImage } }) {
  return of.image ? <Picture key={`${of.image.path}\0${of.image.v}`} {...props} image={of.image} fallback={of.icon} /> : <of.icon {...props} />
}

export function FileGlyph({ path, size = 16, className }: { path: string; size?: number; className?: string }) {
  const given = iconAt(path)
  return <Glyph of={given} className={cn("shrink-0", !given.tint && "text-muted-foreground", className)} strokeWidth={2} style={{ width: size, height: size, color: given.tint }} />
}
