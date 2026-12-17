import { signal } from "@/core/signal"
import { format, type Catalog, type Message, type Vars } from "@/core/i18nformat"
export type { Message, Vars } from "@/core/i18nformat"

const CONTEXT = "::"

let lang = "en"
let app: Catalog | null = null
const own = new Map<string, Catalog>()
const changed = signal()

export const t = (text: Message, vars?: Vars): string => say(null, text, vars)
export const tc = (context: string, text: Message, vars?: Vars): string => say(null, text, vars, context)
export const phrase = <M extends Message>(text: M): M => text

export function say(ns: string | null, text: Message, vars: Vars = {}, context?: string): string {
  const english = typeof text === "string" ? text : text.other
  const key = context ? `${context}${CONTEXT}${english}` : english
  const found = (ns === null ? undefined : own.get(ns)?.[key]) ?? app?.[key]
  return found === undefined ? format(text, vars, "en") : format(found, vars, lang)
}

export function showLanguage(to: string, catalog: Catalog | null, plugins: Map<string, Catalog>) {
  lang = to
  app = catalog
  own.clear()
  for (const [ns, c] of plugins) own.set(ns, c)
  changed.notify()
}

export const currentLanguage = () => lang
export const useCurrentLanguage = () => changed.use(currentLanguage)
