import fs from "node:fs"
import path from "node:path"
import { portOf } from "../../../core/listening.ts"
import type { VaultTest } from "./harness.ts"
import type { Entry, SaidEntry } from "../../../plugins/core/companion/talkentry.ts"
import type { Shared, SyncBody } from "../../../plugins/core/companion/talkshare.ts"

type Check = VaultTest["check"]
const DAY = 86_400_000, t0 = Date.UTC(2026, 10, 3, 12)
const all = (...xs: unknown[]) => xs.every(Boolean)
const ids = (es: Entry[]) => es.map((e) => e.id).join()
const ask = (id: string, t: number, channel = "voice"): SaidEntry => ({ id, t, kind: "ask", channel, text: `ask ${id}` })
const logIn = async (dir: string) => (await import("../../../plugins/core/companion/talklog.ts")).talkLog(() => dir)
const line = (e: Entry) => `${JSON.stringify(e)}\n`

async function onceById(check: Check, tmp: string) {
  const dir = path.join(tmp, "talk-ids"), log = await logIn(dir)
  log.append([ask("m1", t0)])
  check("talk log: an id it has is kept once, whatever day it comes back on", all(log.append([ask("m1", t0 + DAY), ask("m1", t0 - DAY)]).length === 0, log.page({ limit: 9 }).entries.length === 1, log.has("m1")))
  log.append([ask("m2", t0 - 5 * DAY, "note"), { id: "s1", t: t0 - 9 * DAY, kind: "summary", text: "Earlier.", from: 0, to: t0 - 9 * DAY }])
  const p1 = log.page({ limit: 1, filter: { channels: ["voice"] } })
  check("talk log: a page that took the last entry of its filter says nothing is before it", all(ids(p1.entries) === "m1", p1.before === null), p1)
  check("talk log: a rare kind is found far back", ids(log.page({ limit: 1, filter: { kinds: ["summary"] } }).entries) === "s1")
}

async function tornAndCrashed(check: Check, tmp: string) {
  const dir = path.join(tmp, "talk-torn"), talk = path.join(dir, "talk"), day = path.join(talk, "2026-11-03.jsonl")
  fs.mkdirSync(talk, { recursive: true })
  fs.writeFileSync(day, `${line(ask("c1", t0))}${line(ask("c2", t0 + 1))}{"id":"c3","t":17`)
  fs.writeFileSync(path.join(talk, "_arrivals.log"), `${JSON.stringify([t0, "c1", "", "ask", "voice"])}\n[17`)
  const log = await logIn(dir)
  const first = log.since(0, 10)
  check("talk log: an entry kept just before a crash, its arrival never noted, is still shared", ids(first.entries) === "c1,c2", first)
  log.append([ask("c4", t0 + 2)])
  const again = await logIn(dir), next = log.since(first.seq, 10)
  check("talk log: a line cut short takes neither its neighbours nor a cursor with it", all(ids(again.page({ limit: 9 }).entries) === "c1,c2,c4", ids(next.entries) === "c4", !next.more, log.since(next.seq, 10).entries.length === 0), [next])
}

const memory = (): Shared => { let all = {}; return { peers: () => all, keep: (next) => { all = next } } }
async function pair(tmp: string, name: string) {
  const Sh = await import("../../../plugins/core/companion/talkshare.ts")
  const a = await logIn(path.join(tmp, `${name}-a`)), b = await logIn(path.join(tmp, `${name}-b`)), keptA = memory(), keptB = memory()
  const net = { up: true, lost: false, sent: 0 }
  const reach = async (body: SyncBody) => {
    if (!net.up) return null
    const asked = Sh.SyncAsk.parse(JSON.parse(JSON.stringify(body)))
    net.sent += asked.entries.length
    const answer = Sh.syncIn(b, keptB, asked)
    return net.lost ? null : answer
  }
  return { a, b, net, sync: () => Sh.syncOut(a, keptA, b.origin(), reach) }
}

async function oneWay(check: Check, tmp: string) {
  const { a, b, net, sync } = await pair(tmp, "talk-oneway")
  a.append([ask("a1", t0), ask("a2", t0 + 1)])
  b.append([ask("b1", t0 + 2)])
  await sync()
  check("machines: what each had before they first shared reaches the other, through the one that can reach", all(ids(b.page({ limit: 9 }).entries) === "a1,a2,b1", ids(a.page({ limit: 9 }).entries) === "a1,a2,b1"))
  net.up = false
  a.append([ask("a3", t0 + 3)])
  b.append([ask("b2", t0 - DAY)])
  const failed = await sync()
  net.up = true
  net.lost = true
  await sync()
  net.lost = false
  net.sent = 0
  await sync()
  check("machines: what was made while one was away, or sent with no answer back, arrives when it's back", all(failed === false, b.has("a3"), a.has("b2"), ids(a.page({ limit: 9 }).entries) === ids(b.page({ limit: 9 }).entries)), [ids(a.page({ limit: 9 }).entries), ids(b.page({ limit: 9 }).entries)])
  net.sent = 0
  await sync()
  await sync()
  check("machines: nothing is sent twice once it's acknowledged, nor back to where it came from", all(net.sent === 0, a.page({ limit: 99 }).entries.length === 5, b.page({ limit: 99 }).entries.length === 5), net)
}

