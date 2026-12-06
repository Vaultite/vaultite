import fs from "node:fs"
import path from "node:path"
import { z } from "zod"
import { check } from "../lib.ts"
import { isText } from "../../../core/values.ts"
import { CONVERTED, progress, scan } from "../../i18n.ts"
import { sourceSnapshot } from "../../../core/appsource.ts"
import { format, pickLanguage, placeholders, readCatalog, type Catalog } from "../../../web/src/core/i18nformat.ts"

const files = { one: "{count} file", other: "{count} files" }
check("i18n: a message's plural form follows the count in its language, numbers in its digits",
  format(files, { count: 1 }, "en") === "1 file" && format(files, { count: 2 }, "en") === "2 files" && format(files, { count: 1200 }, "de") === "1.200 files"
  && format({ one: "{count} Datei", other: "{count} Dateien" }, { count: 0 }, "de") === "0 Dateien", format(files, { count: 1200 }, "de"))
check("i18n: placeholders are filled by name, and one not given stays as written",
  format("Delete {name}?", { name: "Lighthouse.md" }, "en") === "Delete Lighthouse.md?" && format("Hi {name}", {}, "en") === "Hi {name}")
const ids = ["en", "de", "pt-BR", "tr"]
check("i18n: the language is the setting's, else the system's first the app is in (pt → pt-BR, de-AT → de), else English",
  pickLanguage(ids, "", ["fr-FR", "pt-PT", "de"]) === "pt-BR" && pickLanguage(ids, "", ["de-AT"]) === "de" && pickLanguage(ids, "tr", ["de"]) === "tr"
  && pickLanguage(ids, "", ["ja"]) === "en" && pickLanguage(ids, "xx", ["de"]) === "de")
check("i18n: a catalog file gives only messages", JSON.stringify(readCatalog({ a: "A", b: { one: "x", other: "y" }, c: 3, d: { one: "no other" } })) === JSON.stringify({ a: "A", b: { one: "x", other: "y" } }))

