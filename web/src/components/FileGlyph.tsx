import { IconSlot } from "@/core/imageicon"
import { useState, type CSSProperties } from "react"
import type { IconType } from "@/core/icons"
import type { GlyphImage } from "@/core/fileimage"
import { rawUrl, thumbUrl } from "@/components/FileViewers"
import { iconAt } from "@/components/FileTree"
import { cn } from "@/lib/utils"

type Props = { className?: string; strokeWidth?: number; style?: CSSProperties }

export function Picture({ image, fallback: Icon, className, strokeWidth, style }: Props & { image: GlyphImage; fallback: IconType }) {
  const start = /\.svg$/i.test(image.path) ? 1 : 0
  const [step, setStep] = useState(start)
  const key = image.path + ":" + image.v
  const [previous, setPrevious] = useState(key)
  if (previous !== key) { setPrevious(key); setStep(start) }
  if (step > 1) return <Icon className={className} strokeWidth={strokeWidth} style={style} />
  const src = step === 0 ? thumbUrl(image.path, 64, image.v) : rawUrl(image.path, { v: image.v })
  return (
    <img key={src} src={src} alt="" aria-hidden loading="lazy" decoding="async" draggable={false} data-file-image={image.round ? "round" : "square"} onError={() => setStep(step + 1)}
      className={cn(className, "object-cover", image.round ? "rounded-full" : "rounded-[3px]")} style={style && { width: style.width, height: style.height }} />
  )
}

export function FileGlyph({ path, size = 16, className }: { path: string; size?: number; className?: string }) {
  const { icon: Icon, tint } = iconAt(path)
  return <IconSlot key={path} icon={Icon} className={cn("shrink-0", !tint && "text-muted-foreground", className)} strokeWidth={2} style={{ width: size, height: size, color: tint }} />
}
