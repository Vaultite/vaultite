import fs from "node:fs"
import path from "node:path"
import { portOf } from "../../../core/listening.ts"
import type { VaultTest } from "./harness.ts"
import type { Entry, SaidEntry } from "../../../plugins/core/companion/talkentry.ts"
import type { Moment } from "../../../plugins/core/companion/types.ts"
type Check = VaultTest["check"]

const DAY = 86_400_000, t0 = Date.UTC(2026, 10, 3, 12)
const all = (...xs: unknown[]) => xs.every(Boolean)
const ids = (es: Entry[]) => es.map((e) => e.id).join()
const ask = (n: number, t: number, channel = "voice"): SaidEntry => ({ id: `q${n}`, t, kind: "ask", channel, text: `ask ${n}` })
const answer = (n: number, t: number, said: string): Entry => ({ id: `q${n}/a0`, t, kind: "answer", re: `q${n}`, channel: "voice", said: [said] })
const talkLogIn = async (dir: string) => (await import("../../../plugins/core/companion/talklog.ts")).talkLog(() => dir)

async function store(check: Check, tmp: string) {
  const dir = path.join(tmp, "talk-store"), log = await talkLogIn(dir), first = path.join(dir, "talk", "2026-11-03.jsonl")
  log.append([ask(1, t0), answer(1, t0 + 1000, "one"), ask(2, t0 + DAY, "note"), ask(3, t0 + 2 * DAY), answer(3, t0 + 2 * DAY + 500, "three"), ask(4, t0 + 2 * DAY + 900, "chat-bot")])
  check("talk log: a file a day, by each entry's own time", fs.readdirSync(path.join(dir, "talk")).filter((f) => f.endsWith(".jsonl")).join() === "2026-11-03.jsonl,2026-11-04.jsonl,2026-11-05.jsonl")
  const p1 = log.page({ limit: 2 }), p2 = log.page({ limit: 3, before: p1.before ?? "" }), p3 = log.page({ limit: 3, before: p2.before ?? "" })
  check("talk log: the latest page, then the pages before it across days, oldest first, until none is left",
    [ids(p1.entries), ids(p2.entries), ids(p3.entries), String(p3.before), String(!!p2.before)].join(" | ") === "q3/a0,q4 | q1/a0,q2,q3 | q1 | null | true", [p1, p2, p3])
  check("talk log: filtered by channel, by kind and by dates", all(ids(log.page({ limit: 9, filter: { channels: ["note", "chat-bot"] } }).entries) === "q2,q4",
    log.page({ limit: 9, filter: { kinds: ["answer"] } }).entries.length === 2, ids(log.between(t0 + DAY, t0 + DAY + 5)) === "q2"))
  const size = fs.statSync(first).size
  check("talk log: an id it has is kept once", all(log.append([ask(1, t0), { ...ask(1, t0), text: "changed" }]).length === 0, fs.statSync(first).size === size))
  log.append([ask(5, t0 + 5000)])
  check("talk log: an entry that arrives late (made offline) reads where its time puts it, nothing rewritten",
    all(ids(log.page({ limit: 9 }).entries) === "q1,q1/a0,q5,q2,q3,q3/a0,q4", fs.statSync(first).size > size))
  return log
}

async function folds(check: Check, log: Awaited<ReturnType<typeof talkLogIn>>) {
  const { exchangesOf } = await import("../../../plugins/core/companion/talkfold.ts")
  const { recapText } = await import("../../../plugins/core/companion/conversation.ts")
  const turns = exchangesOf(log.page({ limit: 9 }).entries)
  check("talk log: its entries fold into turns, each ask with its channel and its answer", all(turns.length === 5, turns[0].said[0] === "one", turns[2].channel === "note", !turns[2].said.length), turns)
  log.append([{ id: "sum1", t: t0 + DAY + 10, kind: "summary", text: "Planned the Lighthouse trip.", from: 0, to: t0 + DAY }])
  const told = recapText(log.page({ limit: 20 }).entries, t0 + 3 * DAY)
  check("talk log: a summary is an entry beside what it sums up; a fresh session reads it, then the exchanges since word for word",
    all(/in short: Planned the Lighthouse trip\./.test(told), !/ask 1/.test(told), /ask 3\n {2}you: three/.test(told), /on chat-bot, they asked: ask 4/.test(told), log.page({ limit: 20 }).entries.length === 8), told)
}

