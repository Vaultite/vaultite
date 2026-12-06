import { useSyncExternalStore } from "react"
import { MessageSquareText } from "lucide-react"
import { cn, useFocusedFile } from "@vaultite"
import { getState, subscribe, tintOf } from "./client"

export function CommentsIcon({ className, strokeWidth }: { className?: string; strokeWidth?: number }) {
  const s = useSyncExternalStore(subscribe, getState)
  const { path } = useFocusedFile()
  const mine = s.comments.filter((c) => c.path === path)
  return (
    <span className={cn("relative inline-grid place-items-center", className)} data-comments-rail={mine.length || undefined}>
      <MessageSquareText className="size-full" strokeWidth={strokeWidth} />
      {mine.length > 0 && <span aria-hidden className="absolute -top-[3px] -right-[3px] size-[7px] rounded-full ring-[1.5px] ring-sidebar" style={{ background: tintOf(mine.at(-1)!.agent) }} />}
    </span>
  )
}
