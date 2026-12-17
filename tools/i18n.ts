import fs from "node:fs"
import path from "node:path"
import { parseAst } from "rolldown/parseAst"
import type { ESTree } from "rolldown/utils"
import { z } from "zod"
import { isObj, isText } from "../core/values.ts"
import type { Message } from "../web/src/core/i18nformat.ts"
import { readCatalog } from "../web/src/core/catalogs.ts"

const ROOT = path.dirname(import.meta.dirname)
export const LOCALES = path.join(ROOT, "web/src/locales")
export const CONTEXT = "::"

export const CONVERTED: readonly string[] = z.array(z.string()).parse(JSON.parse(fs.readFileSync(path.join(LOCALES, "converted.json"), "utf8")))

const UI_PROPS = new Set(["label", "title", "sub", "placeholder", "kicker", "heading", "hint", "tip", "aria-label", "data-tip", "alt", "detail", "empty", "nameWhenOn", "confirm", "message", "body"])
const UI_CALLS = new Set(["notify", "notifyError", "errorText", "confirmDialog"])
const NAMES = new Set(["Vaultite", "Obsidian", "Aa", "macOS", "Claude", "Codex", "Markdown", "CSS", "MCP", "OK"])
const OURS = /import\s*\{[^}]*\b(t|tc|phrase)\b[^}]*\}\s*from\s*"(@\/core\/i18n|@vaultite)"/

export type Hit = { file: string; line: number; text: string }
export type Said = Hit & { key: string; message: Message }
export type Scan = { hits: Hit[]; atLoad: Hit[]; said: Said[]; loose: Hit[] }

const isAstNode = (v: unknown): v is ESTree.Node => isObj(v) && isText(v.type) && Number.isInteger(v.start)

