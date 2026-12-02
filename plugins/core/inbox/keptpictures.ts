import fs from "node:fs"
import path from "node:path"
import { localDate, type OpCtx, OpError } from "../../../core/plugins.ts"
import { safeName } from "../../../core/vault.ts"
import type { DecisionSpec } from "./decisions.ts"
import { PICTURE } from "./embeds.ts"
import { plugin } from "./server.ts"
import { Uploaded } from "./wire.ts"

const bytesOf = (f: string) => { try { return fs.readFileSync(f) } catch { throw new OpError(`can't read ${f} on this machine`) } }

export async function attach(ctx: OpCtx, file: string, title: string): Promise<string> {
  const name = `${localDate(Date.now())} ${safeName(title).slice(0, 50).trim()} - ${path.basename(file)}`
  return Uploaded.parse(await ctx.op("file.upload", { data: bytesOf(file).toString("base64"), name })).path
}

function vaultPicture(given: string): string {
  if (!PICTURE.test(given)) throw new OpError(`${given}: a picture is a png, jpg, gif, webp, avif, svg or heic`)
  if (path.isAbsolute(given)) { bytesOf(given); return "" }
  const at = fs.existsSync(plugin.vault.abs(given)) ? given : plugin.vault.resolveLink(given)
  if (!at) throw new OpError(`no ${given} in the vault (a file on this machine: its absolute path)`)
  return at
}

export const checkPictures = (specs: DecisionSpec[]) => specs.forEach((d) => [...d.images, ...d.pictures].filter(Boolean).forEach(vaultPicture))

export async function keepPictures(ctx: OpCtx, given: string[], title: string): Promise<string[]> {
  const kept = new Map([["", ""]])
  for (const f of given) if (!kept.has(f)) kept.set(f, vaultPicture(f) || await attach(ctx, f, title))
  return given.map((f) => kept.get(f) ?? "")
}
