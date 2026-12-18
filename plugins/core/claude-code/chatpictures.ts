import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import readline from "node:readline"
import { z } from "zod"
import { OpError, type Param } from "../../../core/plugins.ts"
import { IMAGE_MAX, IMAGE_TYPES, IMAGES_MAX, type ImageType, imageType } from "./chatlog.ts"
import { NAME } from "./chatwire.ts"

export const IMAGES_PARAM = { type: "array", description: `pictures sent with it (at most ${IMAGES_MAX}, ${IMAGE_MAX >> 20} MB each): {data: base64, type: ${IMAGE_TYPES.join(" | ")}}`,
  items: { type: "object", properties: { data: { type: "string" }, type: { type: "string", enum: IMAGE_TYPES } }, required: ["data", "type"] } } satisfies Param
const EXT: Record<ImageType, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" }
export const IMAGES = path.join(os.tmpdir(), `vaultite-chat-images-${NAME}`)
const IMAGE_DAYS = 1
export const KEEP_IMAGE = { "Cache-Control": "private, max-age=31536000, immutable" }

const BASE64_IMAGE = z.object({ source: z.object({ type: z.literal("base64"), data: z.string() }) })

export function picturesFor(uuid: string, given: unknown): string[] {
  if (given === undefined || given === null) return []
  if (!Array.isArray(given)) throw new OpError("`images`: a list of {data, type}")
  if (given.length > IMAGES_MAX) throw new OpError(`\`images\`: at most ${IMAGES_MAX} a message (${given.length} given)`)
  const pics = given.map((g: { data?: unknown; type?: unknown } | null, i) => {
    const data = typeof g?.data === "string" ? g.data.replace(/\s+/g, "") : "", type = IMAGE_TYPES.find((t) => t === g?.type)
    if (!type) throw new OpError(`\`images\`: picture ${i + 1}'s type is ${IMAGE_TYPES.join(", ")}`)
    if (data.startsWith("data:")) throw new OpError(`\`images\`: picture ${i + 1}'s data is base64 alone, without its data: prefix`)
    const payload = data.replace(/={1,2}$/, "")
    if (!payload || /[^A-Za-z0-9+/]/.test(payload)) throw new OpError(`\`images\`: picture ${i + 1}'s data isn't base64`)
    if (Buffer.byteLength(payload, "base64") > IMAGE_MAX) throw new OpError(`\`images\`: picture ${i + 1} is over ${IMAGE_MAX >> 20} MB`)
    const bytes = Buffer.from(data, "base64"), is = imageType(bytes)
    if (!is) throw new OpError(`\`images\`: picture ${i + 1} isn't a PNG, JPEG, GIF or WebP picture`)
    if (is !== type) throw new OpError(`\`images\`: picture ${i + 1} is ${is}, not ${type}`)
    return { bytes, type }
  })
  if (!pics.length) return []
  fs.mkdirSync(IMAGES, { recursive: true, mode: 0o700 })
  sweep()
  return pics.map((p, n) => {
    const f = path.join(IMAGES, `${uuid}-${n}.${EXT[p.type]}`)
    fs.writeFileSync(f, p.bytes, { mode: 0o600 })
    return f
  })
}
export function pictureFile(entry: string, n: number) {
  for (const ext of Object.values(EXT)) { try { return fs.readFileSync(path.join(IMAGES, `${entry}-${n}.${ext}`)) } catch {} }
  return null
}
export async function pictureIn(file: string | undefined, entry: string, n: number) {
  if (!file) return null
  const lines = readline.createInterface({ input: fs.createReadStream(file, "utf8"), crlfDelay: Infinity })
  try {
    for await (const line of lines) {
      if (!line.includes(entry) || !line.includes('"image"')) continue
      let d: { uuid?: unknown; message?: { content?: unknown }; attachment?: { source_uuid?: unknown; prompt?: unknown } }
      try { d = JSON.parse(line) } catch { continue }
      const content = d.uuid === entry ? d.message?.content : d.attachment?.source_uuid === entry ? d.attachment.prompt : null
      if (!Array.isArray(content)) continue
      const img = BASE64_IMAGE.safeParse(content.filter((c) => c?.type === "image")[n]).data
      return img ? Buffer.from(img.source.data, "base64") : null
    }
  } catch {} finally { lines.close() }
  return null
}
let swept = 0
export function sweep() {
  if (Date.now() - swept < 3600_000) return
  swept = Date.now()
  let names: string[] = []
  try { names = fs.readdirSync(IMAGES) } catch { return }
  for (const name of names) {
    const f = path.join(IMAGES, name)
    try { if (Date.now() - fs.statSync(f).mtimeMs > IMAGE_DAYS * 86400_000) fs.rmSync(f, { force: true }) } catch {}
  }
}
