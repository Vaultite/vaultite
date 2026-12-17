import fs from "node:fs"
import path from "node:path"
import { z } from "zod"
import { check } from "../lib.ts"
import { isText } from "../../../core/values.ts"
import { CODES } from "../../../core/plainerror.ts"
import { sourceSnapshot } from "../../../core/appsource.ts"
import { CONTEXT, CONVERTED, LOCALES, catalogFiles, englishOf, inOrder, progress, scan } from "../../i18n.ts"
import { format, type Message } from "../../../web/src/core/i18nformat.ts"
import { pickLanguage, placeholders, readCatalog } from "../../../web/src/core/catalogs.ts"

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
const Raw = z.record(z.string(), z.union([z.string(), z.record(z.string(), z.string())]))
const languages = z.array(z.object({ id: z.string(), name: z.string(), review: z.string().optional() })).parse(JSON.parse(fs.readFileSync(path.join(LOCALES, "languages.json"), "utf8"))).map((l) => l.id)
const catalogs = catalogFiles().map((f) => f.slice(0, -5))
check("i18n: every catalog (web/src/locales/<id>.json) is in languages.json, and every language listed has one",
  JSON.stringify([...catalogs].sort()) === JSON.stringify([...languages].sort()), { catalogs, languages })

const p = progress()
const said = new Map<string, { message: Message; at: string }>()
const clash: string[] = []
for (const s of p.files.flatMap((f) => f.said)) {
  const had = said.get(s.key), at = `${s.file}:${s.line}`
  if (s.text.includes(CONTEXT)) clash.push(`${at}: "${s.text}" has ${CONTEXT}, which the catalogs' keys keep for a context`)
  if (had && JSON.stringify(had.message) !== JSON.stringify(s.message)) clash.push(`${at}: "${s.key}" is ${JSON.stringify(s.message)}, at ${had.at} ${JSON.stringify(had.message)}: one English, one message (tc() tells two apart)`)
  if (!had) said.set(s.key, { message: s.message, at })
}
const loose = p.files.flatMap((f) => f.loose.map((h) => `${h.file}:${h.line}: ${h.text} with computed text: the catalogs can't be checked against it (a literal, or phrase() where it's kept)`))
check("i18n: one English, one message; tc() and phrase() take literal text", !clash.length && !loose.length, [...clash, ...loose])

const snapshot = sourceSnapshot()
const webSrc = fs.readdirSync(path.join(ROOT, "web/src"), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)).map((f) => fs.readFileSync(path.join(ROOT, "web/src", f), "utf8"))
const pluginSrc = fs.readdirSync(path.join(ROOT, "plugins/core")).map((d) => path.join(ROOT, "plugins/core", d, "index.tsx")).filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, "utf8"))
const named = new Set([...snapshot.commands.map((c) => c.name), ...webSrc.flatMap((s) => [...s.matchAll(/nameWhenOn:\s*"([^"]+)"/g)].map((m) => m[1]))])
const drawnBy = new Set([...named, ...Object.values(snapshot.panels).flat().map((x) => x.title),
  ...pluginSrc.flatMap((s) => [...s.matchAll(/\bheading:\s*"([^"]+)"/g)].map((m) => m[1])), ...Object.values(CODES)])

const found: string[] = []
const commandsIn = new Map<string, Set<string>>()
for (const lang of catalogs) {
  const file = `web/src/locales/${lang}.json`, text = fs.readFileSync(path.join(ROOT, file), "utf8"), given = Raw.parse(JSON.parse(text)), c = readCatalog(given)
  const forms = new Intl.PluralRules(lang).resolvedOptions().pluralCategories
  if (!inOrder(text)) found.push(`${file}: not in key order (node tools/i18n.ts --tidy)`)
  for (const k of Object.keys(given)) if (!(k in c)) found.push(`${file}: "${k}" isn't a message (text, or plural forms with other)`)
  const missing = [...said.keys()].filter((k) => !(k in c))
  if (missing.length) found.push(`${file}: lacks ${missing.length}: ${missing.slice(0, 8).map((k) => JSON.stringify(k)).join(", ")}${missing.length > 8 ? "…" : ""} (where: ${said.get(missing[0])!.at})`)
  commandsIn.set(lang, new Set(Object.keys(c).filter((k) => named.has(k) && !said.has(k))))
  for (const [k, m] of Object.entries(c)) {
    const source = said.get(k)?.message ?? (drawnBy.has(k) ? k : undefined)
    if (source === undefined) { found.push(`${file}: "${k}" isn't English the source says (changed or gone there?)`); continue }
    if (isText(source) !== isText(m)) { found.push(`${file}: "${k}" ${isText(source) ? "is text in English, give text" : `is plural in English, give its forms (${forms.join(", ")})`}`); continue }
    if (!isText(m)) { const lacks = forms.filter((f) => !isText(m[f])); if (lacks.length) found.push(`${file}: "${k}" lacks the plural forms ${lacks.join(", ")}`) }
    const want = [...placeholders(source)].sort().join(), got = [...placeholders(m)].sort().join()
    if (want !== got) found.push(`${file}: "${k}" uses {${got}}, English {${want}}`)
  }
}
const allCommands = new Set([...commandsIn.values()].flatMap((s) => [...s]))
for (const [lang, has] of commandsIn) { const lacks = [...allCommands].filter((k) => !has.has(k)); if (lacks.length) found.push(`web/src/locales/${lang}.json: lacks the names other languages give: ${lacks.slice(0, 5).join(", ")}`) }
check("i18n: each language has all the source's text, nothing it no longer says, its plural forms and placeholders", !found.length, found)

const scans = CONVERTED.filter((f) => fs.existsSync(path.join(ROOT, f))).map(scan)
const hard = [...CONVERTED.filter((f) => !fs.existsSync(path.join(ROOT, f))).map((f) => `${f}: listed in web/src/locales/converted.json, but gone`),
  ...scans.flatMap((s) => s.hits.map((h) => `${h.file}:${h.line}: "${h.text}" (through t(), and in each language's catalog)`))]
check("i18n: a converted file (web/src/locales/converted.json) has no hardcoded UI text", !hard.length, hard)
const early = p.files.flatMap((s) => s.atLoad.map((h) => `${h.file}:${h.line}: t("${h.text}") as the module loads: phrase() it there, t() it as the UI draws`))
check("i18n: no t() runs as a module loads (the language isn't loaded yet then)", !early.length, early)
check(`i18n: ${p.converted} UI strings through t(), ${p.left} hardcoded left (${(p.share * 100).toFixed(1)}%: node tools/i18n.ts --files)`, p.converted > 0)
check("i18n: English is the text: a message's English never holds a key's dots", ![...said.keys()].some((k) => /^[a-z]+\.[a-zA-Z]+$/.test(englishOf(said.get(k)!.message))))
