// node heapdiff.mjs a.heapsnapshot b.heapsnapshot [--paths "name substring"]: what b has that a hasn't, by class; retainer paths for one.
import fs from "node:fs"
const [fa, fb] = process.argv.slice(2); const pi = process.argv.indexOf("--paths"); const WANT = pi > 0 ? process.argv[pi + 1] : ""
function load(f) {
  const s = JSON.parse(fs.readFileSync(f, "utf8")), m = s.snapshot.meta, F = m.node_fields.length, E = m.edge_fields.length
  const ix = Object.fromEntries(m.node_fields.map((n, i) => [n, i])), ex = Object.fromEntries(m.edge_fields.map((n, i) => [n, i]))
  return { s, m, F, E, ix, ex, types: m.node_types[0], etypes: m.edge_types[0], strings: s.strings, nodes: s.nodes, edges: s.edges }
}
const name = (h, i) => { const t = h.types[h.nodes[i + h.ix.type]]; const n = h.strings[h.nodes[i + h.ix.name]]; return t === "object" || t === "closure" || t === "native" ? `${t} ${n.slice(0, 70)}` : t === "string" || t === "concatenated string" ? "string" : t }
const A = load(fa), B = load(fb)
const ids = new Set(); for (let i = 0; i < A.nodes.length; i += A.F) ids.add(A.nodes[i + A.ix.id])
const groups = new Map(); let det = 0, detNew = 0
for (let i = 0; i < B.nodes.length; i += B.F) {
  const d = B.ix.detachedness !== undefined && B.nodes[i + B.ix.detachedness] === 2; if (d) det++
  if (ids.has(B.nodes[i + B.ix.id])) continue
  if (d) detNew++
  const t = B.types[B.nodes[i + B.ix.type]]; if (t === "hidden" || t === "synthetic") continue
  const k = name(B, i), g = groups.get(k) ?? { n: 0, size: 0 }; g.n++; g.size += B.nodes[i + B.ix.self_size]; groups.set(k, g)
}
console.log(`detached in b: ${det} (new: ${detNew})`)
for (const [k, v] of [...groups].sort((x, y) => y[1].size - x[1].size).slice(0, 45)) console.log(`${String(v.n).padStart(7)} ${String(Math.round(v.size / 1024)).padStart(7)}KB  ${k}`)
if (WANT) {
  // retainers: BFS from root, print shortest path to a few new nodes whose name includes WANT
  const h = B, N = h.nodes.length / h.F, first = new Int32Array(N + 1); let e = 0
  for (let n = 0; n < N; n++) { first[n] = e; e += h.nodes[n * h.F + h.ix.edge_count] } first[N] = e
  const parent = new Int32Array(N).fill(-1), via = new Int32Array(N).fill(-1); const q = [0]; parent[0] = 0
  for (let qi = 0; qi < q.length; qi++) { const n = q[qi]
    for (let k = first[n]; k < first[n + 1]; k++) { const et = h.etypes[h.edges[k * h.E + h.ex.type]]; if (et === "weak" || et === "shortcut") continue
      const to = h.edges[k * h.E + h.ex.to_node] / h.F; if (parent[to] === -1) { parent[to] = n; via[to] = k; q.push(to) } } }
  let shown = 0; const seen = new Set()
  for (let n = 0; n < N && shown < 8; n++) { const i = n * h.F; if (ids.has(h.nodes[i + h.ix.id]) || !name(h, i).includes(WANT) || parent[n] === -1) continue
    const path = []; for (let c = n; c !== 0; c = parent[c]) { const k = via[c], et = h.etypes[h.edges[k * h.E + h.ex.type]], en = h.edges[k * h.E + h.ex.name_or_index]; path.push(`${et === "element" || et === "hidden" ? `[${en}]` : h.strings[en]?.slice(0, 40)} → ${name(h, c * h.F).slice(0, 60)}`) }
    const sig = path.slice(-6).join("|"); if (seen.has(sig)) continue; seen.add(sig); shown++
    console.log("\n" + path.reverse().slice(0, 28).join("\n  ")) }
}
