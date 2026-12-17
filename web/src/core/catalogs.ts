import { isObj, isText } from "../../../core/values.ts"
import type { Catalog, Message } from "./i18nformat.ts"

const isPlural = (v: unknown): v is Exclude<Message, string> => isObj(v) && isText(v.other) && Object.values(v).every(isText)
const isMessage = (v: unknown): v is Message => isText(v) || isPlural(v)
const isEntry = (e: [string, unknown]): e is [string, Message] => isMessage(e[1])

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- this is the parse at the boundary
export const readCatalog = (v: unknown): Catalog => (isObj(v) ? Object.fromEntries(Object.entries(v).filter(isEntry)) : {})

export function pickLanguage(ids: readonly string[], setting: string, wanted: readonly string[]): string {
  const base = (s: string) => s.split("-")[0].toLowerCase()
  const match = (w: string) => ids.find((id) => id.toLowerCase() === w.toLowerCase()) ?? ids.find((id) => base(id) === base(w))
  const own = setting ? match(setting) : undefined
  if (own) return own
  for (const w of wanted) {
    const m = match(w)
    if (m) return m
  }
  return "en"
}

export const placeholders = (m: Message): Set<string> =>
  new Set((isText(m) ? [m] : Object.values(m)).flatMap((s) => [...(s ?? "").matchAll(/\{(\w+)\}/g)].map((x) => x[1])))
