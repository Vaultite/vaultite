
export type GraphFile = { path: string; title: string; type: string | null; tags: string[]; links: string[]; props?: [string, string][]; archived?: boolean; excluded?: boolean }
export type GraphNode = { path: string; title: string; type: string | null; folder: string; tags: string[]; degree: number; archived?: boolean; excluded?: boolean; tag?: true }
export type GraphEdge = { from: string; to: string; both?: true; types?: string[] }
export type Graph = { nodes: GraphNode[]; edges: GraphEdge[] }

const topFolder = (path: string) => (path.includes("/") ? path.slice(0, path.indexOf("/")) : "")

export const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, "")

export const BODY = "body"
export const typesOf = (e: GraphEdge) => e.types ?? [BODY]

export type Links = [string, string | null][]
export type Linked = { file: GraphFile; links: Links }
type Drawn = Linked & { src: Linked; node: GraphNode | null }
export type Built = { graph: Graph; of: Map<string, Drawn>; pairs: Map<string, GraphEdge>; order: Drawn[] }

const nodeOf = (f: GraphFile, degree: number): GraphNode => Object.freeze({ path: f.path, title: f.title, type: f.type, folder: topFolder(f.path), tags: f.tags, degree,
  ...(f.archived ? { archived: true } : {}), ...(f.excluded ? { excluded: true } : {}) })

const pairOf = (a: string, b: string) => (a < b ? `${a}\0${b}` : `${b}\0${a}`)

function edgeOf(of: Map<string, Drawn>, pair: string): GraphEdge | null {
  const [pa, pb] = pair.split("\0"), a = of.get(pa), b = of.get(pb)
  if (!a || !b) return null
  const ta = a.links.filter(([, to]) => to === pb).map(([t]) => t), tb = b.links.filter(([, to]) => to === pa).map(([t]) => t)
  if (!ta.length && !tb.length) return null
  const types = [...new Set([...ta, ...tb])]
  return Object.freeze({ from: ta.length ? pa : pb, to: ta.length ? pb : pa, ...(ta.length && tb.length ? { both: true as const } : {}),
    ...(types.length > 1 || types[0] !== BODY ? { types } : {}) })
}

const sameEdge = (a: GraphEdge, b: GraphEdge) => a.from === b.from && a.both === b.both && a.types?.join("\0") === b.types?.join("\0")

function pairsOf(path: string, links: Links, into: Set<string>) {
  for (const [, to] of links) if (to !== null && to !== path) into.add(pairOf(path, to))
}

type Redrawn = { swapped: Map<GraphEdge, GraphEdge | null>; added: GraphEdge[]; degree: Map<string, number> }
const bump = (degree: Map<string, number>, e: GraphEdge, by: number) => { for (const p of [e.from, e.to]) degree.set(p, (degree.get(p) ?? 0) + by) }

function withoutFiles(was: Built, gone: Set<string>, r: Redrawn) {
  for (const p of gone) was.of.delete(p)
  for (const e of was.graph.edges) {
    if (!gone.has(e.from) && !gone.has(e.to)) continue
    r.swapped.set(e, null); bump(r.degree, e, -1)
    was.pairs.delete(pairOf(e.from, e.to))
  }
}

function redraw(was: Built, pair: string, r: Redrawn) {
  const old = was.pairs.get(pair) ?? null, e = edgeOf(was.of, pair)
  if (old && e && sameEdge(old, e)) return
  if (old) { r.swapped.set(old, e); bump(r.degree, old, -1) } else if (e) r.added.push(e)
  if (e) { was.pairs.set(pair, e); bump(r.degree, e, 1) } else was.pairs.delete(pair)
}

function drawnOf(files: Linked[], was: Built): (Drawn | undefined)[] {
  let shift = 0
  return files.map((f, i) => {
    if (was.order[i + shift]?.src === f) return was.order[i + shift]
    if (was.order[i + shift + 1]?.src === f) return was.order[i + ++shift]
    return was.of.get(f.file.path)
  })
}

export function buildGraph(files: Linked[], consumed?: Built): Built {
  const was = consumed
  if (!was) return buildAll(files)
  const { of, pairs } = was, touched = new Set<string>(), drawn = drawnOf(files, was), relinked: number[] = []
  for (let i = 0; i < files.length; i++) if (drawn[i]?.links !== files[i].links && relinked.push(i) > files.length / 8) return buildAll(files)
  const r: Redrawn = { swapped: new Map(), added: [], degree: new Map() }
  if (of.size + relinked.filter((i) => !drawn[i]).length > files.length) {
    const now = new Set(files.map((f) => f.file.path))
    withoutFiles(was, new Set([...of.keys()].filter((p) => !now.has(p))), r)
  }
  for (const i of relinked) {
    const f = files[i], path = f.file.path, had = drawn[i]
    if (had) pairsOf(path, had.links, touched)
    const d = drawn[i] = had ?? { src: f, file: f.file, links: f.links, node: null }
    d.links = f.links
    of.set(path, d)
    pairsOf(path, f.links, touched)
  }
  for (const pair of touched) redraw(was, pair, r)
  const edges = r.swapped.size ? was.graph.edges.flatMap((e) => { const x = r.swapped.get(e); return x === undefined ? [e] : x ? [x] : [] }) : [...was.graph.edges]
  edges.push(...r.added)
  const order: Drawn[] = [], bumped = r.degree.size > 0
  const nodes = files.map((f, i) => {
    const d = drawn[i]!, by = bumped ? r.degree.get(f.file.path) : 0
    if (!d.node || d.file !== f.file || by) { d.node = nodeOf(f.file, (d.node?.degree ?? 0) + (by ?? 0)); d.file = f.file }
    d.src = f; order.push(d)
    return d.node
  })
  return { graph: { nodes, edges }, of, pairs, order }
}

