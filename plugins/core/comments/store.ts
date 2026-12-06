import fs from "node:fs"
import path from "node:path"
import { z } from "zod"
import { logger } from "../../../core/plugins.ts"
import { parseJson } from "../../../core/agents.ts"
import { readText, type Vault, writeAtomic } from "../../../core/vault.ts"
import { plugin } from "./self.ts"
import { changeAt, nearest } from "./text.ts"
import { type Comment, isKind } from "./types.ts"

export const comments = new Map<string, Comment>()
export const past = new Map<string, Comment[]>()
export const PAST = 30, MAX_TEXT = 4000, MAX_COMMENTS = 100, MAX_REPLIES = 100
export const DIR = ".vaultite/plugins/comments/files"
const sidecar = (p: string) => `${DIR}/${p}.json`
const written = new Map<string, string>(), log = logger("comments")
export const of = (p: string) => [...comments.values()].filter((c) => c.path === p)
export const lineCount = (text: string) => text.split("\n").length - (text.endsWith("\n") ? 1 : 0)
export const under = (p: string, dir: string) => p === dir || p.startsWith(`${dir}/`)
export const vaultText = (p: string) => { try { return readText(plugin.vault.abs(p)) } catch { return null } }
export const lineText = (p: string, n: number) => vaultText(p)?.split("\n")[n - 1]?.trim() ?? ""

export type News = { t: "comment"; comment: Comment } | { t: "drop"; id: string }
const listeners = new Set<(m: News) => void>()
export const onNews = (fn: (m: News) => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
const tell = (m: News) => { for (const fn of listeners) fn(m) }

export function drawing(p: string) {
  const exts = p.slice(p.lastIndexOf("/") + 1).toLowerCase().split(".").slice(1)
  return exts.some((_, i) => !!plugin.service(`draw:${exts.slice(i).join(".")}`))
}

const Sidecar = z.object({ comments: z.array(z.unknown()), past: z.unknown().optional() })
const isComment = (n: unknown): n is Comment => typeof n === "object" && n !== null && "id" in n && typeof n.id === "string" && "kind" in n && isKind(n.kind)

export function save(p: string) {
  const rel = sidecar(p), list = of(p), old = past.get(p) ?? [], bare = ({ path: _, ...n }: Comment) => n
  const text = list.length || old.length ? `${JSON.stringify({ comments: list.map(bare), ...(old.length ? { past: old.map(bare) } : {}) }, null, 2)}\n` : ""
  if (text === (written.get(rel) ?? "")) return
  const abs = plugin.vault.abs(rel)
  try {
    if (text) writeAtomic(abs, text)
    else {
      fs.rmSync(abs, { force: true })
      for (let d = path.dirname(abs), top = plugin.vault.abs(DIR); d.startsWith(top) && fs.readdirSync(d).length === 0; d = path.dirname(d)) fs.rmdirSync(d)
    }
  } catch (e) { log.error(`couldn't save ${rel}`, e) }
  if (text) written.set(rel, text); else written.delete(rel)
}

function load(p: string) {
  const rel = sidecar(p), abs = plugin.vault.abs(rel)
  let text = ""
  // iCloud keeps a file not downloaded yet as a `.<name>.icloud` placeholder.
  if (!fs.existsSync(abs)) { if (fs.existsSync(path.join(path.dirname(abs), `.${path.basename(abs)}.icloud`))) return }
  else try { text = readText(abs) } catch { return }
  if (text === (written.get(rel) ?? "")) return
  const doc = text ? parseJson(text, Sidecar) : { comments: [] }
  if (!doc) return
  if (text) written.set(rel, text); else written.delete(rel)
  const gone = Array.isArray(doc.past) ? doc.past.filter((n): n is Comment => isComment(n) && n.kind === "comment").map((n) => ({ ...n, path: p })) : []
  if (gone.length) past.set(p, gone); else past.delete(p)
  const now = new Map(doc.comments.filter(isComment).map((n) => [n.id, { ...n, path: p }]))
  for (const c of of(p)) if (!now.has(c.id)) { comments.delete(c.id); tell({ t: "drop", id: c.id }) }
  for (const c of now.values()) {
    if (JSON.stringify(comments.get(c.id)) === JSON.stringify(c)) continue
    comments.set(c.id, c)
    tell({ t: "comment", comment: c })
  }
}

export function anchorLine(text: string, n: Pick<Comment, "find" | "anchor" | "line">): number | null {
  if (n.find) {
    const i = nearest(text, n.find, n.line)
    return i < 0 ? null : text.slice(0, i).split("\n").length
  }
  const lines = text.split("\n")
  if (!n.anchor) return Math.max(1, Math.min(n.line ?? 1, lineCount(text)))
  let best: number | null = null
  lines.forEach((l, i) => { if (l.trim() === n.anchor && (best === null || Math.abs(i + 1 - (n.line ?? 1)) < Math.abs(best - (n.line ?? 1)))) best = i + 1 })
  return best
}

const firstLine = (s: string) => s.split("\n")[0] || undefined
export function placeAt(c: Comment) {
  const ch = c.changes?.find((x) => !x.stale && !x.intent) ?? c.changes?.[0]
  if (!ch || (c.line === ch.line && c.find === firstLine(ch.find))) return false
  c.line = ch.line
  if (firstLine(ch.find)) c.find = firstLine(ch.find); else delete c.find
  return true
}
function refind(c: Comment, text: string) {
  let moved = false
  for (const ch of c.changes ?? []) {
    const at = changeAt(text, ch), line = at < 0 ? ch.line : text.slice(0, at).split("\n").length
    if (line === ch.line && !ch.stale === at >= 0) continue
    ch.line = line
    if (at < 0) ch.stale = true; else delete ch.stale
    moved = true
  }
  if (placeAt(c)) moved = true
  if (moved) tell({ t: "comment", comment: c })
  return moved
}

function follow(p: string) {
  const text = vaultText(p)
  if (text === null) return
  let moved = false
  for (const c of of(p)) {
    if (c.kind === "proposal") { if (refind(c, text)) moved = true; continue }
    const found = anchorLine(text, c)
    if (found === null && c.kind !== "comment") { comments.delete(c.id); tell({ t: "drop", id: c.id }); moved = true; continue }
    const line = found ?? Math.max(1, Math.min(c.line ?? 1, lineCount(text)))
    if (line === c.line && !c.orphaned === (found !== null)) continue
    c.line = line
    if (found === null) c.orphaned = true; else delete c.orphaned
    tell({ t: "comment", comment: c })
    moved = true
  }
  if (moved) save(p)
}
const following = new Map<string, ReturnType<typeof setTimeout>>()
const followSoon = (p: string) => {
  clearTimeout(following.get(p))
  following.set(p, setTimeout(() => { following.delete(p); follow(p) }, 2000))
}

function forgetFile(p: string) {
  past.delete(p)
  for (const c of of(p)) { comments.delete(c.id); tell({ t: "drop", id: c.id }) }
  save(p)
}
const trashedAway = (p: string) => p.startsWith(".trash/") && !fs.existsSync(plugin.vault.abs(p))

export function loadAll(fresh = false) {
  if (fresh) { comments.clear(); written.clear(); past.clear() }
  let files: string[] = []
  try { files = fs.readdirSync(plugin.vault.abs(DIR), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".json")) } catch {}
  for (const f of files) {
    const p = f.split(path.sep).join("/").slice(0, -5)
    load(p)
    if (trashedAway(p)) forgetFile(p); else follow(p)
  }
}

