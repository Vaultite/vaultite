import { isNumber, isText } from "../../../core/values.ts"

export type Message = string | ({ other: string } & Partial<Record<Intl.LDMLPluralRule, string>>)
export type Catalog = Record<string, Message>
export type Vars = Record<string, string | number>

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
