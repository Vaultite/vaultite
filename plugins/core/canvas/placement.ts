import { FileText, Globe, Group, StickyNote } from "lucide-react"
import type { DragItem } from "@vaultite"
import type { Box, Pt } from "./geometry"
import { fileSize } from "./look"

export function isWeb(url: string) { try { return ["https:", "http:"].includes(new URL(url).protocol) } catch { return false } }

export const tools = {
  text: { label: "Add card", icon: StickyNote, width: 250, height: 60 },
  file: { label: "Add note or file", icon: FileText, width: 400, height: 400 },
  link: { label: "Add web page", icon: Globe, width: 400, height: 120 },
  group: { label: "Add group", icon: Group, width: 500, height: 360 },
}
export type Kind = keyof typeof tools
export const kinds: Kind[] = ["text", "file", "link", "group"]
export type Placement = { kind: Kind; box: Box; file?: string }
export function placement(item: DragItem, at: Pt, page: { width: number; height: number } = tools.link): Placement | null {
  const kind = item.path ? "file" : kinds.find(k => "canvasKind" in item && k === item.canvasKind)
  if (!kind) return null
  const { width, height } = item.path ? fileSize(item.path) : kind === "link" ? page : tools[kind]
  return { kind, file: item.path, box: { width, height, x: Math.round(at.x - width / 2), y: Math.round(at.y - height / 2) } }
}