async function writer(check: Check) {
  const W = await import("../../../plugins/core/companion/talkwriter.ts"), S = await import("../../../plugins/core/companion/state.ts")
  const { exchangesOf } = await import("../../../plugins/core/companion/talkfold.ts")
  const now = Date.now() + 3_600_000, said = (text: string): Moment => ({ seq: 7001, t: now, kind: "ask", text, summoned: true, voice: true, for: "Claude", title: "Trips" })
  S.log.append(now, [said("when does the ferry leave?")])
  S.acts.append(now + 100, [{ t: now + 100, as: "Claude", op: "say", text: "At 9:12." }])
  const mine = () => W.written().between(now, now + DAY).filter((e) => e.id.includes(`.${now.toString(36)}.7001`))
  const first = mine(), [a, b] = first
  check("talk: an ask is in the log as it's made, with its channel, and its answer under it",
    JSON.stringify([first.length, a.kind, "channel" in a && a.channel, "where" in a && a.where, b.kind, "re" in b && b.re === a.id, "said" in b && b.said]) === JSON.stringify([2, "ask", "voice", "Trips", "answer", true, ["At 9:12."]]), first)
  S.acts.append(now + 200, [{ t: now + 200, as: "Claude", op: "open", text: "the timetable" }, { t: now + 300, as: "Claude", op: "say", text: "From pier 3." }])
  const more = mine(), last = more[2]
  check("talk: what it says and does next is one more entry, the earlier ones untouched",
    all(more.length === 3, JSON.stringify(last.kind === "answer" && [last.said, last.did]) === JSON.stringify([["From pier 3."], ["opened"]]), JSON.stringify(more.slice(0, 2)) === JSON.stringify(first)), more)
  S.acts.append(now + 400, [{ t: now + 400, as: "Claude", op: "withdrawn", seqs: [7001] }, { t: now + 400, as: "Claude", op: "say", text: "Sorry: 9:42." }])
  const folded = exchangesOf(mine())
  check("talk: an answer taken back is an entry too, and the turn folds to what stands", all(mine().length === 4, mine()[3].kind === "answer", folded[0].said.join() === "Sorry: 9:42.", !folded[0].did.length), mine())
}

async function growsLate(check: Check) {
  const W = await import("../../../plugins/core/companion/talkwriter.ts"), S = await import("../../../plugins/core/companion/state.ts")
  const { exchangesOf, answersOf } = await import("../../../plugins/core/companion/talkfold.ts")
  const t = Date.now() + 2 * 3_600_000, real = Date.now, mine = () => W.written().between(t, t + DAY).filter((e) => e.id.includes(`.${t.toString(36)}.7002`))
  S.log.append(t, [{ seq: 7002, t, kind: "ask", text: "hand the ferry booking off", summoned: true, voice: true, for: "Claude", title: "Trips" }])
  S.acts.append(t + 100, [{ t: t + 100, as: "Claude", op: "say", text: "On it." }])
  mine()
  Date.now = () => real() + 11 * 60_000
  try {
    S.acts.append(t + 200, [{ t: t + 200, as: "Claude", op: "say", text: "Booked: 9:12 from pier 3." }])
    const sizes = [mine().length, mine().length, mine().length], parts = mine().filter((e) => e.kind === "answer")
    check("talk: an answer that grows after ten minutes adds one entry, once, after the ones before it", all(sizes.join() === "3,3,3", parts[0].t < parts[1].t), mine())
    check("talk: and folds to what was said, in order", exchangesOf(mine())[0].said.join(" | ") === "On it. | Booked: 9:12 from pier 3.", mine())
  } finally { Date.now = real }
  const late = answersOf([answer(1, t0 + 9, "second"), { ...answer(1, t0 + 5, "first"), id: "q1/a1" }, { ...answer(1, t0 + 1, "third"), id: "q1/a2" }].reverse()).get("q1")
  check("talk: an answer's parts fold in part order, whatever their times", late?.said.join() === "second,first,third", late)
}

