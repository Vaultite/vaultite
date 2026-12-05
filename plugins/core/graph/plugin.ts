import fs from "node:fs"
import { frontmatterLinks, HTTPError, linkFileNames, linkTargetNames, LOADED, OpError, parseSearch, Plugin, type SearchDoc, SearchError, searchMatches, linkTargets } from "../../../core/plugins.ts"
import { type Entry, readText, stemOf, type Vault } from "../../../core/vault.ts"
import { BODY, buildGraph, type Built, filterGraph, type Graph, type GraphFile, type GraphNode, type Linked, type Links, localGraph, localMarkdown, MAX_DEPTH } from "./graph.ts"

export const plugin = new Plugin(import.meta.url)

const extOf = (rel: string) => rel.slice(rel.lastIndexOf("/") + 1).split(".").slice(1).join(".").toLowerCase()

/** The service a plugin that's on offers for reading links out of files with this extension (Canvas: `links:canvas`). */
function linkReader(off: Set<string>, rel: string): Reader | null {
  const parts = extOf(rel).split(".")
  for (let i = 0; i < parts.length; i++) {
    const name = `links:${parts.slice(i).join(".")}`
    const p = LOADED.find((x) => !off.has(x.id) && Object.hasOwn(x.services, name))
    if (p) return p.services[name] as Reader
  }
  return null
}
type Reader = (text: string) => string[]

type Seen = { settings: number; excluded: boolean; file: GraphFile; names: string[]; key: string }
const seenOf = new WeakMap<Entry, Seen>()
function seen(vault: Vault, rel: string, e: Entry): Seen {
  let s = seenOf.get(e)
  if (s?.settings === vault.settingsVersion) return s
  const excluded = vault.excluded(rel)
  if (s?.excluded !== excluded) {
    const title = e.fm.title || e.fm.name || stemOf(rel), a = e.fm.aliases, aliases = (Array.isArray(a) ? a : a ? [a] : []).map(String)
    s = { settings: 0, excluded, names: linkFileNames(rel, aliases), key: `${aliases.join("\u0001")}${e.archived ? "\u0002" : ""}`,
      file: { path: rel, title: typeof title === "string" ? title : String(title), type: e.type, tags: e.tags, links: s?.file.links ?? linkTargets(e.body),
        props: s?.file.props ?? frontmatterLinks(e.fm), ...(e.archived ? { archived: true } : {}), ...(excluded ? { excluded: true } : {}) } }
  }
  s.settings = vault.settingsVersion
  seenOf.set(e, s)
  return s
}

const NO_LINKS: string[] = []

type Row = Linked & { path: string; names: string[]; key: string; named: string[]
  note?: { entry: Entry; seen: Seen }; other?: { ns: bigint; read: Reader | null; settings: number } }
type Kept = { version: string; plugins: unknown[]; off: string; graph: Graph; built?: Built; rows: Map<string, Row>; notes: Row[]
  byName: Map<string, Set<Row>>; inbound: Map<string, number> }
type Changed = { relinked: Set<Row>; names: Set<string> }
const keptOf = new WeakMap<Vault, Kept>()

const count = (inbound: Map<string, number>, links: Links, by: number) => {
  for (const [, p] of links) if (p) inbound.set(p, (inbound.get(p) ?? 0) + by)
}
const renamed = (ch: Changed, names: string[]) => { for (const n of names) ch.names.add(n) }

function resolved(vault: Vault, k: Kept, row: Row) {
  const { file } = row, to = (t: string) => vault.resolveLink(t, row.path)
  count(k.inbound, row.links, -1)
  row.links = [...file.links.map((t): Links[number] => [BODY, to(t)]), ...(file.props ?? []).map(([key, t]): Links[number] => [key, to(t)])]
  count(k.inbound, row.links, 1)
}

function named(k: Kept, row: Row, links: boolean) {
  for (const n of row.named) { const rows = k.byName.get(n); if (rows?.delete(row) && !rows.size) k.byName.delete(n) }
  row.named = links ? [...new Set([...row.file.links, ...(row.file.props ?? []).map(([, t]) => t)].flatMap((t) => linkTargetNames(t, row.path)))] : []
  for (const n of row.named) { const rows = k.byName.get(n); if (rows) rows.add(row); else k.byName.set(n, new Set([row])) }
}

function added(k: Kept, ch: Changed, path: string, names: string[]): Row {
  const row: Row = { path, names, key: "", named: [], links: [], file: { path, title: "", type: null, tags: [], links: NO_LINKS } }
  k.rows.set(path, row)
  renamed(ch, names); ch.relinked.add(row)
  return row
}

function noted(vault: Vault, k: Kept, ch: Changed, rel: string, e: Entry): Row {
  const s = seen(vault, rel, e), row = k.rows.get(rel) ?? added(k, ch, rel, s.names)
  if (row.note && row.key !== s.key) { renamed(ch, row.names); renamed(ch, s.names) }
  if (row.note?.entry !== e) ch.relinked.add(row)
  return Object.assign(row, { note: { entry: e, seen: s }, file: s.file, names: s.names, key: s.key })
}

