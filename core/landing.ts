import fs from "node:fs"
import path from "node:path"

const tops = new Map<string, string>()
function topOf(root: string) {
  let top = tops.get(root)
  if (top === undefined) {
    try { top = fs.realpathSync.native(root) } catch { return path.resolve(root) }
    tops.set(root, top)
  }
  return top
}

export type Landing = { rel: string | null; linked: boolean }

export function landing(root: string, rel: string): Landing {
  const top = topOf(root), rest: string[] = []
  let at = path.join(top, ...rel.split("/"))
  for (;;) {
    let real: string
    try { real = fs.realpathSync.native(at) } catch {
      if (at === top || path.dirname(at) === at) return { rel, linked: false }
      rest.unshift(path.basename(at))
      at = path.dirname(at)
      continue
    }
    const to = path.relative(top, path.join(real, ...rest))
    if (to.startsWith("..") || path.isAbsolute(to)) return { rel: null, linked: true }
    const landed = to.split(path.sep).join("/")
    return { rel: landed, linked: landed !== rel }
  }
}