function isWords(s: string): boolean {
  const x = s.trim()
  if (!/[A-Za-z]{2}/.test(x) || NAMES.has(x)) return false
  return !/^[\w.:/#@-]+$/.test(x) || /^[A-Z][a-z]+$/.test(x)
}

function propName(n: ESTree.Node | null | undefined): string | null {
  if (!n) return null
  if (n.type === "Identifier" || n.type === "JSXIdentifier") return n.name
  if (n.type === "Literal") return isText(n.value) ? n.value : null
  return n.type === "JSXNamespacedName" ? `${n.namespace.name}:${n.name.name}` : null
}
const calleeName = (n: ESTree.Node): string | null => (n.type === "Identifier" ? n.name : n.type === "MemberExpression" ? propName(n.property) : null)

function textOf(n: ESTree.Node | null | undefined): string | null {
  if (!n) return null
  switch (n.type) {
    case "Literal": return isText(n.value) ? n.value : null
    case "TemplateLiteral": return n.quasis.map((q) => q.value.cooked ?? "").join(" ")
    case "JSXExpressionContainer": return n.expression.type === "JSXEmptyExpression" ? null : textOf(n.expression)
    case "ConditionalExpression": return [textOf(n.consequent), textOf(n.alternate)].filter((x) => x && isWords(x)).join(" ") || null
    case "LogicalExpression": return textOf(n.right)
    default: return null
  }
}

function shownText(n: ESTree.Node): string | null {
  if (n.type === "JSXText") return n.value
  if (n.type === "JSXAttribute") return UI_PROPS.has(propName(n.name) ?? "") ? textOf(n.value) : null
  if (n.type === "Property") return !n.computed && UI_PROPS.has(propName(n.key) ?? "") ? textOf(n.value) : null
  if (n.type === "JSXExpressionContainer") return n.expression.type === "Literal" || n.expression.type === "TemplateLiteral" ? textOf(n.expression) : null
  return null
}

function messagesOf(n: ESTree.Node): Message[] | null {
  if (n.type === "Literal") return isText(n.value) ? [n.value] : null
  if (n.type === "ConditionalExpression") { const a = messagesOf(n.consequent), b = messagesOf(n.alternate); return a && b ? [...a, ...b] : null }
  if (n.type === "LogicalExpression") return messagesOf(n.right)
  if (n.type !== "ObjectExpression") return null
  const forms: Record<string, string> = {}
  for (const p of n.properties) {
    if (p.type !== "Property" || p.value.type !== "Literal" || !isText(p.value.value)) return null
    const k = propName(p.key)
    if (k) forms[k] = p.value.value
  }
  return isText(forms.other) ? [{ ...forms, other: forms.other }] : null
}
export const englishOf = (m: Message) => (isText(m) ? m : m.other)
const keyOf = (m: Message, context: string) => (context ? `${context}${CONTEXT}${englishOf(m)}` : englishOf(m))
const contextOf = (n: ESTree.Node | undefined): string | null => (!n ? "" : n.type === "Literal" && isText(n.value) && n.value ? n.value : null)

const FUNCTIONS = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression", "ClassBody"])
const VALUES = new Set(["TSAsExpression", "TSSatisfiesExpression", "TSNonNullExpression", "TSExportAssignment"])

class Scanner {
  out: Scan = { hits: [], atLoad: [], said: [], loose: [] }
  readonly file: string
  readonly src: string
  readonly ours: boolean
  constructor(file: string, src: string) { this.file = file; this.src = src; this.ours = OURS.test(src) }
  line(at: number) { return this.src.slice(0, at).split("\n").length }
  hit(n: ESTree.Node, text: string | null) {
    if (text && isWords(text)) this.out.hits.push({ file: this.file, line: this.line(n.start), text: text.trim().slice(0, 80) })
  }
  call(n: ESTree.CallExpression, inFn: boolean): boolean {
    const name = calleeName(n.callee)
    if (this.ours && n.callee.type === "Identifier" && (name === "t" || name === "tc" || name === "phrase")) {
      this.says(n, name, inFn)
      return true
    }
    if (name && UI_CALLS.has(name)) for (const a of n.arguments) this.hit(a, textOf(a))
    return false
  }
  says(n: ESTree.CallExpression, name: "t" | "tc" | "phrase", inFn: boolean) {
    const [context, arg, ...rest] = name === "tc" ? n.arguments : [undefined, ...n.arguments]
    const ctx = contextOf(context)
    const ms = arg && ctx !== null ? messagesOf(arg) : null, key = ctx ?? ""
    const at = { file: this.file, line: this.line(n.start) }
    for (const m of ms ?? []) this.out.said.push({ ...at, text: englishOf(m), message: m, key: keyOf(m, key) })
    if (!ms && name !== "t") this.out.loose.push({ ...at, text: `${name}(…)` })
    if (name !== "phrase" && !inFn) this.out.atLoad.push({ ...at, text: ms ? englishOf(ms[0]) : `${name}(…)` })
    for (const a of rest) if (a) this.node(a, inFn)
  }
  node(n: ESTree.Node, inFn: boolean) {
    if (n.type.startsWith("TS") && !VALUES.has(n.type)) return
    if (n.type === "CallExpression" && this.call(n, inFn)) return
    this.hit(n, shownText(n))
    this.children(n, inFn || FUNCTIONS.has(n.type))
  }
  children(n: ESTree.Node, inFn: boolean) {
    for (const [k, v] of Object.entries(n)) {
      if (k === "type") continue
      for (const c of Array.isArray(v) ? v : [v]) if (isAstNode(c)) this.node(c, inFn)
    }
  }
}

export function scan(file: string): Scan {
  const src = fs.readFileSync(path.join(ROOT, file), "utf8")
  const s = new Scanner(file, src)
  for (const n of parseAst(src, { lang: file.endsWith(".tsx") ? "tsx" : "ts" }, file).body) s.node(n, false)
  return s.out
}

const walk = (dir: string): string[] => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
  const rel = `${dir}/${e.name}`
  if (e.isDirectory()) return e.name === "node_modules" || e.name === "qa" ? [] : walk(rel)
  return /\.tsx?$/.test(e.name) && !e.name.endsWith(".d.ts") && !/\.(test|worker)\.ts$/.test(e.name) ? [rel] : []
})
const uiFiles = () => [...walk("web/src"), ...walk("plugins/core")].filter((f) => !/\/(plugin|chatd|termd)\.ts$|\/termd\//.test(f))

export function progress() {
  const files = uiFiles().map((f) => ({ file: f, ...scan(f) }))
  const converted = files.reduce((n, f) => n + f.said.length, 0), left = files.reduce((n, f) => n + f.hits.length, 0)
  return { files, converted, left, share: converted / Math.max(1, converted + left) }
}

export const catalogFiles = () => fs.readdirSync(LOCALES).filter((f) => f.endsWith(".json") && f !== "languages.json" && f !== "converted.json")
const ordered = (c: Record<string, Message>) => Object.fromEntries(Object.entries(c).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
export const inOrder = (text: string) => text === `${JSON.stringify(ordered(readCatalog(JSON.parse(text))), null, 2)}\n`

if (import.meta.main) {
  if (process.argv.includes("--tidy")) {
    for (const f of catalogFiles()) {
      const file = path.join(LOCALES, f)
      fs.writeFileSync(file, `${JSON.stringify(ordered(readCatalog(JSON.parse(fs.readFileSync(file, "utf8")))), null, 2)}\n`)
    }
  }
  const p = progress()
  console.log(`UI strings through t(): ${p.converted}; hardcoded left: ${p.left} (${(p.share * 100).toFixed(1)}% converted)`)
  console.log(`Converted files: ${CONVERTED.length}`)
  if (process.argv.includes("--files")) {
    for (const f of p.files.filter((x) => x.hits.length).sort((a, b) => b.hits.length - a.hits.length)) console.log(`${String(f.hits.length).padStart(5)}  ${f.file}`)
  }
}
