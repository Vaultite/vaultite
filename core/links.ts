import { archiveTwin } from "./fileprops.ts"

export type LinkFile = { path: string; aliases?: string[]; names?: string[]; archived?: boolean }
export type LinkEntry<T> = { value: T; path?: string; bare?: boolean; labels?: string[]; archived?: boolean }
export type Resolve<T> = (target: string, from?: string) => T | null

const WIKI = () => /!?\[\[([^[\]\n|#^]+)(?:[#^][^[\]\n|]*)?(?:\|[^[\]\n]*)?\]\]/g
const CODE = /(`+)(?:(?!\1).)+?\1/g
const LINK = () => /(!?\[\[)([^[\]\n|#^]+)([#^][^[\]\n|]*)?(\|[^[\]\n]*)?\]\]|(!?\[[^\]\n]*\]\()(<[^>\n]+>|[^)\s]+)((?:\s+"[^"\n]*")?\))/g

/** The targets of every [[link]] (and ![[embed]]) in Markdown, outside code (fences and inline). */
export function wikiTargets(text: string): string[] {
  const out: string[] = []
  for (const [line, code] of fenced(text)) if (!code) for (const m of line.replace(CODE, "").matchAll(WIKI())) out.push(m[1].trim())
  return out
}

export type NoteLink = { target: string; line: string; embed: boolean }

/** Every link in a note's Markdown, outside code (fences and inline), as Obsidian counts them: [[links]], ![[embeds]]
 *  and Markdown links to files in the vault ([text](path), ![](path); not URLs, nor a heading in the same note). */
export function* noteLinks(text: string): Generator<NoteLink> {
  if (!text.includes("[[") && !text.includes("](")) return
  for (const [line, code] of fenced(text)) {
    if (code || !(line.includes("[[") || line.includes("]("))) continue
    for (const m of line.replace(CODE, "").matchAll(LINK())) {
      // (`[[x\|alias]]` in a table is a link to x)
      if (m[2] !== undefined) { yield { target: m[2].replace(/\\$/, "").trim(), line, embed: m[1].startsWith("!") }; continue }
      const target = mdLinkTarget(m[6])
      if (target) yield { target, line, embed: m[5].startsWith("!") }
    }
  }
}

/** The targets of every link in a note's Markdown (noteLinks). */
export const linkTargets = (text: string): string[] => Array.from(noteLinks(text), (l) => l.target)

function localHref(href: string): { angle: boolean; raw: string; path: string; anchor: string } | null {
  const angle = href.startsWith("<"), raw = angle ? href.slice(1, -1) : href
  if (!raw || /^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("#")) return null
  const hash = raw.indexOf("#"), p = hash < 0 ? raw : raw.slice(0, hash)
  return { angle, raw: p, path: decoded(p), anchor: hash < 0 ? "" : raw.slice(hash) }
}

const decoded = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }

export function mdLinkTarget(href: string): string | null {
  const p = localHref(href)?.path.trim()
  if (!p) return null
  return p.includes("/") && !/^(\.\.?\/|\/)/.test(p) ? `./${p}` : p
}

export function mdEmbedTarget(href: string): string | null {
  const l = localHref(href), p = mdLinkTarget(href)
  return l && p ? p + decoded(l.anchor) : null
}

export function* fenced(text: string): Generator<[string, boolean]> {
  let fence: string | null = null
  for (const line of text.split("\n")) {
    const f = /^\s*(`{3,}|~{3,})/.exec(line)
    if (f && (fence === null || (f[1][0] === fence[0] && f[1].length >= fence.length))) { fence = fence ? null : f[1]; yield [line, true] }
    else yield [line, fence !== null]
  }
}

/** `[[X]]` typed without quotes, which YAML reads as a list in a list ([["X"]]): the link it was meant to be, or null. */
const unquoted = (v: unknown) => (Array.isArray(v) && v.length === 1 && Array.isArray(v[0]) && v[0].length === 1 && typeof v[0][0] === "string" ? `[[${v[0][0]}]]` : null)

/** The [[links]] in a file's frontmatter, with the key each is under (`project: "[[Lighthouse]]"`, a list's items, and
 *  `project: [[Lighthouse]]` unquoted too): [key, target]. */
export function frontmatterLinks(fm: Record<string, unknown>): [string, string][] {
  const out: [string, string][] = []
  for (const [k, v] of Object.entries(fm)) {
    for (const s of unquoted(v) !== null ? [v] : Array.isArray(v) ? v : [v]) {
      const text = typeof s === "string" ? s : unquoted(s)
      if (text?.includes("[[")) for (const t of wikiTargets(text)) out.push([k, t])
    }
  }
  return out
}

/** The targets of the [[links]] in a file's frontmatter values (`with: "[[Alice Park]]"`). */
export const frontmatterTargets = (fm: Record<string, unknown>): string[] => frontmatterLinks(fm).map(([, t]) => t)

const dirOf = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf("/")))
const baseOf = (p: string) => p.slice(p.lastIndexOf("/") + 1)
const noExt = (p: string) => p.replace(/\.[^./]+$/, "")
const segs = (dir: string) => (dir ? dir.split("/") : [])

