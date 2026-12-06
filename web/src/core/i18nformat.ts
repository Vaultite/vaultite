import { isNumber, isObj, isText } from "../../../core/values.ts"

export type Message = string | ({ other: string } & Partial<Record<Intl.LDMLPluralRule, string>>)
export type Catalog = Record<string, Message>
export type Vars = Record<string, string | number>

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

const plurals = new Map<string, Intl.PluralRules>()
const numbers = new Map<string, Intl.NumberFormat>()
const pluralOf = (l: string) => plurals.get(l) ?? plurals.set(l, new Intl.PluralRules(l)).get(l)!
const numberOf = (l: string) => numbers.get(l) ?? numbers.set(l, new Intl.NumberFormat(l)).get(l)!

const formOf = (m: Message, count: string | number | undefined, language: string) =>
  isText(m) ? m : (isNumber(count) ? m[pluralOf(language).select(count)] : undefined) ?? m.other

export function format(m: Message, vars: Vars, language: string): string {
  return formOf(m, vars.count, language).replace(/\{(\w+)\}/g, (all, name: string) => {
    const v = vars[name]
    if (v === undefined) return all
    return isNumber(v) ? numberOf(language).format(v) : v
  })
}

export const placeholders = (m: Message): Set<string> =>
  new Set((isText(m) ? [m] : Object.values(m)).flatMap((s) => [...(s ?? "").matchAll(/\{(\w+)\}/g)].map((x) => x[1])))