function others(vault: Vault, k: Kept, ch: Changed, off: Set<string>, same: boolean): Row[] {
  const out: Row[] = [], readers = new Map<string, Reader | null>()
  const reader = (rel: string) => { const ext = extOf(rel); let r = readers.get(ext); if (r === undefined) readers.set(ext, r = linkReader(off, rel)); return r }
  for (const [rel, st] of vault.others) {
    const row = k.rows.get(rel) ?? added(k, ch, rel, linkFileNames(rel)), o = row.other
    if (o?.ns === st.ns && o.settings === vault.settingsVersion && same) { out.push(row); continue }
    const read = reader(rel), excluded = vault.excluded(rel)
    let links = row.file.links
    if (o?.ns !== st.ns || o.read !== read) {
      links = NO_LINKS
      try { if (read) links = read(readText(vault.abs(rel))) } catch {}
      ch.relinked.add(row)
    }
    if (links !== row.file.links || !o || !!row.file.excluded !== excluded) row.file = { path: rel, title: rel.slice(rel.lastIndexOf("/") + 1), type: null, tags: [], links, ...(excluded ? { excluded: true } : {}) }
    row.other = { ns: st.ns, read, settings: vault.settingsVersion }
    out.push(row)
  }
  return out
}

function gone(vault: Vault, k: Kept, ch: Changed) {
  for (const [rel, row] of k.rows) {
    if (vault.entries.has(rel) || vault.others.has(rel)) continue
    count(k.inbound, row.links, -1)
    named(k, row, false); renamed(ch, row.names)
    ch.relinked.delete(row)
    k.rows.delete(rel)
  }
}

function follow(vault: Vault, k: Kept, off: Set<string>): Built {
  const ch: Changed = { relinked: new Set(), names: new Set() }, notes: Row[] = [], last = k.notes, settings = vault.settingsVersion
  let at = 0
  for (const e of vault.entries.values()) {
    if (last[at]?.note?.entry !== e && last[at + 1]?.note?.entry === e) at++
    const row = last[at++]
    notes.push(row?.note?.entry === e && row.note.seen.settings === settings ? row : noted(vault, k, ch, e.rel, e))
  }
  k.notes = notes
  const rest = others(vault, k, ch, off, k.off === [...off].join(","))
  if (k.rows.size !== notes.length + rest.length) gone(vault, k, ch)
  for (const row of ch.relinked) named(k, row, true)
  const again = new Set(ch.relinked)
  for (const n of ch.names) for (const row of k.byName.get(n) ?? []) again.add(row)
  for (const row of again) resolved(vault, k, row)
  return buildGraph([...notes, ...rest.filter((r) => r.file.links.length || k.inbound.get(r.path))], k.built)
}

export function vaultGraph(vault: Vault): Graph {
  const off = vault.switchedOff(), version = `${vault.version}:${vault.settingsVersion}:${[...off].join(",")}`
  const last = keptOf.get(vault)
  const was = last && last.plugins.length === LOADED.length && LOADED.every((p, i) => p === last.plugins[i]) ? last : null
  if (was?.version === version) return was.graph
  const k: Kept = was ?? { version: "", plugins: [...LOADED], off: "", graph: { nodes: [], edges: [] }, rows: new Map(), notes: [], byName: new Map(), inbound: new Map() }
  keptOf.delete(vault)
  k.built = follow(vault, k, off)
  Object.assign(k, { version, off: [...off].join(","), graph: Object.freeze(k.built.graph) })
  keptOf.set(vault, k)
  return k.graph
}

function linkNameFor(vault: Vault) {
  const count = new Map<string, number>()
  const nm = (p: string) => stemOf(p).toLowerCase()
  for (const p of [...vault.entries.keys(), ...vault.others.keys()]) count.set(nm(p), (count.get(nm(p)) ?? 0) + 1)
  return (p: string) => ((count.get(nm(p)) ?? 0) > 1 ? p.replace(/\.md$/i, "") : stemOf(p))
}

const depthOf = (v: unknown) => Math.max(1, Math.min(MAX_DEPTH, Math.trunc(Number(v) || 1)))

const shownCache = new WeakMap<Graph, Map<boolean, Graph>>()
function shown(g: Graph, all: boolean, keep = "") {
  const archived = all || plugin.settings().archived === true
  const hide = (n: GraphNode) => n.path !== keep && (!!n.excluded || (!archived && !!n.archived))
  if (!g.nodes.some(hide)) return g
  if (keep) return filterGraph(g, (n) => !hide(n))
  let byAll = shownCache.get(g)
  if (!byAll) shownCache.set(g, byAll = new Map())
  let hit = byAll.get(archived)
  if (!hit) byAll.set(archived, hit = Object.freeze(filterGraph(g, (n) => !hide(n))))
  return hit
}

