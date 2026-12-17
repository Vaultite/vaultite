import type { IconImages } from "../../../core/imageicons.ts"
import type { IconType } from "./icons"

export const pictures = new WeakMap<IconType, IconImages>()

const paths = new WeakMap<{ path: string }[], globalThis.Map<string, number>>()
export function fileAt<F extends { path: string }>(files: F[], path: string): F | undefined {
  let byPath = paths.get(files)
  if (!byPath) paths.set(files, (byPath = new globalThis.Map(files.map((f, i) => [f.path, i]))))
  const i = byPath.get(path)
  return i === undefined ? undefined : files[i]
}
