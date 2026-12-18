import type { ReactNode } from "react"
import { webPages } from "@/core/desktop"
import { active, usePluginsVersion } from "@/core/plugins"
import { usePrefs } from "@/core/prefs"

/** A web page in a card: `card` keys its history and picture on this machine, `container` is an id, a name or "" (none),
 *  `children` show while it has neither page nor picture, and Esc in the page is `onLeave`. */
export type WebCardProps = {
  card: string
  url: string
  container?: string
  active: boolean
  children: ReactNode
  onMove: (url: string, container?: string) => void
  onContainer: (container: string) => void
  onOpen: (url: string, container: string, front: boolean) => void
  onLeave: () => void
}

/** Draws a live web page in a card (the Browser's `webCard`); null in a browser, on a phone and with the Browser off. */
export function useWebCard(): ((props: WebCardProps) => ReactNode) | null {
  const { disabled } = usePrefs()
  usePluginsVersion()
  return webPages?.card ? active(disabled).find((p) => p.webCard)?.webCard ?? null : null
}
