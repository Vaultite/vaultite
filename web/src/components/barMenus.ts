import { EyeOff, PanelBottom, PanelLeft, PanelRight, PanelTop } from "lucide-react"
import { dockAtEnd, sidebarPanels, sideOf } from "@/core/plugins"
import { getPrefs } from "@/core/prefs"
import { barKeys, barOnly, barThings, placeInBar, takeOutOfBars, type BarThing, type SidebarBar as Bar } from "@/core/sidebarbars"
import { checklist, type CheckItem, type MenuItem } from "@/components/ContextMenu"
import { panelMenu } from "@/components/Sidebar"
import { t } from "@/core/i18n"

const OTHER: Record<Bar, Bar> = { header: "foot", foot: "header" }
const ICONS: Record<Bar, typeof PanelTop> = { header: PanelTop, foot: PanelBottom }
const nameOf = (bar: Bar) => t(bar === "header" ? "sidebar.header" : "sidebar.bottomBar")

export function thingMenu(th: BarThing, bar: Bar): MenuItem[] {
  const other = OTHER[bar], own = th.kind === "panel" ? th.of.panel.menu?.() ?? [] : []
  return [
    ...own,
    { label: t(other === "header" ? "sidebar.moveToHeader" : "sidebar.moveToBottomBar"), icon: ICONS[other], sep: own.length > 0, run: () => placeInBar(th.key, other) },
    ...(barOnly(th.key) ? [] : [
      { label: t("sidebar.moveToLeftSidebar"), icon: PanelLeft, run: () => dockAtEnd(th.key, "left") },
      { label: t("sidebar.moveToRightSidebar"), icon: PanelRight, run: () => dockAtEnd(th.key, "right") },
    ]),
    { label: t("sidebar.hideNamed", { name: th.title }), icon: EyeOff, sep: true, run: () => takeOutOfBars(th.key) },
    { label: nameOf(bar), icon: ICONS[bar], sep: true, run: () => {}, items: barMenu(bar) },
  ]
}

export function barMenu(bar: Bar): MenuItem[] {
  const { disabled } = getPrefs()
  const things = barThings(disabled), keys = barKeys(), other = OTHER[bar]
  const docked = new Map(sidebarPanels(disabled).map((p) => [p.key, sideOf(p.key)]))
  const choice = (th: BarThing): CheckItem => {
    const side = docked.get(th.key)
    return { key: th.key, label: th.title, icon: th.icon, hint: keys[other].includes(th.key) ? nameOf(other) : side ? t(side === "left" ? "sidebar.leftSidebar" : "sidebar.rightSidebar") : undefined }
  }
  const all = [...things.values()], here = new Set(keys[bar])
  const offOf = (panels: boolean) => all.flatMap((th) => ((th.kind === "panel") === panels && !here.has(th.key) ? [choice(th)] : []))
  return checklist(`bar:${bar}`, {
    on: keys[bar].flatMap((k) => { const th = things.get(k); return th ? [choice(th)] : [] }),
    off: [offOf(false), offOf(true)],
    set: (k, on, before) => (on ? placeInBar(k, bar, before) : takeOutOfBars(k)),
  })
}

export const barAreaMenu = (bar: Bar) => (): MenuItem[] => {
  const menu = panelMenu(), at = menu.findIndex((m) => m.label === t("sidebar.customizeSidebars"))
  const own: MenuItem = { label: nameOf(bar), icon: ICONS[bar], sep: true, run: () => {}, items: barMenu(bar) }
  return at < 0 ? [...menu, own] : [...menu.slice(0, at), own, { ...menu[at], sep: false }, ...menu.slice(at + 1)]
}
