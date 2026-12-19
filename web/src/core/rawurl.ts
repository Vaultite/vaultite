import { localCopy } from "@/core/justsaved"
import { fileAsked } from "@/core/fileasked"

// Safari draws HEIC photos itself; Chrome, and so Electron, doesn't.
const drawsHeic = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg\/|Electron|Android/.test(navigator.userAgent)

/** The address of a file's bytes (a vault path, or an outside file's absolute path). An iPhone photo (HEIC) a browser
 *  can't draw comes as JPEG, made on the server (core/heic.ts); a download is always the file itself. */
export const rawUrl = (path: string, opts: { download?: boolean; v?: number } = {}) =>
  (!opts.download && !opts.v && localCopy(path)) ||
  `api/raw/${encodeURIComponent(path.split("/").pop()!)}?${fileAsked(path)}${opts.download ? "&download=1" : !drawsHeic && /\.(heic|heif)$/i.test(path) ? "&as=jpeg" : ""}${opts.v ? `&v=${opts.v}` : ""}`

export const thumbUrl = (path: string, px: number, v: number) =>
  `api/raw/${encodeURIComponent(path.split("/").pop()!)}?${fileAsked(path)}&thumb=${px}&v=${Math.round(v)}`