async function oversize(check: Check) {
  const W = await import("../../../plugins/core/companion/talkwriter.ts"), S = await import("../../../plugins/core/companion/state.ts")
  const t = Date.now() + 3 * 3_600_000, long = "x".repeat(30_000)
  S.log.append(t, [{ seq: 7003, t, kind: "ask", text: `is this kept? ${long}`, summoned: true, for: "Claude", via: "c".repeat(90), path: `Notes/${long}.md` }])
  S.acts.append(t + 100, [{ t: t + 100, as: "Claude", op: "say", text: long }, { t: t + 150, as: "Claude", op: "look", text: long }])
  const mine = W.written().between(t, t + DAY).filter((e) => e.id.includes(".7003"))
  const [a, b] = mine
  check("talk: what's over a limit is cut to it, never dropped: nothing the user said is lost",
    all(mine.length === 2, a.kind === "ask" && a.text.length === 20_000 && a.channel.length === 60 && a.link?.to.length === 2000, b.kind === "answer" && b.said?.[0].length === 20_000), mine.map((e) => e.id))
  const odd = W.addTalk([{ id: "odd.1", t, kind: "ask", channel: "", text: "said on a channel with no name" }])
  check("talk: an entry that still doesn't read as one keeps what the user said", all(odd.length === 1, odd[0].kind === "ask" && odd[0].text === "said on a channel with no name"), odd)
}

async function quiet(check: Check) {
  const { linesUp } = await import("../../../plugins/core/companion/talksessions.ts")
  const line = [linesUp(undefined, "working", false), linesUp("working", "needs you", false), linesUp("needs you", "working", false), linesUp("working", "done", false),
    linesUp("done", "working", true), linesUp("working", "stopped", false)]
  const none = [linesUp(undefined, "done", false), linesUp("done", "working", false), linesUp("done", "stopped", false), linesUp("working", "working", true)]
  check("sessions: a line for a change of state, never for its turns, an end after it rested, or one first seen at rest", all(line.every(Boolean), !none.some(Boolean)), [line, none])
}

async function sessionLines({ app, api, check }: VaultTest) {
  const W = await import("../../../plugins/core/companion/talkwriter.ts"), { sessionsOf } = await import("../../../plugins/core/companion/talkfold.ts")
  const seen = app.plugins.find((p) => p.id === "companion")!.service("sessions:seen")!
  const term = { session: "terminal:claude-qa1", title: "Fix the ferry times", by: "user", agent: "Claude Code", link: "view:terminal/claude-qa1" }
  for (const [state, text] of [["working"], ["working"], ["needs you", "Run npm test?"], ["working"], ["done"], ["working"], ["done"], ["stopped"]]) seen({ ...term, state, text })
  seen({ ...term, session: "terminal:codex-sub1", state: "working", parent: "terminal:claude-qa1", by: "agent" })
  seen({ ...term, session: "chat:own", state: "working", by: "companion" })
  const lines = W.written().page({ limit: 50, filter: { kinds: ["session"] } }).entries.filter((e) => e.kind === "session")
  const of = (id: string) => lines.filter((e) => e.session === id).map((e) => e.state).join()
  check("sessions: a session the user started by hand leaves its lines (started, needs you, back to work, ended), whoever it is", of("terminal:claude-qa1") === "working,needs you,working,done", lines)
  check("sessions: another session's worker and the companion's own sessions leave none", of("terminal:codex-sub1") + of("chat:own") === "", lines)
  const card = sessionsOf(lines).find((c) => c.id === "terminal:claude-qa1")!
  check("sessions: its lines fold into one card at its state now, with who started it, where it runs and what opens it",
    all([card.state, card.lines, card.by, card.link, card.title].join() === "done,4,user,view:terminal/claude-qa1,Fix the ferry times", card.where, card.at <= Number(card.ended)), card)
  const [, sl] = await api("POST", "ops/companion.session-line", { session: "cloud:abc", state: "working", title: "Port the docs", where: "Cloud", by: "user", link: "https://example.com/s/abc" })
  const [, sl2] = await api("POST", "ops/companion.session-line", { session: "cloud:abc", state: "working" })
  check("sessions: another program says where its session stands by an op, the same state twice kept once", all(sl.added === 1, sl2.added === 0), [sl, sl2])
}

