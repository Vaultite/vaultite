import { signal } from "@/core/signal"
import { getPrefs, onPrefs } from "@/core/prefs"
import { format, pickLanguage, readCatalog, type Catalog, type Message, type Vars } from "@/core/i18nformat"
import { EN } from "@/locales/en"
import LANGUAGES from "@/locales/languages.json"
export type { Catalog, Message, Vars } from "@/core/i18nformat"

type Loader = () => Promise<Catalog>
export type Catalogs = Record<string, Catalog | (() => Promise<Catalog>)>
export type Language = { id: string; name: string; review?: string }
export const LANGUAGES_LIST: Language[] = [{ id: "en", name: "English" }, ...LANGUAGES]

type Area = keyof typeof EN
export type Key = { [A in Area]: `${A}.${keyof (typeof EN)[A] & string}` }[Area]

const RIGHT_TO_LEFT = new Set(["ar", "dv", "fa", "he", "ckb", "ps", "sd", "ug", "ur", "yi"])
const NOUNS_CAPITALIZED = new Set(["de", "lb"])
const APP = "app"

const baseName = (file: string) => file.replace(/^.*\//, "").replace(/\.json$/, "")
const folderName = (file: string) => file.replace(/^.*\/([^/]+)\/[^/]+\.json$/, "$1")

const catalogs = new Map<string, Map<string, Catalog>>()
const loaders = new Map<string, Map<string, Loader>>()
const put = (ns: string, language: string, c: Catalog) => {
  const by = catalogs.get(ns) ?? new Map<string, Catalog>()
  catalogs.set(ns, by)
  by.set(language, { ...by.get(language), ...c })
}
const addLoader = (ns: string, language: string, load: Loader) => {
  const by = loaders.get(ns) ?? new Map<string, Loader>()
  loaders.set(ns, by)
  const before = by.get(language)
  by.set(language, before ? () => Promise.all([before(), load()]).then(([a, b]) => ({ ...a, ...b })) : load)
}
const prefixed = (area: string, c: Catalog): Catalog => Object.fromEntries(Object.entries(c).map(([k, m]) => [`${area}.${k}`, m]))

for (const [area, c] of Object.entries(EN)) put(APP, "en", prefixed(area, readCatalog(c)))
for (const [file, load] of Object.entries(import.meta.glob(["../locales/*/*.json", "!../locales/en/*.json"], { import: "default" }))) {
  addLoader(APP, folderName(file), () => load().then((m) => prefixed(baseName(file), readCatalog(m))))
}

export function addCatalogs(plugin: string, files: Catalogs) {
  for (const [file, c] of Object.entries(files)) {
    if (c instanceof Function) addLoader(plugin, baseName(file), () => c().then(readCatalog))
    else put(plugin, baseName(file), readCatalog(c))
  }
}

let lang = "en"
let asked = ""
const loaded = new Set(["en"])
const changed = signal()

export const resolveLanguage = (setting: string) =>
  pickLanguage(LANGUAGES_LIST.map((l) => l.id), setting, typeof navigator === "undefined" ? [] : navigator.languages)

async function load(to: string) {
  if (loaded.has(to)) return
  await Promise.all([...loaders].flatMap(([ns, by]) => {
    const l = by.get(to)
    return l ? [l().then((c) => put(ns, to, c))] : []
  }))
  loaded.add(to)
}

function applyDocument(to: string) {
  if (typeof document === "undefined") return
  document.documentElement.lang = to
  document.documentElement.dir = RIGHT_TO_LEFT.has(to.split("-")[0]) ? "rtl" : "ltr"
}

export async function followLanguage(setting: string) {
  const to = resolveLanguage(setting)
  asked = to
  if (to === lang) return
  try { await load(to) } catch { return }
  if (asked !== to) return
  lang = to
  applyDocument(to)
  changed.notify()
}

export function startLanguage(): Promise<void> {
  applyDocument(lang)
  let last = getPrefs().language
  onPrefs(() => {
    const now = getPrefs().language
    if (now === last) return
    last = now
    void followLanguage(now)
  })
  return followLanguage(last)
}

export const currentLanguage = () => lang
export const useCurrentLanguage = () => changed.use(currentLanguage)
export const onLanguage = changed.subscribe

function lookup(ns: string, key: string): { m: Message; in: string } | null {
  const by = catalogs.get(ns)
  for (const l of [lang, lang.split("-")[0], "en"]) {
    const m = by?.get(l)?.[key]
    if (m !== undefined) return { m, in: l }
  }
  return null
}

const say = (ns: string, key: string, vars: Vars = {}) => {
  const found = lookup(ns, key)
  return found ? format(found.m, vars, found.in) : key
}

export const t = (key: Key, vars?: Vars): string => say(APP, key, vars)

export function tOr(key: string, fallback: string, vars: Vars = {}): string {
  const found = lookup(APP, key)
  return format(found?.m ?? fallback, vars, found?.in ?? "en")
}

export function pluginOr(plugin: string, key: string, fallback: string): string {
  const found = lookup(plugin, key)
  return found ? format(found.m, {}, found.in) : fallback
}

export function messages(plugin: string, own: Catalogs = {}): (key: string, vars?: Vars) => string {
  addCatalogs(plugin, own)
  return (key, vars) => say(plugin, key, vars)
}

export const midSentence = (label: string) =>
  NOUNS_CAPITALIZED.has(lang.split("-")[0]) || /^\p{Lu}{2}/u.test(label) ? label : label.charAt(0).toLocaleLowerCase(lang) + label.slice(1)
