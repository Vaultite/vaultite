import fs from "node:fs"
import path from "node:path"
import { parseAst } from "rolldown/parseAst"
import type { ESTree } from "rolldown/utils"
import { z } from "zod"
import { isObj, isText } from "../core/values.ts"

const ROOT = path.dirname(import.meta.dirname)

export const CONVERTED: readonly string[] = z.array(z.string()).parse(JSON.parse(fs.readFileSync(path.join(ROOT, "web/src/locales/converted.json"), "utf8")))

const UI_PROPS = new Set(["label", "title", "sub", "placeholder", "kicker", "heading", "hint", "tip", "aria-label", "data-tip", "alt", "detail", "empty", "nameWhenOn", "confirm", "message", "body"])
const UI_CALLS = new Set(["notify", "notifyError", "errorText", "confirmDialog"])
const NAMES = new Set(["Vaultite", "Obsidian", "Aa", "macOS", "Claude", "Codex", "Markdown", "CSS", "MCP", "OK"])

export type Hit = { file: string; line: number; text: string }
export type Scan = { hits: Hit[]; atLoad: Hit[]; converted: number }

const isAstNode = (v: unknown): v is ESTree.Node => isObj(v) && isText(v.type) && Number.isInteger(v.start)

export function isWords(s: string): boolean {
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

const FUNCTIONS = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression", "ClassBody"])

class Scanner {
  out: Scan = { hits: [], atLoad: [], converted: 0 }
  readonly file: string
  readonly src: string
  constructor(file: string, src: string) { this.file = file; this.src = src }
  line(at: number) { return this.src.slice(0, at).split("\n").length }
  hit(n: ESTree.Node, text: string | null) {
    if (text && isWords(text)) this.out.hits.push({ file: this.file, line: this.line(n.start), text: text.trim().slice(0, 80) })
  }
  call(n: ESTree.CallExpression, inFn: boolean): boolean {
    const name = calleeName(n.callee), first = n.arguments[0]
    if (name === "t" && first?.type === "Literal") {
      this.out.converted++
      if (!inFn) this.out.atLoad.push({ file: this.file, line: this.line(n.start), text: String(first.value) })
      return true
    }
    if (name && UI_CALLS.has(name)) for (const a of n.arguments) this.hit(a, textOf(a))
    return false
  }
  node(n: ESTree.Node, inFn: boolean) {
    if (n.type.startsWith("TS")) return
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
export const uiFiles = () => [...walk("web/src"), ...walk("plugins/core")].filter((f) => !/\/(plugin|chatd|termd)\.ts$|\/termd\//.test(f) && !f.startsWith("web/src/locales/"))

export function progress() {
  const files = uiFiles().map((f) => ({ file: f, ...scan(f) }))
  const converted = files.reduce((n, f) => n + f.converted, 0), left = files.reduce((n, f) => n + f.hits.length, 0)
  return { files, converted, left, share: converted / Math.max(1, converted + left) }
}

if (import.meta.main) {
  const p = progress()
  console.log(`UI strings through t(): ${p.converted}; hardcoded left: ${p.left} (${(p.share * 100).toFixed(1)}% converted)`)
  console.log(`Converted files: ${CONVERTED.length}`)
  if (process.argv.includes("--files")) {
    for (const f of p.files.filter((x) => x.hits.length).sort((a, b) => b.hits.length - a.hits.length)) console.log(`${String(f.hits.length).padStart(5)}  ${f.file}`)
  }
}