function buildAll(files: Linked[]): Built {
  const of = new Map<string, Drawn>(), pairs = new Map<string, GraphEdge>(), degree = new Map<string, number>()
  const order = files.map((f): Drawn => ({ src: f, file: f.file, links: f.links, node: null }))
  for (const d of order) of.set(d.file.path, d)
  const edges: GraphEdge[] = [], all = new Set<string>()
  for (const f of files) pairsOf(f.file.path, f.links, all)
  for (const pair of all) {
    const e = edgeOf(of, pair)
    if (!e) continue
    pairs.set(pair, e); edges.push(e); bump(degree, e, 1)
  }
  const nodes = order.map((d) => d.node = nodeOf(d.file, degree.get(d.file.path) ?? 0))
  return { graph: { nodes, edges }, of, pairs, order }
}

function adjacency(g: Graph) {
  const adj = new Map<string, Set<string>>()
  for (const n of g.nodes) adj.set(n.path, new Set())
  for (const e of g.edges) { adj.get(e.from)?.add(e.to); adj.get(e.to)?.add(e.from) }
  return adj
}

// Obsidian's deepest local graph.
export const MAX_DEPTH = 5

export type Direction = { incoming?: boolean; outgoing?: boolean; neighbors?: boolean }

const follows = (e: GraphEdge, p: string, dir: Direction) =>
  (dir.outgoing !== false && (e.from === p || (!!e.both && e.to === p))) || (dir.incoming !== false && (e.to === p || (!!e.both && e.from === p)))

export function localGraph(g: Graph, path: string, depth = 1, dir: Direction = {}): Graph & { dist: Map<string, number> } {
  const dist = new Map<string, number>()
  if (!g.nodes.some((n) => n.path === path)) return { nodes: [], edges: [], dist }
  const all = dir.incoming !== false && dir.outgoing !== false
  dist.set(path, 0)
  for (let d = 1, grew = true; grew && d <= Math.max(1, Math.min(MAX_DEPTH, depth)); d++) {
    grew = false
    for (const e of g.edges) {
      const a = dist.get(e.from), b = dist.get(e.to)
      if (a === d - 1 && b === undefined && (all || follows(e, e.from, dir))) { dist.set(e.to, d); grew = true }
      else if (b === d - 1 && a === undefined && (all || follows(e, e.to, dir))) { dist.set(e.from, d); grew = true }
    }
  }
  const outward = (e: GraphEdge) => {
    const a = dist.get(e.from)!, b = dist.get(e.to)!
    return Math.abs(a - b) === 1 && (all || follows(e, a < b ? e.from : e.to, dir))
  }
  return {
    nodes: g.nodes.filter((n) => dist.has(n.path)),
    edges: g.edges.filter((e) => dist.has(e.from) && dist.has(e.to) && (dir.neighbors !== false || outward(e))),
    dist,
  }
}

export const isAttachment = (n: GraphNode) => !n.tag && !/\.md$/i.test(n.path)

export function withTags(g: Graph): Graph {
  const tags = new Map<string, GraphNode>()
  const edges: GraphEdge[] = []
  for (const n of g.nodes) {
    if (n.tag) continue
    for (const t of new Set(n.tags.map((x) => x.toLowerCase()))) {
      let node = tags.get(t)
      if (!node) tags.set(t, node = { path: `#${n.tags.find((x) => x.toLowerCase() === t)}`, title: "", type: null, folder: "", tags: [], degree: 0, tag: true })
      node.degree++
      edges.push({ from: n.path, to: node.path })
    }
  }
  for (const n of tags.values()) n.title = n.path
  return tags.size ? { nodes: [...g.nodes, ...tags.values()], edges: [...g.edges, ...edges] } : g
}

export function filterGraph(g: Graph, keep: (n: GraphNode) => boolean): Graph {
  const nodes = g.nodes.filter(keep)
  const on = new Set(nodes.map((n) => n.path))
  return { nodes, edges: g.edges.filter((e) => on.has(e.from) && on.has(e.to)) }
}

