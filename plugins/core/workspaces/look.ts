import { z } from "zod"
import { COLORS, iconImages, isColor, OpError, type OpCtx, type Plugin } from "../../../core/plugins.ts"
import type { Item } from "../../../core/vault.ts"
import { LOOK } from "./blank.ts"

type Field = typeof LOOK[number]
type Look = Partial<Record<Field, string>>
type Patch = Partial<Record<Field, string | null>>

function lookOf(slot: Item | null) {
  const look: Look = {}
  for (const key of LOOK) {
    const value = z.string().trim().safeParse(slot?.[key]).data
    if (value) look[key] = value
  }
  return look
}

export const lookText = ({ icon, tint, container }: Look) =>
  [icon && `icon=${icon}`, tint && `tint=${tint}`, container && `container=${container}`].filter(Boolean).join(" ")

const boxes = (plugin: Plugin) => plugin.ask<string[]>("browser:containers", [])

async function problems({ name, icon, tint, container }: Look, ctx: OpCtx, containers: string[]) {
  const errors = []
  if (name && /[\p{Cc}\p{Zl}\p{Zp}]/u.test(name)) errors.push("name must be one line")
  if (icon?.startsWith("image:")) {
    const paths = iconImages(icon)
    if (!paths) errors.push("icon needs one image path or two separated by | (light first)")
    else for (const file of [paths.light, paths.dark]) {
      if (file && (/\.ico$/i.test(file) || !ctx.vault.others.has(file)))
        errors.push(`icon needs an existing image in the vault (exact path): ${file}`)
    }
  } else if (icon) {
    const names = z.array(z.string()).parse(await ctx.op("icon.list", { filter: icon }))
    if (!names.includes(icon.toLowerCase())) errors.push(`icon '${icon}' is unknown. Search with vau icons or use one emoji or image:<vault path>`)
  }
  if (tint && !isColor(tint)) errors.push(`tint '${tint}' is unknown. Choose ${COLORS.join(", ")}`)
  if (container && !containers.includes(container)) errors.push(containers.length
    ? `container '${container}' is unknown. Choose ${containers.join(", ")}`
    : "container needs the Browser plugin on and a configured container")
  return errors
}

async function contrast(ctx: OpCtx, icon: string) {
  const paths = iconImages(icon)
  if (!paths) return []
  const reply = await ctx.ui({ action: "workspaces:contrast", path: paths.light, dark: paths.dark, timeout: 2 }).catch(() => null)
  if (reply === "visible") return []
  if (reply === "transparent") return ["This image is transparent. Choose a visible icon."]
  if (reply === "light" || reply === "dark") return [`Low contrast on the ${reply} sidebar. Use a ${reply === "dark" ? "lighter" : "darker"} image or a named icon.`]
  const theme = ctx.vault.config("appearance").theme
  const risk = theme === "dark" || theme === "light" ? ` A ${theme} mark may disappear on the ${theme} theme.` : ""
  return [`Could not check image contrast in the app.${risk} Named icons follow the theme.`]
}

async function warnings(look: Look, ctx: OpCtx, containers: string[]) {
  const errors = await problems(look, ctx, containers)
  if (look.icon?.startsWith("image:") && !errors.some((e) => e.startsWith("icon "))) errors.push(...await contrast(ctx, look.icon))
  return errors
}

export async function describeLooks(plugin: Plugin, ctx: OpCtx, slots: (Item | null)[]) {
  const containers = await boxes(plugin)
  return { containers, warnings: await Promise.all(slots.map((slot) => warnings(lookOf(slot), ctx, containers))) }
}

function changes(given: Look, clear: Field[]) {
  const patch: Patch = {}
  for (const key of LOOK) {
    if (clear.includes(key) && given[key] !== undefined) throw new OpError(`cannot set and clear \`${key}\` together`)
    if (clear.includes(key)) patch[key] = null
    else if (given[key] !== undefined) patch[key] = given[key].trim() || null
  }
  if (!Object.keys(patch).length) throw new OpError("give a name, icon, tint, container or fields to clear")
  return patch
}

export function workspaceLook(plugin: Plugin, max: number) {
  plugin.op({
    id: "workspace.look",
    cli: "workspace look",
    mcp: true,
    kind: "write",
    lock: false,
    summary: "Change a workspace's name, icon, tint or Browser container without switching. Only supplied fields change.",
    help: `Clear fields to restore defaults. A blank workspace with no settings becomes unused.
Images keep their colors. Check warnings for visibility on the current sidebar.

  vau workspace look 2 --name Writing --icon pen-line --tint teal
  vau workspace look 2 --icon "image:Art/Mark.png" --clear tint,container
  vau workspace look 2 --icon "image:Art/Ink.svg | Art/Snow.svg"`,
    params: {
      n: { type: "integer", required: true, minimum: 1, maximum: max, description: "workspace number" },
      name: { type: "string", description: "one-line label" },
      icon: { type: "string", description: "icon.list name, one emoji, image:<exact vault path> or image:<light path> | <dark path>" },
      tint: { type: "string", enum: COLORS, description: "sidebar and icon color" },
      container: { type: "string", description: "Browser container id from workspace.list" },
      clear: { type: "array", items: { type: "string", enum: LOOK }, description: "fields to reset" },
    },
    args: ["n"],
    run: async ({ n, clear = [], ...given }, ctx) => {
      const patch = changes(given, clear)
      const containers = await boxes(plugin)
      const errors = await problems(lookOf(patch), ctx, containers)
      if (errors.length) throw new OpError(errors.join("; "), 400, errors)
      const slot = z.looseObject({}).nullable().parse(await ctx.api("PUT", `workspaces/${n}`, patch))
      const look = lookOf(slot)
      return { workspace: n, used: !!slot, ...look, warnings: await warnings(look, ctx, containers) }
    },
    text: (r) => [`${r.workspace}. ${r.used ? r.name ?? "Workspace " + r.workspace : "(unused)"} ${lookText(r)}`.trimEnd(),
      ...r.warnings.map((s) => `  Warning: ${s}`)].join("\n"),
  })
}
