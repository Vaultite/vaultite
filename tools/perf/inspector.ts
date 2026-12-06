// A Node process's inspector (--inspect=<port>), for the perf tools: evaluate, heap snapshots and what they hold, a CPU profile's stalls.
import path from "node:path"
import { z } from "zod"

const Targets = z.array(z.object({ webSocketDebuggerUrl: z.string() }))
const Message = z.object({ id: z.number().optional(), method: z.string().optional(), params: z.object({ chunk: z.string().optional() }).optional(),
  error: z.object({ message: z.string() }).optional(), result: z.record(z.string(), z.unknown()).optional() })
const Evaluated = z.object({ result: z.object({ value: z.unknown().optional() }), exceptionDetails: z.unknown().optional() })

export type Inspector = Awaited<ReturnType<typeof inspect>>

export async function inspect(port: number) {
  let url = ""
  for (let i = 0; i < 100 && !url; i++) {
    try { url = Targets.parse(await (await fetch(`http://127.0.0.1:${port}/json/list`)).json())[0].webSocketDebuggerUrl } catch { await new Promise((r) => setTimeout(r, 100)) }
  }
  if (!url) throw new Error(`no inspector on 127.0.0.1:${port}`)
  const ws = new WebSocket(url)
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail })
  let id = 0
  const pending = new Map<number, (m: z.infer<typeof Message>) => void>(), chunks: string[] = []
  ws.onmessage = (e) => {
    const m = Message.parse(JSON.parse(String(e.data)))
    if (m.id !== undefined) { pending.get(m.id)?.(m); pending.delete(m.id) } else if (m.method === "HeapProfiler.addHeapSnapshotChunk") chunks.push(m.params?.chunk ?? "")
  }
  const call = async (method: string, params: Record<string, unknown> = {}) => {
    const m = await new Promise<z.infer<typeof Message>>((ok) => { const i = ++id; pending.set(i, ok); ws.send(JSON.stringify({ id: i, method, params })) })
    if (m.error) throw new Error(`${method}: ${m.error.message}`)
    return m.result ?? {}
  }
  return {
    call,
    /** An expression's value in the process, as JSON gives it. */
    async evaluate(expression: string): Promise<unknown> {
      const r = Evaluated.parse(await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }))
      if (r.exceptionDetails) throw new Error(`${expression.slice(0, 80)}: ${JSON.stringify(r.exceptionDetails).slice(0, 400)}`)
      return r.result.value
    },
    /** The heap after a collection, as a .heapsnapshot file's text. */
    async snapshot() {
      chunks.length = 0
      await call("HeapProfiler.collectGarbage")
      await call("HeapProfiler.takeHeapSnapshot", { reportProgress: false })
      return chunks.splice(0).join("")
    },
    close: () => ws.close(),
  }
}

const Snapshot = z.object({ snapshot: z.object({ meta: z.object({ node_fields: z.array(z.string()), node_types: z.tuple([z.array(z.string())]).rest(z.unknown()) }) }),
  nodes: z.array(z.number()), strings: z.array(z.string()) })

/** What a heap snapshot holds, largest first: its objects by constructor, its strings and code by type. */
export function heapGroups(text: string) {
  const s = Snapshot.parse(JSON.parse(text)), fields = s.snapshot.meta.node_fields, F = fields.length
  const iType = fields.indexOf("type"), iName = fields.indexOf("name"), iSize = fields.indexOf("self_size"), types = s.snapshot.meta.node_types[0]
  const groups = new Map<string, { n: number; size: number }>()
  for (let i = 0; i < s.nodes.length; i += F) {
    const type = types[s.nodes[i + iType]]
    const what = type === "object" || type === "closure" || type === "native" ? `${type} ${s.strings[s.nodes[i + iName]].slice(0, 60)}` : type
    const g = groups.get(what) ?? { n: 0, size: 0 }
    g.n++; g.size += s.nodes[i + iSize]
    groups.set(what, g)
  }
  return [...groups].sort((a, b) => b[1].size - a[1].size).map(([what, g]) => ({ what, n: g.n, kb: Math.round(g.size / 1024) }))
}

const Profile = z.object({
  nodes: z.array(z.object({ id: z.number(), children: z.array(z.number()).optional(),
    callFrame: z.object({ functionName: z.string(), url: z.string(), lineNumber: z.number() }) })),
  startTime: z.number(), samples: z.array(z.number()), timeDeltas: z.array(z.number()),
})

/** Where each stall's time went (a stall's `hr` is process.hrtime's microseconds, the profile's clock): its samples' nearest frame in the checkout's own code (not node's, not a package's), stalls of one place together. */
export function stallsIn(profile: unknown, stalls: { hr: number; ms: number }[], root: string) {
  const p = Profile.parse(profile), byId = new Map(p.nodes.map((n) => [n.id, n])), parent = new Map<number, number>()
  for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
  const own = (id: number) => {
    for (let at: number | undefined = id; at !== undefined; at = parent.get(at)) {
      const f = byId.get(at)!.callFrame
      if (f.url.startsWith("file:") && !f.url.includes("/node_modules/")) return `${f.functionName || "(anonymous)"} ${path.relative(root, f.url.replace(/^file:\/\//, ""))}:${f.lineNumber + 1}`
    }
    const f = byId.get(id)!.callFrame
    return `${f.functionName || "(anonymous)"} ${f.url ? path.basename(f.url) : "(native)"}`
  }
  const times: number[] = []
  let t = p.startTime
  for (const d of p.timeDeltas) { t += d; times.push(t) }
  const places = new Map<string, { ms: number; n: number }>()
  for (const s of stalls) {
    const from = s.hr, to = from + (s.ms + 10) * 1000, hits = new Map<string, number>()
    for (let i = 0; i < times.length; i++) if (times[i] >= from && times[i] <= to) { const k = own(p.samples[i]); hits.set(k, (hits.get(k) ?? 0) + 1) }
    const top = [...hits].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "(no samples: not on the CPU)"
    const g = places.get(top) ?? { ms: 0, n: 0 }
    g.ms += s.ms; g.n++
    places.set(top, g)
  }
  return [...places].sort((a, b) => b[1].ms - a[1].ms).map(([top, g]) => ({ top, ms: g.ms, n: g.n }))
}
