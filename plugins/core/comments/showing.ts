import { dockAtEnd, offerPanel, panelSide, pluginSettings, revealPanel } from "@vaultite"
import { type Comment, pick, viewOf } from "./client"
import { nearest } from "./text"

const settings = pluginSettings<{ show?: string }>("comments")
const inMargin = () => settings.get().show !== "sidebar"
export const useInMargin = () => settings.use().show !== "sidebar"

export const PANEL = "comments:comments"

export function showComment(id: string) {
  pick(id)
  if (!revealPanel(PANEL)) dockAtEnd(PANEL, "right")
}

const PLACED = "vaultite.comments.panel"
export function offerComments() {
  if (inMargin()) return
  if (!panelSide(PANEL)) {
    try { if (localStorage.getItem(PLACED)) return; localStorage.setItem(PLACED, "1") } catch { return }
  }
  offerPanel(PANEL, "right")
}

export function inOrder(all: Comment[], path: string): Comment[] {
  const mine = all.filter((c) => c.path === path)
  const v = viewOf(path), doc = v?.state.doc, text = doc?.toString()
  const at = (c: Comment) => {
    const i = text && c.find ? nearest(text, c.find, c.line) : -1
    if (i >= 0) return i
    return doc && c.line ? doc.line(Math.max(1, Math.min(c.line, doc.lines))).from : (c.line ?? 0) * 1e4
  }
  return mine.map((c) => ({ c, at: at(c) })).sort((a, b) => a.at - b.at || a.c.t - b.c.t).map((x) => x.c)
}