function distance(dir: string, p: string) {
  const a = segs(dir.toLowerCase()), b = segs(dirOf(p).toLowerCase())
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return a.length - i + (b.length - i)
}

type Keyed<T> = Map<string, LinkEntry<T>[]>
function put<T>(m: Keyed<T>, k: string, e: LinkEntry<T>) {
  if (!k) return
  const l = m.get(k)
  if (!l) m.set(k, [e])
  else if (!l.includes(e)) l.push(e)
}
function take<T>(m: Keyed<T>, k: string, e: LinkEntry<T>) {
  const l = m.get(k)
  if (!l?.includes(e)) return
  if (l.length === 1) m.delete(k)
  else m.set(k, l.filter((x) => x !== e))
}

type Found<T> = { resolve: Resolve<T>; suggest: (target: string, from?: string, max?: number) => T[] }
export type LinkIndex<T> = Found<T> & { add: (e: LinkEntry<T>) => void; remove: (e: LinkEntry<T>) => void }

export function linkIndex<T>(entries: LinkEntry<T>[], { twins = true } = {}): Found<T> {
  const ix = finder<T>(twins)
  for (const e of entries) ix.each(e, put)
  return ix
}

/** A link index changed file by file (the server's: the web's is made whole, and carries no code to change one). */
export function steppedLinkIndex<T>(): LinkIndex<T> {
  const ix = finder<T>(true)
  return { resolve: ix.resolve, suggest: ix.suggest, add: (e) => ix.each(e, put), remove: (e) => ix.each(e, take) }
}

function finder<T>(twins: boolean) {
  const paths: Keyed<T> = new Map(), names: Keyed<T> = new Map(), labels: Keyed<T> = new Map()
  const each = (e: LinkEntry<T>, at: typeof put<T>) => {
    for (const n of e.labels ?? []) at(labels, n.trim().toLowerCase(), e)
    if (!e.path) return
    const p = e.path.toLowerCase(), bare = e.bare ?? /\.md$/.test(p)
    at(paths, p, e); at(names, baseOf(p), e)
    if (bare) { at(paths, noExt(p), e); at(names, noExt(baseOf(p)), e) }
  }
  const rank = (l: LinkEntry<T>[], from?: string) => {
    if (l.length < 2) return l
    const dir = from === undefined ? null : dirOf(from)
    const key = (e: LinkEntry<T>) => [Number(!!e.archived), dir === null || !e.path ? 0 : distance(dir, e.path), segs(dirOf(e.path ?? "")).length]
    return [...l].sort((a, b) => {
      const x = key(a), y = key(b)
      for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]
      const pa = a.path ?? "", pb = b.path ?? ""
      return pa < pb ? -1 : pa > pb ? 1 : 0
    })
  }
  const resolve: Resolve<T> = (target, from) => {
    const t = clean(target)
    if (!t) return null
    const p = relativeTo(t, from)
    const hit = p ? paths.get(p) : undefined
    if (hit) return rank(hit, from)[0].value
    const k = keyOf(t)
    const exact = k.includes("/") || t.startsWith("/") ? paths.get(k) ?? (twins ? paths.get(archiveTwin(k)) : undefined) : undefined
    if (exact) return rank(exact, from)[0].value
    const base = baseOf(k)
    let hits = names.get(base)
    if (hits && k !== base) hits = hits.filter((e) => { const p = e.path!.toLowerCase(); return p.endsWith(`/${k}`) || ((e.bare ?? /\.md$/.test(p)) && noExt(p).endsWith(`/${k}`)) })
    if (hits?.length) return rank(hits, from)[0].value
    const label = labels.get(k)
    return label ? rank(label, from)[0].value : null
  }
  const suggest = (target: string, from?: string, max = 5) => {
    const k = keyOf(clean(target))
    if (!k) return []
    const out: LinkEntry<T>[] = []
    const more = (l?: LinkEntry<T>[]) => { for (const e of rank(l ?? [], from)) if (!out.includes(e)) out.push(e) }
    if (k.includes("/")) more(names.get(baseOf(k)))
    for (const m of [names, labels]) {
      const starts: LinkEntry<T>[] = []
      for (const [n, l] of m) if (n.length > k.length && n.startsWith(k) && /[\s\-_.,(]/.test(n[k.length])) starts.push(...l)
      more(starts)
    }
    return out.slice(0, max).map((e) => e.value)
  }
  return { resolve, suggest, each }
}

/** A resolver over these files: a link target (written in `from`) to a file's path, or null. */
export function linkResolver(files: LinkFile[], opts?: { twins?: boolean }): Resolve<string> {
  return linkIndex(files.map((f) => ({ value: f.path, path: f.path, archived: f.archived,
    labels: [...(f.aliases ?? []), ...(f.names ?? [])] })), opts).resolve
}

