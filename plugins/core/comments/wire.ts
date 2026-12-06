import type { Change } from "./text.ts"
import { type Comment, isKind, type Reply } from "./types.ts"

/* oxlint-disable anti-slop/no-runtime-typeof, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type -- the live socket's parser in the app's first load, where zod would add ~90 KB */
export type Rec = Record<string, unknown>
export const isRec = (v: unknown): v is Rec => !!v && typeof v === "object" && !Array.isArray(v)
const str = (v: unknown) => (typeof v === "string" ? v : undefined)
const num = (v: unknown) => (typeof v === "number" ? v : undefined)
const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined)
const oneOf = <T extends string>(xs: readonly T[], v: unknown) => xs.find((x) => x === v)
const each = <T>(v: unknown, read: (o: Rec) => T | null): T[] => (Array.isArray(v) ? v.flatMap((x) => { const y = isRec(x) ? read(x) : null; return y === null ? [] : [y] }) : [])
const listOf = <T>(v: unknown, read: (o: Rec) => T | null): T[] | undefined => (Array.isArray(v) ? each(v, read) : undefined)
function defined<T extends object>(o: T): T {
  for (const [k, v] of Object.entries(o)) if (v === undefined) Reflect.deleteProperty(o, k)
  return o
}

const reply = (o: Rec): Reply | null => {
  const by = oneOf(["user", "agent", "guest"], o.by), text = str(o.text)
  return by && text !== undefined ? defined({ by, text, name: str(o.name), t: num(o.t) }) : null
}
const change = (o: Rec): Change | null => {
  const id = str(o.id), find = str(o.find), text = str(o.text), line = num(o.line)
  return id !== undefined && find !== undefined && text !== undefined && line !== undefined ? defined({ id, find, text, line, intent: str(o.intent), stale: bool(o.stale) }) : null
}
export function commentOf(o: Rec): Comment | null {
  const id = str(o.id), kind = isKind(o.kind) ? o.kind : undefined, agent = str(o.agent), t = num(o.t)
  if (id === undefined || !kind || agent === undefined || t === undefined) return null
  return defined({ id, kind, agent, t, path: str(o.path), line: num(o.line), find: str(o.find), text: str(o.text), replace: str(o.replace), replies: listOf(o.replies, reply),
    changes: listOf(o.changes, change), took: num(o.took), left: num(o.left), by: oneOf(["user", "guest"], o.by), tint: str(o.tint), ask: str(o.ask),
    dismissed: num(o.dismissed), orphaned: bool(o.orphaned) })
}
export const commentsOf = (v: unknown) => each(v, commentOf)
