import { imageName } from "../../../core/imageicons.ts"
import { imageOf } from "@/core/fileimage"
import { rawUrl } from "@/core/rawurl"
import { ICONS_GROUP, RECENT_GROUP, sectionsFor, type Catalog, type Glyph, type Section } from "@/core/glyphs"

export type Source = "All" | "Icons" | "Emoji" | "Images"
type FileRow = { path: string; mtime: number }

const iconSets = {
  "Work & study": "briefcase building presentation calendar calendar-days clock notebook-text book book-open library graduation-cap school pencil paperclip folder folder-open files inbox mail clipboard-list list-checks square-check target chart-column chart-pie wallet calculator",
  "Home & life": "house bed lamp sofa cooking-pot coffee apple pizza shopping-bag shirt dog cat heart users baby gift cake bike dumbbell footprints activity heart-pulse brain face-slightly-smiling",
  "Art & technology": "palette brush pen-tool camera film music headphones mic guitar clapperboard gamepad-2 monitor laptop smartphone keyboard terminal code code-xml folder-git-2 bot cpu database server globe wifi",
  "Nature & travel": "sun moon star sparkles cloud snowflake flame leaf flower-2 trees mountain tent tree-palm waves-horizontal bird fish shell map compass map-pin car train-front plane sailboat earth rocket",
  "Shapes & symbols": "circle square triangle hexagon diamond gem box layers shapes bookmark flag tag pin key lock shield eye bell search lightbulb trophy crown infinity puzzle zap",
}

function groupBy<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const name = key(item)
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(item)
  }
  return groups
}

function groupIcons(icons: Glyph[]) {
  const byName = new Map(icons.map((g) => [g.id, g]))
  const groups: Section[] = []
  for (const [name, ids] of Object.entries(iconSets)) {
    const items = ids.split(" ").flatMap((id) => {
      const g = byName.get(id)
      byName.delete(id)
      return g ? [g] : []
    })
    if (items.length) groups.push({ name, items })
  }
  const rest = groupBy([...byName.values()].sort((a, b) => a.id.localeCompare(b.id)), (g) => g.id[0].toUpperCase())
  for (const [name, items] of rest) groups.push({ name, items })
  return groups
}

function picture(f: FileRow): Glyph {
  const { path, mtime } = f
  return { id: imageName(path), name: path, kind: "image", group: "Images", words: [],
    image: { path, src: rawUrl(path, { v: mtime }), v: mtime, round: false } }
}

export function pictures(files: FileRow[]) {
  return files.filter((f) => imageOf(f, () => f)).sort((a, b) => b.mtime - a.mtime)
}

export function iconGroups(c: Catalog, q: string, source: Source, files: FileRow[], cols: number,
  opts: Parameters<typeof sectionsFor>[2]): Section[] {
  const query = q.trim().toLowerCase()
  const current = opts.current?.startsWith("image:") ? files.find((f) => imageName(f.path) === opts.current) : undefined
  const base = sectionsFor(c, q, { ...opts, current: opts.current?.startsWith("image:") ? undefined : opts.current })
  if (source === "Icons") return query ? base.filter((s) => s.name === ICONS_GROUP) : groupIcons(c.icons)
  if (source === "Emoji") return base.filter((s) => s.name !== RECENT_GROUP && s.name !== ICONS_GROUP)
  const matches = query.startsWith(":") ? [] : files.filter((f) => f.path.toLowerCase().includes(query))
  if (source === "Images") {
    const folders = groupBy(matches, (f) => f.path.slice(0, f.path.lastIndexOf("/") + 1) || "/")
    return Array.from(folders, ([name, rows]) => ({ name, items: rows.map(picture) }))
  }
  return overview(c, base, query, current, matches, cols, opts)
}

function overview(c: Catalog, base: Section[], query: string, current: FileRow | undefined, matches: FileRow[], cols: number,
  opts: Parameters<typeof sectionsFor>[2]): Section[] {
  const groups = query ? base : base.filter((s) => s.name === RECENT_GROUP || s.name === ICONS_GROUP)
  if (!query) {
    if (current && groups[0]) {
      const items = groups[0].items
      groups[0] = { ...groups[0], items: [...items.slice(0, opts.none ? 1 : 0), picture(current), ...items.slice(opts.none ? 1 : 0)] }
    }
    if (opts.emoji) {
      const ids = "😀 💻 📚 🌱 🎨 🚀 ☕ 🧠 🎧 ✨ 🌊 🔥 💡 🪴 🎯 🌙 📷 🐈 🌻 🏔️ 🪐 🧩 🎸 💜".split(" ")
      groups.push({ name: "Emoji", items: ids.flatMap((id) => c.byId.get(id) ?? []) })
    }
  }
  if (matches.length) groups.push({ name: "Vault images", items: matches.slice(0, cols).map(picture) })
  return groups.map((s) => ({ ...s, items: s.items.slice(0, s.name === RECENT_GROUP ? cols : 2 * cols) }))
}
