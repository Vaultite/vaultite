import { getPrefs, onPrefs } from "@/core/prefs"
import { currentLanguage, say, showLanguage } from "@/core/i18n"
import type { Catalog, Message, Vars } from "@/core/i18nformat"
import { pickLanguage, readCatalog } from "@/core/catalogs"

export type Catalogs = Record<string, Catalog | (() => Promise<Catalog>)>
type Loader = () => Promise<Catalog>

const RIGHT_TO_LEFT = new Set(["ar", "dv", "fa", "he", "ckb", "ps", "sd", "ug", "ur", "yi"])
const APP = ""
const languageOf = (file: string) => file.replace(/^.*\//, "").replace(/\.json$/, "")
const appLoaders = import.meta.glob<unknown>(["../locales/*.json", "!../locales/languages.json", "!../locales/converted.json"], { import: "default" })
const LANGUAGE_IDS = ["en", ...Object.keys(appLoaders).map(languageOf)]

const loaders = new Map<string, Map<string, Loader>>([[APP, new Map(Object.entries(appLoaders).map(([f, load]) => [languageOf(f), () => load().then(readCatalog)]))]])
const loaded = new Map<string, Map<string, Catalog>>()
let asked = ""

export function messages(plugin: string, own: Catalogs = {}): (text: Message, vars?: Vars) => string {
  const ns = `plugin:${plugin}`, by = loaders.get(ns) ?? new Map<string, Loader>()
  loaders.set(ns, by)
  for (const [file, c] of Object.entries(own)) by.set(languageOf(file), c instanceof Function ? () => c().then(readCatalog) : () => Promise.resolve(readCatalog(c)))
  if (currentLanguage() !== "en") void show(currentLanguage())
  return (text, vars) => say(ns, text, vars)
}

export const resolveLanguage = (setting: string) => pickLanguage(LANGUAGE_IDS, setting, typeof navigator === "undefined" ? [] : navigator.languages)

async function catalogsIn(to: string): Promise<Map<string, Catalog>> {
  const out = new Map<string, Catalog>()
  await Promise.all([...loaders].map(async ([ns, by]) => {
    const have = loaded.get(ns) ?? new Map<string, Catalog>(), load = by.get(to)
    loaded.set(ns, have)
    if (load && !have.has(to)) have.set(to, await load())
    const c = have.get(to)
    if (c) out.set(ns, c)
  }))
  return out
}

async function show(to: string) {
  const got = to === "en" ? new Map<string, Catalog>() : await catalogsIn(to)
  if (asked !== to) return
  const app = got.get(APP) ?? null
  got.delete(APP)
  if (typeof document !== "undefined") {
    document.documentElement.lang = to
    document.documentElement.dir = RIGHT_TO_LEFT.has(to.split("-")[0]) ? "rtl" : "ltr"
  }
  showLanguage(to, app, got)
}

function follow(setting: string) {
  const to = resolveLanguage(setting)
  if (to === asked) return Promise.resolve()
  asked = to
  return show(to).catch(() => { if (asked === to) asked = "" })
}

export function startLanguage(): Promise<void> {
  let last = getPrefs().language
  onPrefs(() => {
    const now = getPrefs().language
    if (now === last) return
    last = now
    void follow(now)
  })
  return follow(last)
}
