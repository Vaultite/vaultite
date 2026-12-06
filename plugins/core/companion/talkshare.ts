import { z } from "zod"
import { logger, type Machine, MACHINE_CLIENT } from "../../../core/plugins.ts"
import { plugin } from "./self.ts"
import { Entry } from "./talkentry.ts"
import type { TalkLog } from "./talklog.ts"
import { talk, written } from "./talkwriter.ts"

const said = logger("companion")
const PAGE = 500, PUSH_MS = 300, PULL_MS = 30_000, KEY = "talk-peers"
const Entries = z.array(z.unknown()).catch([]).transform((list) => list.flatMap((x) => Entry.safeParse(x).data ?? []))
export const SyncAsk = z.object({ me: z.string().max(40).catch(""), store: z.string().catch(""), after: z.number().int().min(0).catch(0), entries: Entries })
const Answer = z.object({ store: z.string().min(1), seq: z.number(), more: z.boolean().catch(false), entries: Entries })
const Cursors = z.record(z.string(), z.object({ store: z.string(), seq: z.number() })).catch({})

export function syncIn(log: TalkLog, asked: z.infer<typeof SyncAsk>) {
  const added = log.append(asked.entries.slice(0, PAGE), asked.me || "peer").length, store = log.origin()
  return { store, added, ...log.since(asked.store === store ? asked.after : 0, PAGE, asked.me) }
}

type Peer = Machine & { via?: string }
async function peers() {
  const own = await plugin.ask<string>("machines:vault", "")
  return own ? (await plugin.ask<Peer[]>("machines", [])).filter((m) => !m.self && !m.via && m.online && m.url && m.vault === own) : []
}

const cursors = () => Cursors.parse(plugin.kept(KEY, {}))
async function syncWith(m: Peer, entries: Entry[]) {
  for (let i = 0, more = true; more || i < entries.length; i += PAGE) {
    const was = cursors()[m.id], body = { me: talk.origin(), store: was?.store ?? "", after: was?.seq ?? 0, entries: entries.slice(i, i + PAGE) }
    const r = await fetch(`${m.url}/api/ops/companion.log-sync`, { method: "POST", headers: { ...MACHINE_CLIENT, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) })
    if (!r.ok) return void (r.status === 404 || said.warn("a machine didn't share the talk's log", { machine: m.label, status: r.status }))
    const got = Answer.parse(await r.json())
    talk.append(got.entries, got.store)
    plugin.keep(KEY, { ...cursors(), [m.id]: { store: got.store, seq: got.seq } })
    more = got.more
  }
}

const lanes = new Map<string, Promise<void>>()
let pending: Entry[] = [], pushing: ReturnType<typeof setTimeout> | null = null
export async function syncNow() {
  if (pushing) clearTimeout(pushing)
  pushing = null
  const send = pending
  pending = []
  await Promise.all((await peers()).map((m) => {
    const next = (lanes.get(m.id) ?? Promise.resolve()).then(() => syncWith(m, send)).catch(() => {})
    lanes.set(m.id, next)
    return next
  }))
}

const news = talk.onAppend((added, from) => {
  if (from || !plugin.loaded) return
  pending.push(...added)
  pushing ??= setTimeout(() => void syncNow(), PUSH_MS)
  pushing.unref?.()
})
const first = setTimeout(() => { written(); void syncNow() }, 4000), every = setInterval(() => { if (plugin.loaded) void syncNow() }, PULL_MS)
first.unref?.()
every.unref?.()
plugin.onUnload(() => { news(); clearTimeout(first); clearInterval(every); if (pushing) clearTimeout(pushing); pushing = null; pending = [] })

plugin.op({
  id: "companion.log-sync",
  owner: "the companion's talk",
  summary: "Share the talk's log with another machine serving this vault: take the entries it sends, answer the ones it lacks after its cursor. Machines call it of each other; an id either has is kept once.",
  kind: "write",
  lock: false,
  mcp: false,
  params: { me: { type: "string", description: "the asking log's own id" }, store: { type: "string", description: "this log's id as the asker last saw it" },
    after: { type: "integer", minimum: 0, description: "its cursor here: how many arrivals it has read" }, entries: { type: "array", description: "entries it made, at most 500" } },
  run: async (p) => syncIn(written(), SyncAsk.parse(p)),
  text: (r) => `Took ${r.added}, gave ${r.entries.length}${r.more ? ", more to come" : ""}.`,
})
