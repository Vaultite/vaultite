import type { z } from "zod"
import type { HunkRow } from "./rows.ts"

export type Hunk = z.infer<typeof HunkRow>

export function privateOf(list: unknown) {
  const out: { folders: string[]; sites: string[]; containers: string[]; apps: string[] } = { folders: [], sites: [], containers: [], apps: [] }
  for (const l of Array.isArray(list) ? list.map(String) : []) {
    const m = /^\s*(site|container|app):\s*(.+?)\s*$/i.exec(l)
    if (!m) { if (l.trim()) out.folders.push(l.trim()); continue }
    const kind = m[1].toLowerCase()
    ;(kind === "site" ? out.sites : kind === "container" ? out.containers : out.apps).push(m[2])
  }
  return out
}

export function isPrivate(path: string, text: string, list: string[]) {
  const folders = privateOf(list).folders
  if (folders.some((f) => { const d = f.trim().replace(/^\/+|\/+$/g, ""); return !!d && (path === d || path.startsWith(`${d}/`)) })) return true
  const fm = /^---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)\s*(?:\r?\n|$)/.exec(text)?.[1]
  return !!fm && /^companion:\s*["']?private["']?\s*$/m.test(fm)
}