plugin.route("GET", "graph", (req) => {
  const path = String(req.query.path ?? "")
  const all = vaultGraph(plugin.vault), archived = req.query.archived === "true"
  let g = shown(all, archived)
  if (path && g !== all && !g.nodes.some((n) => n.path === path)) g = shown(all, archived, path)
  if (!path) return g
  if (!plugin.vault.entries.has(path) && !plugin.vault.others.has(path)) {
    if (!fs.existsSync(plugin.vault.abs(path))) throw new HTTPError(404, `no file '${path}'`)
  }
  const local = localGraph(g, path, depthOf(req.query.depth))
  return { nodes: local.nodes.map((n) => ({ ...n, dist: local.dist.get(n.path) })), edges: local.edges }
})

const matchCache = new WeakMap<Graph, Map<string, string[] | string>>()
function matching(vault: Vault, q: string): string[] | string {
  const g = vaultGraph(vault)
  let byQ = matchCache.get(g)
  if (!byQ) matchCache.set(g, byQ = new Map())
  const hit = byQ.get(q)
  if (hit) return hit
  let out: string[] | string
  try {
    const node = parseSearch(q)
    out = node.t === "all" ? g.nodes.map((n) => n.path) : g.nodes.filter((n) => {
      const e = vault.entries.get(n.path), file = n.path.slice(n.path.lastIndexOf("/") + 1)
      const doc: SearchDoc = e ? { name: stemOf(n.path), file, path: n.path, text: e.body, tags: e.tags, props: e.fm, type: e.type } : { name: file, file, path: n.path, text: "" }
      return searchMatches(node, doc)
    }).map((n) => n.path)
  } catch (e) {
    if (!(e instanceof SearchError)) throw e
    out = e.message
  }
  if (byQ.size > 50) byQ.clear()
  byQ.set(q, out)
  return out
}

plugin.route("GET", "graph/match", (req) => {
  let qs: unknown
  try { qs = JSON.parse(String(req.query.q ?? "[]")) } catch { throw new HTTPError(400, "q is a JSON list of queries") }
  if (!Array.isArray(qs) || !qs.every((q): q is string => typeof q === "string")) throw new HTTPError(400, "q is a JSON list of queries")
  return { results: qs.map((q) => { const r = matching(plugin.vault, q); return typeof r === "string" ? { error: r } : { paths: r } }) }
})

plugin.block("graph", (ctx) => {
  const depth = depthOf(ctx.options.depth)
  const g = shown(vaultGraph(ctx.vault), false, ctx.path)
  ctx.source(localGraph(g, ctx.path, depth).nodes.map((n) => n.path))
  return localMarkdown(g, ctx.path, depth, linkNameFor(ctx.vault))
})

plugin.op({
  id: "graph.links",
  mcp: "links",
  summary: "A file's links: what links to it (its backlinks), what it links to, and with depth, what's further out in the graph.",
  help: `Links resolve like the app's ([[name]], a path, an alias; embeds and a canvas's cards count). Archived
files are left out unless asked for. depth 2 to 5 adds what's that many links away (the local graph).

  vau graph.links "Alice Park"
  vau graph.links Notes/Idea.md --depth 2`,
  kind: "read",
  params: {
    path: { type: "string", format: "path", required: true, description: "the file (Notes/Idea.md, or its name: Alice Park)" },
    depth: { type: "integer", minimum: 1, maximum: 5, default: 1, description: "how many links out (2 to 5: the files beyond its neighbours too)" },
    archived: { type: "boolean", description: "archived files too" },
  },
  args: ["path"],
  run: ({ path, depth, archived }) => {
    const g = shown(vaultGraph(plugin.vault), !!archived, path)
    if (!g.nodes.some((n) => n.path === path)) throw new OpError(`no file '${path}' in the graph`, 404)
    const local = localGraph(g, path, depth)
    const sorted = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b))
    return {
      path,
      in: sorted(g.edges.filter((e) => e.to === path || (e.both && e.from === path)).map((e) => (e.to === path ? e.from : e.to))),
      out: sorted(g.edges.filter((e) => e.from === path || (e.both && e.to === path)).map((e) => (e.from === path ? e.to : e.from))),
      further: depth > 1 ? [...local.dist].filter(([, d]) => d > 1).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).map(([p, d]) => ({ path: p, dist: d })) : [],
    }
  },
  text: (r) => [`Links to ${r.path} (${r.in.length}):`, ...(r.in.length ? r.in.map((x: string) => `- ${x}`) : ["- none"]),
    "", `Links from it (${r.out.length}):`, ...(r.out.length ? r.out.map((x: string) => `- ${x}`) : ["- none"]),
    ...(r.further.length ? ["", "Further out:", ...r.further.map((x: { path: string; dist: number }) => `- ${x.path} (${x.dist} ${x.dist === 1 ? "link" : "links"} away)`)] : [])].join("\n"),
})

