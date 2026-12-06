export type GlyphImage = { path: string; round: boolean; v: number }

const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg|bmp|heic|heif)$/i

export function imageOf(given: { path: string; round?: boolean } | undefined, find: (path: string) => { path: string; mtime: number } | undefined): GlyphImage | undefined {
  const f = given && IMAGE.test(given.path) ? find(given.path) : undefined
  return f ? { path: f.path, v: f.mtime, round: !!given?.round } : undefined
}
