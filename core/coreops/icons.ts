import { pageIcons, type PluginDir } from "../appsource.ts"
import { isEmoji } from "../glyph.ts"
import { defineOp } from "../ops.ts"

export function iconList(vaultPlugins: () => PluginDir[]) {
  return defineOp({
    id: "icon.list",
    cli: "icons",
    summary: "Search workspace and page icons by name, including Lucide, app and plugin icons.",
    kind: "read",
    params: { filter: { type: "string", description: "part of a name, or one emoji" } },
    args: ["filter"],
    run: ({ filter }) => {
      const q = filter?.trim().toLowerCase()
      if (q && isEmoji(q)) return [q]
      const all = pageIcons(vaultPlugins())
      return q ? all.filter((s) => s.includes(q)) : all
    },
    text: (r: string[]) => r.join(", ") || "(no matching icons)",
  })
}