async function outside({ api, check }: VaultTest, at: string) {
  const { exchangesOf } = await import("../../../plugins/core/companion/talkfold.ts")
  const said = { channel: "chat-bot", id: "8812", said: "is Alice Park coming to Lighthouse?", at }
  const [st, h1] = await api("POST", "ops/companion.heard", said)
  const [, h2] = await api("POST", "ops/companion.heard", { ...said, answer: "Yes, on Friday." })
  const [, h3] = await api("POST", "ops/companion.heard", { ...said, answer: "Yes, on Friday." })
  check("heard: an outside channel's program adds what was said and the answer, its id kept once however often it's sent", [st, h1.added, h2.added, h3.added].join() === "200,1,1,0", [h1, h2, h3])
  const [bad] = await api("POST", "ops/companion.heard", { channel: "chat-bot", id: "1" })
  check("heard: nothing said, nothing answered is refused", bad === 400)
  const [, theirs] = await api("POST", "ops/companion.conversation", { channel: "chat-bot" })
  check("conversation: filtered by channel, across days", all(theirs.entries.length === 2, theirs.entries[0].channel === "chat-bot", exchangesOf(theirs.entries)[0].said[0] === "Yes, on Friday."), theirs)
}

async function pagesAndText({ api, check }: VaultTest, at: string) {
  const { talkText } = await import("../../../plugins/core/companion/conversation.ts")
  const [, pg] = await api("POST", "ops/companion.conversation", { limit: 1, kind: "ask,reply" })
  const [, pg2] = await api("POST", "ops/companion.conversation", { limit: 5000, kind: "ask,reply", before: pg.before })
  check("conversation: the latest page and a cursor for the one before, back to days ago", all(pg.entries.length === 1, pg.before, pg2.entries.some((e: Entry) => e.id === "x.chat-bot.8812"), pg2.before === null), [pg, pg2])
  const month = new Date().toISOString().slice(0, 7), [, exp] = await api("POST", "ops/companion.conversation", { from: at.slice(0, 10), to: month, kind: "ask,reply" })
  const text = talkText(exp.entries, exp.name)
  check("conversation: a range as text, everything they said on every channel", all(/\[chat-bot\] asked: is Alice Park coming/.test(text), /\[voice\] asked \(Trips\): when does the ferry leave\?/.test(text), !/Yes, on Friday/.test(text)), exp)
}

async function recap({ api, check }: VaultTest) {
  const [, cap] = await api("POST", "ops/companion.recap", { channel: "chat-bot" })
  check("recap: a fresh session, or a channel's own program, is told the talk across days", /3 days ago, on chat-bot, they asked: is Alice Park coming.*\n {2}you: Yes, on Friday\./.test(cap.text), cap)
  await api("POST", "ops/companion.summarize", { text: "Alice Park comes to Lighthouse on Friday.", until: new Date(Date.now() - 2 * DAY).toISOString() })
  const [, cap2] = await api("POST", "ops/companion.recap", {})
  check("recap: after a summary, it and what was said since", all(/in short: Alice Park comes to Lighthouse on Friday\./.test(cap2.text), !/is Alice Park coming/.test(cap2.text)), cap2)
  const [, kept] = await api("POST", "ops/companion.conversation", { channel: "chat-bot" })
  check("recap: the summary replaced nothing in the log", kept.entries.length === 2)
}