const ROOT = path.resolve(import.meta.dirname, "../../..")
const LOCALES = path.join(ROOT, "web/src/locales")
const Raw = z.record(z.string(), z.union([z.string(), z.record(z.string(), z.string())]))
const raw = (f: string) => Raw.parse(JSON.parse(fs.readFileSync(f, "utf8")))
const languages = z.array(z.object({ id: z.string() })).parse(JSON.parse(fs.readFileSync(path.join(LOCALES, "languages.json"), "utf8"))).map((l) => l.id)
const dirs = fs.readdirSync(LOCALES, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
check("i18n: every language folder is in languages.json and every one listed has a folder",
  JSON.stringify(dirs.filter((d) => d !== "en").sort()) === JSON.stringify([...languages].sort()), { dirs, languages })

function problems(label: string, en: Catalog, file: string): string[] {
  const given = raw(file), tr = readCatalog(given), out: string[] = []
  for (const k of Object.keys(given)) if (!(k in tr)) out.push(`${label}: ${k} isn't a message (text, or plural forms with other)`)
  for (const [k, m] of Object.entries(tr)) {
    const source = en[k]
    if (source === undefined) { out.push(`${label}: ${k} isn't in English (renamed or removed there?)`); continue }
    if (!isText(source) && isText(m)) { out.push(`${label}: ${k} is plural in English, give its forms ({ "one": …, "other": … })`); continue }
    const want = [...placeholders(source)].sort().join(), got = [...placeholders(m)].sort().join()
    if (want !== got) out.push(`${label}: ${k} uses {${got}}, English {${want}}`)
  }
  return out
}

const found: string[] = []
const enAreas = fs.readdirSync(path.join(LOCALES, "en")).filter((f) => f.endsWith(".json"))
const enIndex = fs.readFileSync(path.join(LOCALES, "en/index.ts"), "utf8")
for (const f of enAreas) if (!enIndex.includes(`from "./${f}"`)) found.push(`web/src/locales/en/${f}: not in en/index.ts`)
for (const d of dirs.filter((x) => x !== "en")) {
  for (const f of fs.readdirSync(path.join(LOCALES, d))) {
    if (enAreas.includes(f)) found.push(...problems(`web/src/locales/${d}/${f}`, readCatalog(raw(path.join(LOCALES, "en", f))), path.join(LOCALES, d, f)))
    else found.push(`web/src/locales/${d}/${f}: English has no ${f}`)
  }
}
const PLUGINS = path.join(ROOT, "plugins/core")
for (const id of fs.readdirSync(PLUGINS).filter((x) => fs.existsSync(path.join(PLUGINS, x, "locales")))) {
  const dir = path.join(PLUGINS, id, "locales"), en = readCatalog(raw(path.join(dir, "en.json")))
  for (const f of fs.readdirSync(dir).filter((x) => x !== "en.json")) {
    if (!languages.includes(f.replace(/\.json$/, ""))) found.push(`plugins/core/${id}/locales/${f}: not a language in web/src/locales/languages.json`)
    found.push(...problems(`plugins/core/${id}/locales/${f}`, en, path.join(dir, f)))
  }
  for (const f of fs.readdirSync(path.join(PLUGINS, id), { recursive: true, encoding: "utf8" }).filter((x) => /\.tsx?$/.test(x))) {
    const text = fs.readFileSync(path.join(PLUGINS, id, f), "utf8")
    if (text.includes(`messages("${id}")`)) for (const m of text.matchAll(/\bt\("([^"]+)"/g)) if (!(m[1] in en)) found.push(`plugins/core/${id}/${f}: t("${m[1]}") isn't in its locales/en.json`)
  }
}
check("i18n: the translations agree with English (keys, plural forms, placeholders), and plugins' keys are in their catalogs", !found.length, found)

const WHEN_ON = ".whenOn"
const source = sourceSnapshot().commands
const webSrc = fs.readdirSync(path.join(ROOT, "web/src"), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)).map((f) => fs.readFileSync(path.join(ROOT, "web/src", f), "utf8"))
const nameWhenOn = (id: string) => {
  for (const src of webSrc) {
    const at = src.indexOf(`id: "${id}"`)
    if (at < 0) continue
    const next = src.indexOf("{ id:", at + 1)
    return /nameWhenOn:\s*"([^"]+)"/.exec(src.slice(at, next < 0 ? undefined : next))?.[1]
  }
  return undefined
}
const named = Object.entries(readCatalog(raw(path.join(LOCALES, "en/commands.json")))).flatMap(([k, m]) => {
  const id = k.endsWith(WHEN_ON) ? k.slice(0, -WHEN_ON.length) : k
  const want = k.endsWith(WHEN_ON) ? nameWhenOn(id) : source.find((c) => c.id === id)?.name
  return want === m ? [] : [`web/src/locales/en/commands.json: ${k} is ${JSON.stringify(m)}, its source ${want ? `"${want}"` : "has no such command"}`]
})
check("i18n: en/commands.json names real commands as their source does (`<id>`, `<id>.whenOn` for nameWhenOn)", !named.length, named)

const scans = CONVERTED.filter((f) => fs.existsSync(path.join(ROOT, f))).map(scan)
const loose = [...CONVERTED.filter((f) => !fs.existsSync(path.join(ROOT, f))).map((f) => `${f}: listed in web/src/locales/converted.json, but gone`),
  ...scans.flatMap((s) => s.hits.map((h) => `${h.file}:${h.line}: "${h.text}" (a key in web/src/locales/en/, then t())`))]
check("i18n: a converted file (web/src/locales/converted.json) has no hardcoded UI text", !loose.length, loose)
const early = scans.flatMap((s) => s.atLoad.map((h) => `${h.file}:${h.line}: t("${h.text}") as the module loads: call it as the UI draws`))
check("i18n: no t() runs as a module loads (the language isn't loaded yet then)", !early.length, early)

const p = progress()
check(`i18n: ${p.converted} UI strings through t(), ${p.left} hardcoded left (${(p.share * 100).toFixed(1)}%: node tools/i18n.ts --files)`, p.converted > 0)
