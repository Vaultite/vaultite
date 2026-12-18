import { IconSlot } from "@/core/imageicon"
import { namedIcon } from "@/core/pages"
import { cn } from "@/lib/utils"

export function ColorMark({ color, icon, dot = "size-2", glyph = "size-3.5" }: { color: string; icon?: string; dot?: string; glyph?: string }) {
  const Icon = namedIcon(icon)
  return Icon
    ? <span aria-hidden data-color-mark={icon} className={cn("grid shrink-0 place-items-center", glyph)}>
      <IconSlot icon={Icon} fallback={<circle cx="12" cy="12" r="7" fill={color} stroke="none" />} className="size-full" strokeWidth={2} style={{ color }} />
    </span>
    : <span aria-hidden data-color-mark="" className={cn("shrink-0 rounded-full", dot)} style={{ background: color }} />
}
