import { BarChart3, Brain, Download, Search, Settings } from "lucide-react"
import { commandKeys, dateText, isViewOpen, op, openFile, openPluginSettings, openView, type MenuItem } from "@vaultite"
import { follow } from "../spots"
import { showContext } from "../session"

export const VIEW = "companion-log"
export const openLog = () => openView(VIEW, { newTab: !isViewOpen(VIEW) })

let wanted = 0
const wants = new Set<() => void>()
export const searchWanted = { subscribe: (fn: () => void) => { wants.add(fn); return () => { wants.delete(fn) } }, now: () => wanted }
export function searchLog() {
  openLog()
  wanted++
  for (const fn of wants) fn()
}
export const logInFront = () => !!document.getElementById("main-scroll")?.querySelector("[data-log][data-own]")

export function logMenu(): MenuItem[] {
  return [
    { label: "Usage and limits", icon: BarChart3, run: () => op("companion.page") },
    { label: "What it has in context", icon: Brain, run: () => showContext() },
    { label: "Search the log", icon: Search, hint: commandKeys("companion:search-log") || undefined, keysOf: "companion:search-log", run: searchLog, sep: true },
    { label: "Export the log…", icon: Download, run: () => import("./export").then((m) => m.exportLog()), sep: true },
    { label: "Companion settings", icon: Settings, run: () => openPluginSettings("companion") },
  ]
}

export const time = (t: number) => dateText(t, { hour: "numeric", minute: "2-digit" })
export const jumpTo = (path: string, line?: number) => { openFile(path); follow({ name: "", path, line: line ?? 1 }) }