async function farMachine(tmp: string) {
  const http = await import("node:http"), Sh = await import("../../../plugins/core/companion/talkshare.ts")
  const log = await talkLogIn(path.join(tmp, "talk-far"))
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on("data", (d) => chunks.push(d))
    req.on("end", () => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(Sh.syncIn(log, Sh.SyncAsk.parse(JSON.parse(String(Buffer.concat(chunks))))))))
  }).listen(0, "127.0.0.1")
  await new Promise((r) => server.once("listening", r))
  return { log, server, sync: Sh.syncNow, machine: { id: "studio", label: "Studio", url: `http://127.0.0.1:${portOf(server)}`, online: true, self: false, vault: "v1" } }
}

async function acrossMachines({ app, api, check, tmp }: VaultTest) {
  const W = await import("../../../plugins/core/companion/talkwriter.ts")
  const far = await farMachine(tmp), ms = app.plugins.find((p) => p.id === "machines")!.services, was = { ...ms }
  let online = true
  ms["machines"] = async () => [{ ...far.machine, online }]
  ms["machines:vault"] = () => "v1"
  const farSaid = (n: number, t: number): SaidEntry => ({ id: `far.${n}`, t, kind: "ask", channel: "voice", text: `from the studio ${n}`, machine: "Studio" })
  const here = () => ids(W.written().page({ limit: 5000, filter: { kinds: ["ask"] } }).entries).split(","), there = () => ids(far.log.page({ limit: 5000 }).entries).split(",")
  try {
    far.log.append([farSaid(1, Date.now() - 2.5 * DAY)])
    await api("POST", "ops/companion.heard", { channel: "chat-bot", id: "9001", said: "book the ferry" })
    await far.sync()
    check("machines: an entry made on either machine reaches the other's log", all(there().includes("x.chat-bot.9001"), here().includes("far.1")), [here(), there()])
    check("machines: one that arrives later reads where its time puts it", all(here().indexOf("far.1") > here().indexOf("x.chat-bot.8812"), here().indexOf("far.1") < here().indexOf("x.chat-bot.9001")), here())
    const sizes = [here().length, there().length]
    await far.sync()
    await far.sync()
    check("machines: shared again, an id either has is kept once", [here().length, there().length].join() === sizes.join(), [sizes, here().length, there()])
    online = false
    await api("POST", "ops/companion.heard", { channel: "chat-bot", id: "9002", said: "and a window seat" })
    far.log.append([farSaid(2, Date.now() - 1000)])
    await far.sync()
    const apart = all(!there().includes("x.chat-bot.9002"), !here().includes("far.2"))
    online = true
    await far.sync()
    check("machines: what each made while the other was away arrives once it's back", all(apart, here().includes("far.2")), [here(), there()])
    const [st, got] = await api("POST", "ops/companion.log-sync", { me: far.log.origin(), store: "", after: 0, entries: far.log.append([farSaid(3, Date.now())]) })
    far.log.append(got.entries, got.store)
    const [, again] = await api("POST", "ops/companion.log-sync", { me: far.log.origin(), store: got.store, after: got.seq })
    check("machines: a machine asks for what it lacks after its cursor, and is never sent back its own", all(st === 200, got.added === 1, there().includes("x.chat-bot.9002"), !ids(got.entries).includes("far."), again.entries.length === 0), [got, again])
    check("machines: both read the same log", here().join() === ids(far.log.page({ limit: 5000, filter: { kinds: ["ask"] } }).entries), [here(), there()])
  } finally {
    ms["machines"] = was["machines"]
    ms["machines:vault"] = was["machines:vault"]
    far.server.close()
  }
}

export default async ($: VaultTest) => {
  await folds($.check, await store($.check, $.tmp))
  await import("../../../plugins/core/companion/plugin.ts")
  await writer($.check)
  await growsLate($.check)
  await oversize($.check)
  await quiet($.check)
  await sessionLines($)
  const at = new Date(Date.now() - 3 * DAY).toISOString()
  await outside($, at)
  await pagesAndText($, at)
  await recap($)
  await acrossMachines($)
}