let loadedFor: Vault | null = null
plugin.onSync((vault) => {
  if (loadedFor === vault) return
  loadedFor = vault
  loadAll(true)
})

plugin.onChange((paths) => {
  if (!loadedFor) return
  if (paths === null) return loadAll()
  for (const p of paths) {
    if (p.startsWith(`${DIR}/`) && p.endsWith(".json")) load(p.slice(DIR.length + 1, -5))
    else if (of(p).length || past.has(p)) { if (trashedAway(p)) forgetFile(p); else followSoon(p) }
  }
})

plugin.onMove((from, to, trashed) => {
  const dest = to ?? trashed ?? null
  const there = (p: string) => (dest === null ? null : dest + p.slice(from.length))
  for (const [a, b] of [[sidecar(from), dest && sidecar(dest)], [`${DIR}/${from}`, dest && `${DIR}/${dest}`]]) {
    const abs = plugin.vault.abs(a!)
    if (!fs.existsSync(abs) || (a === `${DIR}/${from}` && !fs.statSync(abs).isDirectory())) continue
    try {
      if (b) { fs.mkdirSync(path.dirname(plugin.vault.abs(b)), { recursive: true }); fs.renameSync(abs, plugin.vault.abs(b)) } else fs.rmSync(abs, { recursive: true, force: true })
    } catch (e) { log.error(`couldn't move ${a}`, e) }
  }
  for (const [k, text] of [...written]) {
    const p = k.slice(DIR.length + 1, -5)
    if (!under(p, from)) continue
    written.delete(k)
    const q = there(p)
    if (q) written.set(sidecar(q), text)
  }
  for (const [p, list] of [...past]) {
    if (!under(p, from)) continue
    past.delete(p)
    const q = there(p)
    if (q) past.set(q, list.map((n) => ({ ...n, path: q })))
  }
  for (const c of [...comments.values()]) {
    if (!c.path || !under(c.path, from)) continue
    const q = there(c.path)
    if (q) { c.path = q; tell({ t: "comment", comment: c }) } else { comments.delete(c.id); tell({ t: "drop", id: c.id }) }
  }
})

function newId() {
  let id: string
  do id = `c${Math.random().toString(36).slice(2, 6)}`; while (comments.has(id))
  return id
}

export function put(fields: Omit<Comment, "id" | "t">, keep = true): Comment {
  const c: Comment = { ...fields, id: newId(), t: Date.now() }
  if (c.kind !== "proposal" && c.path && c.find && c.line === undefined) {
    const text = vaultText(c.path)
    if (text !== null) c.line = anchorLine(text, c) ?? undefined
  }
  comments.set(c.id, c)
  tell({ t: "comment", comment: c })
  if (keep && c.path) save(c.path)
  return c
}

export function changed(c: Comment, keep = true) {
  tell({ t: "comment", comment: c })
  if (keep && c.path) save(c.path)
}

export function drop(id: string) {
  const c = comments.get(id)
  if (!c || !comments.delete(id)) return
  tell({ t: "drop", id })
  if (c.path) save(c.path)
}

export function resolve(c: Comment) {
  if (c.kind === "comment" && c.path) past.set(c.path, [...(past.get(c.path) ?? []).filter((x) => x.id !== c.id), { ...c, dismissed: Date.now() }].slice(-PAST))
  drop(c.id)
}

export function reopen(id: string) {
  for (const [p, list] of past) {
    const c = list.find((x) => x.id === id)
    if (!c) continue
    const rest = list.filter((x) => x !== c)
    if (rest.length) past.set(p, rest); else past.delete(p)
    const { dismissed: _, ...back } = c
    comments.set(id, back)
    tell({ t: "comment", comment: back })
    save(p)
    return back
  }
  return null
}

export const resolved = (id: string) => [...past.values()].flat().find((x) => x.id === id) ?? null

plugin.onUnload(() => { for (const t of following.values()) clearTimeout(t) })
