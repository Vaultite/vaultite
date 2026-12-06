import { z } from "zod"

const Size = { cols: z.number(), rows: z.number() }
const NullBeforeItsFontIsMeasured = z.number().nullish()

export const FromPage = z.discriminatedUnion("t", [
  z.object({ t: z.literal("resize"), cols: NullBeforeItsFontIsMeasured, rows: NullBeforeItsFontIsMeasured, cw: NullBeforeItsFontIsMeasured, ch: NullBeforeItsFontIsMeasured }),
  z.object({ t: z.literal("ack"), n: z.number().int().nonnegative() }),
  z.object({ t: z.literal("close") }),
  z.object({ t: z.literal("upload"), id: z.string(), name: z.string(), data: z.string(), last: z.boolean() }),
])
export type FromPage = z.infer<typeof FromPage>

export const ToPage = z.discriminatedUnion("t", [
  z.object({ t: z.literal("attached"), fresh: z.boolean(), scrollback: z.number().optional(), started: z.string().optional() }),
  z.object({ t: z.literal("size"), ...Size }),
  z.object({ t: z.literal("blocked") }),
  z.object({ t: z.literal("uploaded"), path: z.string() }),
  z.object({ t: z.literal("unreachable"), label: z.string().optional(), reason: z.string().optional(), machine: z.string().optional(), backend: z.string().optional() }),
  z.object({ t: z.literal("refused"), reason: z.string().optional() }),
  z.object({ t: z.literal("gone"), ended: z.boolean().optional() }),
  z.object({ t: z.literal("exit"), code: z.number().optional(), signal: z.number().optional(), lost: z.boolean().optional(), ended: z.boolean().optional() }),
])
export type ToPage = z.infer<typeof ToPage>

export const toPage = (m: ToPage) => JSON.stringify(m)
export const fromPage = (m: FromPage) => JSON.stringify(m)

export function readFromPage(text: string): FromPage | null {
  try { return FromPage.safeParse(JSON.parse(text)).data ?? null } catch { return null }
}
export function readToPage(text: string): ToPage | null {
  try { return ToPage.safeParse(JSON.parse(text)).data ?? null } catch { return null }
}
