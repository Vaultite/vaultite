import { Plus } from "lucide-react"
import { isViewOpen, openView, scopedState, type MenuItem } from "@vaultite"
import { containersOf, markOf, sitesTo } from "./containers"
import { canLockNow, containerItems, newContainer } from "./ContainerButton"
import { settings } from "./state"

export const manageContainers = () => openView("sites", { newTab: !isViewOpen(sitesTo(null)) })

export const PICKED = "web-viewer:sites-in"
const pickedNow = () => scopedState<string | null>(PICKED, null)
const containersNow = () => containersOf(settings.get())

export function sitesPanelMenu(): MenuItem[] {
  const c = containersNow().find((x) => x.id === pickedNow().get())
  return [
    { label: "New container…", icon: Plus, run: () => newContainer((n) => pickedNow().set(n.id)) },
    ...(c ? [{ label: c.name, icon: markOf(c), run: () => {}, items: containerItems(c, canLockNow()) }] : []),
  ]
}
