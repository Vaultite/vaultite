import { z } from "zod"
import { logger, type Machine, MACHINE_CLIENT } from "../../../core/plugins.ts"
import { plugin } from "./self.ts"
import { Entry } from "./talkentry.ts"
import type { TalkLog } from "./talklog.ts"
import { talk, written } from "./talkwriter.ts"

const said = logger("companion")
const PAGE = 500, PUSH_MS = 300, PULL_MS = 30_000, KEY = "talk-shared"
const Entries = z.array(z.unknown()).catch([]).transform((list) => list.flatMap((x) => Entry.safeParse(x).data ?? []))
const offset = z.number().int().min(0).catch(0)
export const SyncAsk = z.object({ me: z.string().max(40).catch(""), store: z.string().catch(""), after: offset, entries: Entries, base: offset, upTo: offset })
const Answer = z.object({ store: z.string().min(1), seq: z.number(), more: z.boolean().catch(false), entries: Entries })
const Peer = z.object({ space: z.string().catch(""), got: offset, mine: z.string().catch(""), gave: offset })
type Peer = z.infer<typeof Peer>
const Peers = z.record(z.string(), Peer).catch({})
export type Shared = { peers: () => Record<string, Peer>; keep: (all: Record<string, Peer>) => void }
const NEW: Peer = { space: "", got: 0, mine: "", gave: 0 }

export function syncIn(log: TalkLog, kept: Shared, asked: z.infer<typeof SyncAsk>) {
  const space = log.space(), all = kept.peers(), was = all[asked.me] ?? NEW, ours = was.mine === space ? was.gave : 0
  const added = log.append(asked.entries.slice(0, PAGE), asked.me || "peer").length
  const got = was.got >= asked.base ? Math.max(was.got, asked.upTo) : was.got, after = asked.store === space ? asked.after : 0
  if (asked.me) kept.keep({ ...all, [asked.me]: { ...was, got, mine: space, gave: Math.max(ours, after) } })
  return { store: space, added, ...log.since(after, PAGE, asked.me) }
}

export type SyncBody = z.input<typeof SyncAsk>
type Reach = (body: SyncBody) => Promise<z.infer<typeof Answer> | null>
export async function syncOut(log: TalkLog, kept: Shared, theirs: string, reach: Reach) {
  for (let more = true; more;) {
    const was = kept.peers()[theirs] ?? NEW, space = log.space(), base = was.mine === space ? was.gave : 0, out = log.since(base, PAGE, theirs)
    const got = await reach({ me: log.origin(), store: was.space, after: was.got, entries: out.entries, base, upTo: out.seq })
    if (!got) return false
    log.append(got.entries, theirs)
    kept.keep({ ...kept.peers(), [theirs]: { space: got.store, got: got.seq, mine: space, gave: out.seq } })
    more = got.more || out.more
  }
  return true
}

const shared: Shared = { peers: () => Peers.parse(plugin.kept(KEY, {})), keep: (all) => void plugin.keep(KEY, all) }
type Far = Machine & { via?: string }
async function peers() {
  const own = await plugin.ask<string>("machines:vault", "")
  return own ? (await plugin.ask<Far[]>("machines", [])).filter((m) => !m.self && !m.via && m.online && m.url && m.vault === own) : []
}
const HEAD = { ...MACHINE_CLIENT, "Content-Type": "application/json" }
const reachTo = (m: Far): Reach => async (body) => {
  const r = await fetch(`${m.url}/api/ops/companion.log-sync`, { method: "POST", headers: HEAD, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) }).catch(() => null)
  if (r && !r.ok && r.status !== 404) said.warn("a machine didn't share the talk's log", { machine: m.label, status: r.status })
  return r?.ok ? Answer.safeParse(await r.json().catch(() => null)).data ?? null : null
}

const stores = new Map<string, string>(), lanes = new Map<string, Promise<unknown>>()
async function storeOf(m: Far) {
  const known = stores.get(m.id) ?? (await reachTo(m)({ me: "", store: "", after: Number.MAX_SAFE_INTEGER, entries: [], base: 0, upTo: 0 }))?.store.split(".")[0]
  if (known) stores.set(m.id, known)
  return known
}
let pushing: ReturnType<typeof setTimeout> | null = null
export async function syncNow() {
  if (pushing) clearTimeout(pushing)
  pushing = null
  const far = await peers()
  if (!far.length) return
  const log = written()
  await Promise.all(far.map((m) => {
    const next = (lanes.get(m.id) ?? Promise.resolve()).then(async () => { const theirs = await storeOf(m); return theirs ? syncOut(log, shared, theirs, reachTo(m)) : false }).catch(() => false)
    lanes.set(m.id, next)
    return next
  }))
}

const news = talk.onAppend((_, from) => {
  if (from || !plugin.loaded) return
  pushing ??= setTimeout(() => void syncNow(), PUSH_MS)
  pushing.unref?.()
})
const first = setTimeout(() => void syncNow(), 4000), every = setInterval(() => { if (plugin.loaded) void syncNow() }, PULL_MS)
first.unref?.()
every.unref?.()
plugin.onUnload(() => { news(); clearTimeout(first); clearInterval(every); if (pushing) clearTimeout(pushing); pushing = null })

plugin.op({
  id: "companion.log-sync",
  owner: "the companion's talk",
  summary: "Share the talk's log with another machine serving this vault: take the entries it sends, answer the ones it lacks after its cursor. Machines call it of each other; an id either has is kept once.",
  kind: "write",
  lock: false,
  sync: false,
  mcp: false,
  params: { me: { type: "string", description: "the asking log's own id" }, store: { type: "string", description: "this log's id as the asker last saw it" },
    after: { type: "integer", minimum: 0, description: "its cursor here: how far into this log's arrivals it has read" }, entries: { type: "array", description: "entries it made, at most 500" },
    base: { type: "integer", minimum: 0, description: "where the entries it sends start in its own arrivals" }, upTo: { type: "integer", minimum: 0, description: "and where they end" } },
  run: async (p) => syncIn(written(), shared, SyncAsk.parse(p)),
  text: (r) => `Took ${r.added}, gave ${r.entries.length}${r.more ? ", more to come" : ""}.`,
})
