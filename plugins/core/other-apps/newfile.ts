export function newFilePath(target: string) {
  const parts = target.replace(/\\/g, "/").split("/").filter(Boolean)
  if (!parts.length || parts.some((x) => x.startsWith(".") || x.endsWith("."))) return null
  const path = parts.join("/")
  return /\.\w+$/.test(path) ? path : `${path}.md`
}
