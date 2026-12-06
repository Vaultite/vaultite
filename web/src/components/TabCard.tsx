import { useMemo, useRef, type ReactNode, type RefObject } from "react"
import { useStore } from "@/core/data"
import { placeBelow, placeBesideSidebar, useHoverCard, type HoverShown } from "@/core/hovercard"
import { tabMeta } from "@/core/phoneTabs"
import { focusedPane, panesOf, type Pane, type Tab } from "../../../core/layout.ts"
import { Badged } from "@/components/kit"
import { Captioned, HoverCard } from "@/components/HoverCard"
import { TabPreview } from "@/components/TabPreview"
import type { TabInfo } from "@/components/Tabs"
import { cn } from "@/lib/utils"
import { isFileTarget } from "../../../core/target.ts"

function Face({ pane, shows, own }: { pane: Pane; shows: TabInfo; own: TabInfo }) {
  const { store } = useStore(), Icon = own.icon
  const icon = (
    <Badged on={own.badge}>
      <Icon className={cn("size-3.5 shrink-0", !own.tint && "text-muted-foreground", own.iconClassName)} strokeWidth={2.25} style={own.tint ? { color: own.tint } : undefined} />
    </Badged>
  )
  return <Captioned picture={store && <TabPreview store={store} pane={pane} info={shows} />} icon={icon} title={own.label} about={isFileTarget(pane.to) ? tabMeta(pane.to) : null} />
}

export function TabCard({ shown, chip, tab, info, inSidebar = false }: { shown: HoverShown; chip: RefObject<HTMLElement | null>; tab: Tab; info: (t: Tab | Pane) => TabInfo
  inSidebar?: boolean }) {
  const half = panesOf(tab).find((p) => p.id === shown.part), pane = half ?? focusedPane(tab)
  return (
    <HoverCard shown={shown} anchor={chip} place={inSidebar ? placeBesideSidebar : placeBelow} data-tab-hover-card={tab.id}>
      <Face pane={pane} shows={info(pane)} own={info(half ?? tab)} />
    </HoverCard>
  )
}

export function PaneCard({ shown, chip, pane, info }: { shown: HoverShown; chip: RefObject<HTMLElement | null>; pane: Pane; info: TabInfo }) {
  return (
    <HoverCard shown={shown} anchor={chip} place={placeBesideSidebar} data-pane-hover-card={pane.id}>
      <Face pane={pane} shows={info} own={info} />
    </HoverCard>
  )
}

export function HoverPreview({ to, info, off = false, children }: { to: string | null; info: TabInfo; off?: boolean; children: ReactNode }) {
  const anchor = useRef<HTMLDivElement>(null)
  const { shown, props } = useHoverCard(anchor, { off: off || !to })
  const pane = useMemo(() => ({ id: "", to: to ?? "" }), [to])
  return (
    <div ref={anchor} {...props}>
      {children}
      {shown && to && (
        <HoverCard shown={shown} anchor={anchor} place={placeBesideSidebar} data-target-hover-card={to}>
          <Face pane={pane} shows={info} own={info} />
        </HoverCard>
      )}
    </div>
  )
}
