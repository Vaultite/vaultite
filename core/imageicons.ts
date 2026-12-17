import { kindOf } from "./filetypes.ts"

export type IconImages = { light: string; dark?: string }

export function iconImages(name?: string | null): IconImages | null {
  if (!name?.trim().startsWith("image:")) return null
  const paths = name.trim().slice(6).split("|").map((p) => p.trim())
  if (paths.length > 2 || paths.some((p) => kindOf(p) !== "image" || /[:\\]/.test(p) || p.split("/").some((x) => !x || x === "." || x === ".."))) return null
  return { light: paths[0], dark: paths[1] }
}

export const imageName = (light: string, dark?: string) =>
  "image:" + (dark && dark !== light ? light + " | " + dark : light)

export function moveIcon(name: string, moved: (path: string) => string | null): string | null {
  const paths = iconImages(name)
  if (!paths) return name
  const light = moved(paths.light), dark = paths.dark && moved(paths.dark)
  if (light === paths.light && dark === paths.dark) return name
  return light ? imageName(light, dark ?? undefined) : dark ? imageName(dark) : null
}