const clean = (target: string) => target.split("#")[0].split("^")[0].trim()
const keyOf = (t: string) => t.replace(/^(\.\.?\/)+/, "").replace(/^\/+/, "").toLowerCase()
const relativeTo = (t: string, from?: string) => (from !== undefined && /^\.\.?\//.test(t) ? resolvePath(dirOf(from), t)?.toLowerCase() ?? null : null)

export function linkFileNames(path: string, labels: string[] = []): string[] {
  const n = baseOf(path.toLowerCase())
  return [n, noExt(n), ...labels.map((l) => l.trim().toLowerCase())]
}

export function linkTargetNames(target: string, from?: string): string[] {
  const t = clean(target)
  if (!t) return []
  const k = keyOf(t), p = relativeTo(t, from), out = [k]
  if (k.includes("/")) out.push(baseOf(k))
  if (p !== null && baseOf(p) !== out[out.length - 1]) out.push(baseOf(p))
  return out
}

/** A link in a line of Markdown: its span, where its target is written (`target`) and its text (`text`: a
 *  [[link|alias]]'s alias, a [text](url)'s text); `embed`: an ![[embed]] or ![image](url). */
export type LinkSpan = { wiki?: string; url?: string; tag?: string; from: number; to: number; target: [number, number]; text?: [number, number]; embed?: boolean }
const LINE_LINK = /(!?)\[\[([^\]\n|]+?)(?:\|([^\]\n]*))?\]\]|(!?)\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|<(https?:\/\/[^>\s]+)>|(https?:\/\/[^\s)>\]]+)|(?<=^|\s)#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/dgu

/** The links in a line (`offset`: where it starts): [[wiki]], ![[embed]], [text](url), <url>, a bare URL, a #tag. */
export function linksIn(text: string, offset = 0): LinkSpan[] {
  const out: LinkSpan[] = []
  for (const m of text.matchAll(LINE_LINK)) {
    const at = (i: number): [number, number] => [offset + m.indices![i]![0], offset + m.indices![i]![1]]
    const from = offset + m.index, to = from + m[0].length
    if (m[2] !== undefined) out.push({ from, to, wiki: m[2], target: at(2), ...(m[3] !== undefined ? { text: at(3) } : {}), ...(m[1] ? { embed: true } : {}) })
    else if (m[6] !== undefined) out.push({ from, to, url: m[6], target: at(6), text: at(5), ...(m[4] ? { embed: true } : {}) })
    else if (m[7] ?? m[8]) { const i = m[7] ? 7 : 8; out.push({ from, to, url: m[i], target: at(i) }) }
    else if (m[9]) out.push({ from, to, tag: m[9], target: at(9) })
  }
  return out
}

export function mapLinks(text: string, to: (target: string, md: boolean) => string | null): string {
  return Array.from(fenced(text), ([line, code]) => {
    if (code || !(line.includes("[[") || line.includes("]("))) return line
    let out = "", at = 0
    for (const m of line.matchAll(CODE)) { out += relinkSpan(line.slice(at, m.index), to) + m[0]; at = m.index + m[0].length }
    return out + relinkSpan(line.slice(at), to)
  }).join("\n")
}

function relinkSpan(s: string, to: (target: string, md: boolean) => string | null) {
  return s.replace(LINK(), (all, open?: string, target?: string, head?: string, alias?: string, mdOpen?: string, href?: string, close?: string) => {
    if (open !== undefined && target !== undefined) {
      const esc = target.endsWith("\\") ? "\\" : ""
      const t = to(target.slice(0, target.length - esc.length).trim(), false)
      return t === null ? all : `${open}${t}${head ?? ""}${esc}${alias ?? ""}]]`
    }
    const h = localHref(href!)
    if (!h) return all
    const { angle, raw: p, path: dec, anchor } = h
    const t = dec && to(dec, true)
    if (!t) return all
    const pct = (c: string) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
    const enc = angle ? t : /%(?!20)[0-9a-f]{2}/i.test(p) ? encodeURI(t).replace(/[()]/g, pct) : t.replace(/[ ()]/g, pct)
    return `${mdOpen}${angle ? `<${enc}${anchor}>` : enc + anchor}${close}`
  })
}

export function resolvePath(dir: string, rel: string): string | null {
  const parts = dir ? dir.split("/") : []
  for (const x of rel.split("/")) {
    if (x === "..") { if (!parts.length) return null; parts.pop() }
    else if (x && x !== ".") parts.push(x)
  }
  return parts.join("/")
}

export function relativePath(dir: string, to: string): string {
  const a = dir ? dir.split("/") : [], b = to.split("/")
  let i = 0
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++
  return [...a.slice(i).map(() => ".."), ...b.slice(i)].join("/")
}