async function farMachine(tmp: string) {
  const http = await import("node:http"), Sh = await import("../../../plugins/core/companion/talkshare.ts")
  const log = await logIn(path.join(tmp, "talk-far")), kept = memory()
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on("data", (d) => chunks.push(d))
    req.on("end", () => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(Sh.syncIn(log, kept, Sh.SyncAsk.parse(JSON.parse(String(Buffer.concat(chunks))))))))
  }).listen(0, "127.0.0.1")
  await new Promise((r) => server.once("listening", r))
  return { log, server, sync: Sh.syncNow, machine: { id: "studio", label: "Studio", url: `http://127.0.0.1:${portOf(server)}`, online: true, self: false, vault: "v1" } }
}

async function twoServers({ app, api, check, tmp }: VaultTest) {
  const W = await import("../../../plugins/core/companion/talkwriter.ts")
  const far = await farMachine(tmp), ms = app.plugins.find((p) => p.id === "machines")!.services, was = { ...ms }
  ms["machines"] = async () => [far.machine]
  ms["machines:vault"] = () => "v1"
  const here = () => ids(W.written().page({ limit: 5000, filter: { kinds: ["ask"] } }).entries).split(","), there = () => ids(far.log.page({ limit: 5000, filter: { kinds: ["ask"] } }).entries).split(",")
  try {
    await api("POST", "ops/companion.heard", { channel: "chat-bot", id: "7001", said: "book the ferry", at: new Date(Date.now() - 3 * DAY).toISOString() })
    far.log.append([{ ...ask("far.1", Date.now() - 2 * DAY), machine: "Studio" }])
    await far.sync()
    await api("POST", "ops/companion.heard", { channel: "chat-bot", id: "7002", said: "and a window seat" })
    await far.sync()
    check("machines: an entry made on either machine reaches the other's log", all(there().includes("x.chat-bot.7002"), here().includes("far.1")), [here(), there()])
    check("machines: one that arrives later reads where its time puts it", all(here().indexOf("far.1") > here().indexOf("x.chat-bot.7001"), here().indexOf("far.1") < here().indexOf("x.chat-bot.7002")), here())
    const [st, got] = await api("POST", "ops/companion.log-sync", { me: "cafe", store: "", after: 0, entries: [ask("cafe.1", Date.now())] })
    const [, again] = await api("POST", "ops/companion.log-sync", { me: "cafe", store: got.store, after: got.seq })
    check("machines: a machine asks for what it lacks after its cursor, and is never sent back its own", all(st === 200, got.added === 1, got.entries.length > 1, !ids(got.entries).includes("cafe.1"), again.entries.length === 0), [got, again])
    await far.sync()
    check("machines: both read the same log", here().join() === there().join(), [here(), there()])
  } finally {
    ms["machines"] = was["machines"]
    ms["machines:vault"] = was["machines:vault"]
    far.server.close()
  }
}

async function aloneIsIdle({ check }: VaultTest) {
  const W = await import("../../../plugins/core/companion/talkwriter.ts"), S = await import("../../../plugins/core/companion/state.ts"), Sh = await import("../../../plugins/core/companion/talkshare.ts")
  const t = Date.now() + 5 * 3_600_000, id = `${W.talk.origin()}.${t.toString(36)}.7401`
  S.log.append(t, [{ seq: 7401, t, kind: "ask", text: "anyone there?", summoned: true, voice: true, for: "Claude" }])
  await Sh.syncNow()
  const before = W.talk.has(id)
  check("machines: with no other machine to share with, sharing's turn reads and keeps nothing (a kept write changes what every page load fetches)", all(!before, W.written().has(id)), before)
}

export default async ($: VaultTest) => {
  await onceById($.check, $.tmp)
  await tornAndCrashed($.check, $.tmp)
  await oneWay($.check, $.tmp)
  await import("../../../plugins/core/companion/plugin.ts")
  await aloneIsIdle($)
  await twoServers($)
}