export function localMarkdown(g: Graph, path: string, depth = 1, linkName: (path: string) => string = nameOf) {
  const local = localGraph(g, path, depth)
  if (!local.nodes.length) return "_Not in the graph._"
  const adj = adjacency(g)
  const outOf = new Set(g.edges.filter((e) => e.from === path || (e.both && e.to === path)).map((e) => (e.from === path ? e.to : e.from)))
  const inTo = new Set(g.edges.filter((e) => e.to === path || (e.both && e.from === path)).map((e) => (e.to === path ? e.from : e.to)))
  const link = (p: string) => `[[${linkName(p)}]]`
  const byName = (a: string, b: string) => nameOf(a).localeCompare(nameOf(b))
  const first = [...(adj.get(path) ?? [])].sort(byName)
  if (!first.length) return "_No links to or from this file._"
  const parts = [`**Linked with ${first.length} file${first.length === 1 ? "" : "s"}**`,
    first.map((p) => `- ${link(p)}${outOf.has(p) && inTo.has(p) ? " (both ways)" : outOf.has(p) ? " (links to it)" : " (links here)"}`).join("\n")]
  if (depth >= 2) {
    const second = local.nodes.filter((n) => local.dist.get(n.path) === 2).map((n) => n.path).sort(byName)
    const MAX = 60
    if (second.length) {
      const more = second.length > MAX ? `\n- …and ${second.length - MAX} more` : ""
      parts.push(`**Two links away (${second.length})**`, second.slice(0, MAX).map((p) => `- ${link(p)}`).join("\n") + more)
    }
  }
  return parts.join("\n\n")
}

export type ColorGroup = { query: string; color: string; hidden?: boolean }
export type ColorBy = "folder" | "type" | "none"
export type LegendRow = { key: string; label: string; tok: string; count: number; hidden: boolean; group?: number; auto?: string }

export const PALETTE = ["--blue", "--green", "--orange", "--purple", "--pink", "--teal", "--yellow", "--indigo", "--red"]
const TAG_TOKEN = "--muted-foreground"
export const tokenOf = (color: unknown) => (typeof color === "string" && /^[a-z][a-z0-9-]*$/.test(color) ? `--${color}` : "--gray")
const autoOf = (by: ColorBy, n: GraphNode) => (by === "type" ? n.type ?? "" : n.folder)
export const autoLabel = (by: ColorBy, g: string) => g || (by === "type" ? "No type" : "Top level")

export function grouping(g: Graph | null, by: ColorBy, groups: ColorGroup[], sets: (Set<string> | null)[], hidden: Set<string>) {
  const at = new Map<string, number>()
  const count = new Map<string, number>()
  const mine = groups.map(() => 0)
  for (const n of g?.nodes ?? []) {
    if (n.tag) continue
    const i = groups.findIndex((_, j) => !!sets[j]?.has(n.path))
    if (i >= 0) { at.set(n.path, i); mine[i]++; continue }
    if (by === "none") continue
    const k = autoOf(by, n)
    count.set(k, (count.get(k) ?? 0) + 1)
  }
  const order = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const free = PALETTE.filter((t) => !groups.some((x) => tokenOf(x.color) === t))
  const tok = new Map(order.map(([k], i) => [k, free[i] ?? "--gray"]))
  const rows: LegendRow[] = [
    ...groups.map((x, i): LegendRow => ({ key: `group:${i}`, label: x.query, tok: tokenOf(x.color), count: mine[i], hidden: !!x.hidden, group: i })),
    ...order.map(([k, c]): LegendRow => ({ key: `${by}:${k}`, label: autoLabel(by, k), tok: tok.get(k)!, count: c, hidden: hidden.has(`${by}:${k}`), auto: k })),
  ]
  return {
    rows,
    colorOf: (n: GraphNode) => {
      if (n.tag) return TAG_TOKEN
      const i = at.get(n.path)
      return i !== undefined ? tokenOf(groups[i].color) : by === "none" ? "--gray" : tok.get(autoOf(by, n)) ?? "--gray"
    },
    hides: (n: GraphNode) => {
      if (n.tag) return false
      const i = at.get(n.path)
      return i !== undefined ? !!groups[i].hidden : by !== "none" && hidden.has(`${by}:${autoOf(by, n)}`)
    },
  }
}

export function linkTypes(g: Graph | null): [string, number][] {
  const count = new Map<string, number>()
  for (const e of g?.edges ?? []) for (const t of typesOf(e)) count.set(t, (count.get(t) ?? 0) + 1)
  return [...count].sort((a, b) => (a[0] === BODY ? -1 : b[0] === BODY ? 1 : b[1] - a[1] || a[0].localeCompare(b[0])))
}

export const linkColour = (e: GraphEdge, colors: Record<string, string>, hidden: Set<string>) => {
  const t = typesOf(e).find((x) => !hidden.has(x) && colors[x])
  return t ? tokenOf(colors[t]) : null
}

export function withoutLinks(g: Graph, hidden: Set<string>): Graph {
  return hidden.size ? { nodes: g.nodes, edges: g.edges.filter((e) => typesOf(e).some((t) => !hidden.has(t))) } : g
}
