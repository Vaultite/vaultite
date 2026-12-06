import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { parseAst } from "rolldown/parseAst"
import type { ESTree } from "rolldown/utils"

const ROOT = path.join(import.meta.dirname, "..")
const PRELOAD = "electron/preload.cjs"
const LOOSE_MEMBERS = new Set(["dictation"])

type Binding = { channel: string; sync: boolean; maybe: boolean }

export function askedBy(preload: string) {
  return new Set([...preload.matchAll(/\b(?:call|invoke|ipcRenderer\.(?:invoke|send|sendSync))\(\s*"([^"]+)"/g)].map((m) => m[1]!))
}

const literal = (n: ESTree.Node | undefined) => (n?.type === "Literal" && typeof n.value === "string" ? n.value : null)
function leafOf(v: ESTree.Node): Omit<Binding, "maybe"> | null {
  if (v.type === "CallExpression" && v.callee.type === "Identifier" && v.callee.name === "call") return { channel: literal(v.arguments[0]) ?? "", sync: false }
  if (v.type !== "ArrowFunctionExpression" || v.body.type !== "CallExpression") return null
  const c = v.body.callee
  const sync = c.type === "MemberExpression" && c.property.type === "Identifier" && c.property.name === "sendSync"
  return sync ? { channel: literal(v.body.arguments[0]) ?? "", sync } : null
}

export function boundBy(preload: string) {
  const out = new Map<string, Binding>(), ast = parseAst(preload, { lang: "js" }, PRELOAD)
  const walk = (o: ESTree.ObjectExpression, at: string, maybe: boolean) => {
    for (const p of o.properties) {
      if (p.type !== "Property" || p.key.type !== "Identifier" || LOOSE_MEMBERS.has(p.key.name)) continue
      const name = at + p.key.name, v = p.value.type === "ConditionalExpression" ? p.value.consequent : p.value, may = maybe || p.value.type === "ConditionalExpression"
      if (v.type === "ObjectExpression") walk(v, `${name}.`, may)
      else { const leaf = leafOf(v); if (leaf) out.set(name, { ...leaf, maybe: may }) }
    }
  }
  const visit = (n: unknown): void => {
    if (!n || typeof n !== "object") return
    if ("type" in n && n.type === "CallExpression" && "arguments" in n && Array.isArray(n.arguments) && literal(n.arguments[0]) === "vaultite" && n.arguments[1]?.type === "ObjectExpression") return walk(n.arguments[1], "", false)
    for (const v of Object.values(n)) visit(v)
  }
  visit(ast)
  return out
}

type BridgeNode = string | { maybe: BridgeNode } | { sync: string } | { [k: string]: BridgeNode }
export function bridged(b: Record<string, BridgeNode>, at = "", maybe = false, out = new Map<string, Binding>()) {
  for (const [k, v] of Object.entries(b)) {
    const one = (n: BridgeNode, may: boolean): void => {
      if (typeof n === "string") out.set(at + k, { channel: n, sync: false, maybe: may })
      else if ("maybe" in n) one(n.maybe, true)
      else if ("sync" in n && typeof n.sync === "string") out.set(at + k, { channel: n.sync, sync: true, maybe: may })
      else bridged(n, `${at}${k}.`, may, out)
    }
    one(v, maybe)
  }
  return out
}

export function servedBy(files: string[], families: Map<string, string[]>) {
  const out = new Set<string>()
  for (const text of files) {
    for (const m of text.matchAll(/\bserve\w*\(\s*([A-Z_]+)\s*,/g)) for (const c of families.get(m[1]!) ?? []) out.add(c)
    for (const m of text.matchAll(/(?:ipcMain\.(?:handle|on)\(|hear\(ipcMain,\s*)\s*"([^"]+)"/g)) out.add(m[1]!)
  }
  return out
}

async function familiesIn(desk: string) {
  const out = new Map<string, string[]>()
  for (const f of fs.readdirSync(desk).filter((f) => /^ipc\w*\.ts$/.test(f) && f !== "ipc.ts" && f !== "ipcrow.ts")) {
    for (const [k, v] of Object.entries(await import(pathToFileURL(path.join(desk, f)).href))) if (/^[A-Z_]+$/.test(k) && v && typeof v === "object") out.set(k, Object.keys(v))
  }
  return out
}

function rowProblems(rows: Set<string>, asked: Set<string>, served: Set<string>) {
  return [...[...asked].flatMap((c) => rows.has(c) ? [] : [`${PRELOAD} asks '${c}', which has no row in core/desktop/ipc.ts: add its row to its family's file`]),
    ...[...rows].flatMap((c) => asked.has(c) ? [] : [`core/desktop/ipc.ts: '${c}' is a row ${PRELOAD} never asks: delete it, or ask it`]),
    ...[...rows].flatMap((c) => served.has(c) ? [] : [`core/desktop/ipc.ts: nothing in electron/ serves '${c}': hand its family to serve() (electron/handle.ts)`])]
}

function bridgeProblems(bound: Map<string, Binding>, table: Map<string, Binding>) {
  const out: string[] = []
  for (const [p, b] of bound) {
    const t = table.get(p)
    if (!t) out.push(`${PRELOAD}: window.vaultite.${p} asks '${b.channel}', which BRIDGE (core/desktop/ipc.ts) doesn't name: add it there`)
    else if (t.channel !== b.channel || t.sync !== b.sync) out.push(`window.vaultite.${p} asks '${b.channel}' in ${PRELOAD}, but '${t.channel}' in BRIDGE (core/desktop/ipc.ts)`)
    else if (b.maybe && !t.maybe) out.push(`window.vaultite.${p} is missing on some platforms (${PRELOAD}): mark it maybeMissing in BRIDGE`)
  }
  for (const p of table.keys()) if (!bound.has(p)) out.push(`BRIDGE (core/desktop/ipc.ts) names window.vaultite.${p}, which ${PRELOAD} doesn't bind: bind it there, or delete it`)
  return out
}

export async function ipcProblems(root = ROOT, preload = fs.readFileSync(path.join(root, PRELOAD), "utf8")) {
  const desk = path.join(root, "core/desktop"), { IPC, BRIDGE } = await import(pathToFileURL(path.join(desk, "ipc.ts")).href)
  const electron = path.join(root, "electron"), files = fs.readdirSync(electron).filter((f) => f.endsWith(".ts")).map((f) => fs.readFileSync(path.join(electron, f), "utf8"))
  return [...rowProblems(new Set(Object.keys(IPC)), askedBy(preload), servedBy(files, await familiesIn(desk))), ...bridgeProblems(boundBy(preload), bridged(BRIDGE))]
}
