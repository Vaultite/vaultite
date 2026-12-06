import "./control.ts"
import "./talkshare.ts"
import { localDate, OpError } from "../../../core/plugins.ts"
import { pressTaker, TALKED_WIN, talkText } from "./conversation.ts"
import { plugin } from "./self.ts"
import { ownName, str } from "./settings.ts"
import { CHANNELS, ENTRY_KINDS, type Entry, Presses, SESSION_STATES, SessionSeen, type SaidEntry, type SummaryEntry } from "./talkentry.ts"
import type { Filter } from "./talklog.ts"
import { sessionSeen, sessionsNow } from "./talksessions.ts"
import { addTalk, machineName, talk, written } from "./talkwriter.ts"
import { elsewhere, learnNicknames, recapAt } from "./vaults.ts"

export function timeOf(said: string, end: boolean, param: string): number | undefined {
  const s = said.trim(), day = /^(\d{4})-(\d\d)(?:-(\d\d))?$/.exec(s)
  if (!s) return undefined
  if (day) {
    const [y, m, d] = [Number(day[1]), Number(day[2]) - 1, day[3] ? Number(day[3]) : 0]
    return end ? new Date(y, d ? m : m + 1, d ? d + 1 : 1).getTime() - 1 : new Date(y, m, d || 1).getTime()
  }
  const t = /^\d{10,16}$/.test(s) ? Number(s) : Date.parse(s)
  if (!Number.isFinite(t) || t < 0 || t > FAR) throw new OpError(`\`${param}\` is a day (2026-12-05), a month (2026-12) or a time (2026-12-05T14:30), not '${s}'`)
  return t
}
const FAR = 32_503_680_000_000
const hereWord = () => (process.platform === "darwin" ? "This Mac" : process.platform === "win32" ? "This PC" : "This computer")
const listOf = (v: string | undefined) => (v ?? "").split(",").map((x) => x.trim()).filter(Boolean)

const pressed = (e: Entry): e is SaidEntry => e.kind !== "answer" && e.kind !== "session" && e.kind !== "summary" && !!e.summoned && !e.vault && e.id.startsWith(`${talk.origin()}.`)
const PRESS_DAYS = 7
async function withPresses(entries: Entry[]): Promise<Entry[]> {
  const days = [...new Set(entries.flatMap((e) => (pressed(e) ? [localDate(e.t)] : [])))].slice(-PRESS_DAYS)
  if (!days.length) return entries
  const lines = (await Promise.all(days.map((day) => plugin.desktop("talk:presses", { day }).catch(() => [])))).flatMap((x) => Presses.parse(x))
  const take = pressTaker(lines)
  return entries.map((e) => { const p = pressed(e) ? take(e.t, e.seq === -1 ? TALKED_WIN : 3000) : undefined; return p ? { ...e, press: p } : e })
}

const TURN_MS = 86_400_000
function withTheirTurns(found: Entry[]): Entry[] {
  const log = written(), byId = new Map(found.map((e) => [e.id, e]))
  for (const e of found) {
    const near = log.between(e.t - TURN_MS, e.t + TURN_MS, {}, elsewhere())
    const kin = e.kind === "answer" ? near.filter((x) => x.id === e.re || (x.kind === "answer" && x.re === e.re))
      : e.kind === "session" ? near.filter((x) => x.kind === "session" && x.session === e.session) : near.filter((x) => x.kind === "answer" && x.re === e.id)
    for (const x of kin) byId.set(x.id, x)
  }
  return [...byId.values()].sort((a, b) => a.t - b.t)
}

plugin.op({
  id: "companion.log",
  cli: "companion log",
  summary: "The companion's log, the user's talk with it in one stream across days, channels and machines (the app shows it as the log panel and page, view:companion-log): what they said (a Talk key, typed in the app, an @name in a note, the phone, an outside channel), its answers and what it did, and each session's line; paged backwards, filtered, or a range as text.",
  help: `One stream, oldest first: each ask or reply with its channel, the companion's answer under it, a line for each session
(a job, a terminal's or a chat's agent) as it started, needed them and ended, and summaries. Without a range it is the
latest page; before (the cursor a page gives) reads the page before it. from and to take a day, a month or a time; day
is one day. channel and kind narrow it (kinds: ${ENTRY_KINDS.join(", ")}). Other vaults' talk on this machine is in it,
saying which.

  vau companion log
  vau companion log --day 2026-11-05
  vau companion log --from 2026-11 --to 2026-11 --kind ask,reply
  vau companion log --channel voice --limit 50`,
  kind: "read",
  params: { day: { type: "string", description: "one day (YYYY-MM-DD)" },
    from: { type: "string", description: "from a day, a month (YYYY-MM) or a time" }, to: { type: "string", description: "to the end of a day or a month, or a time" },
    channel: { type: "string", description: "only these channels, comma-separated (voice, app, note, phone, cli, or an outside channel's name)" },
    kind: { type: "string", description: `only these kinds of entry, comma-separated (${ENTRY_KINDS.join(", ")})` },
    q: { type: "string", description: "only what says these words (any case), each with the rest of its turn or its session's lines" },
    before: { type: "string", description: "a page's cursor: the page before it" },
    limit: { type: "integer", minimum: 1, maximum: 20_000, description: "at most this many entries, the newest (default: 200, or a range whole up to 5000)" },
    details: { type: "boolean", description: "each Talk key ask with its press's steps (this machine's)" } },
  run: async (p) => {
    const day = str(p.day), from = day || str(p.from), to = day || str(p.to), kinds = listOf(p.kind), channels = listOf(p.channel)
    const odd = kinds.find((k) => !ENTRY_KINDS.some((x) => x === k))
    if (odd) throw new OpError(`\`kind\` is one of ${ENTRY_KINDS.join(", ")}, not '${odd}'`)
    const q = str(p.q).trim().toLowerCase()
    const filter: Filter = { from: timeOf(from, false, day ? "day" : "from"), to: timeOf(to, true, day ? "day" : "to"), kinds, channels }
    if (q) filter.text = q
    await learnNicknames()
    const found = written().page({ before: str(p.before) || undefined, limit: p.limit ?? (from || to ? 5000 : 200), filter, elsewhere: elsewhere() })
    const page = q ? { ...found, entries: withTheirTurns(found.entries) } : found
    const sessions = sessionsNow([...new Set(page.entries.flatMap((e) => (e.kind === "session" ? [e.session] : [])))])
    return { entries: p.details ? await withPresses(page.entries) : page.entries, before: page.before, sessions, name: ownName(), machine: machineName(), here: hereWord() }
  },
  text: (r) => [talkText(r.entries, r.name) || "Nothing said.", ...(r.before ? [`Earlier entries: --before ${r.before}`] : [])].join("\n"),
})

const CHANNEL = /^[\w][\w .:@-]{0,59}$/, OWN = new Set<string>(CHANNELS), YEAR_MS = 365 * 86_400_000, AHEAD_MS = 5 * 60_000
function saidAt(at: string, now: number) {
  const t = timeOf(at, false, "at") ?? now
  if (t < now - YEAR_MS || t > now + AHEAD_MS) throw new OpError("`at` is when it was said: within the last year, and not ahead of now")
  return t
}
function heardAs(p: { channel: string; id: string }) {
  const channel = p.channel.trim(), key = p.id.trim()
  if (!CHANNEL.test(channel)) throw new OpError("`channel` is a short name (letters, digits, spaces, . : @ -)")
  if (OWN.has(channel.toLowerCase())) throw new OpError(`'${channel}' is one of the app's own channels: give the outside channel a name of its own`)
  if (!key || key.length > 120) throw new OpError("`id` is the message's own id on its channel, at most 120 characters")
  return { channel, id: `x.${channel}.${key}` }
}
plugin.op({
  id: "companion.heard",
  cli: "companion heard",
  summary: "Add to the companion's talk a message of an outside channel, as it comes: what the user said there, or what the companion wrote (an answer, or a message of its own). For the program that carries that channel (a messaging bot, a script).",
  help: `The talk is one log whichever way they talked to the companion. A program that carries a channel of its own appends
each message here: channel is the name it gives its channel, id the message's own stable id there (the same id again
adds nothing, so a retry is safe), at when it was sent. What the user wrote is said. What the companion wrote is
answer, a message with an id of its own: re names the message it answers (several answers to one fold in order), and
with no re it wrote first (a reminder, a check-in). said and answer in one call are one exchange under the one id. It
gets the talk so far, to answer in context, from vau companion recap.

  vau companion heard --channel chat-bot --id 8812 --said "when is the ferry?"
  vau companion heard --channel chat-bot --id 8813 --re 8812 --answer "9:12 from pier 3"
  vau companion heard --channel chat-bot --id 8814 --re 8812 --answer "Want me to book it?"
  vau companion heard --channel chat-bot --id 8820 --answer "The ferry leaves in an hour." --at 2026-12-05T14:30`,
  kind: "write",
  lock: false,
  sync: false,
  params: { channel: { type: "string", required: true, description: "the channel's name, as its program calls it" },
    id: { type: "string", required: true, description: "the message's stable id on that channel: the same one twice is kept once" },
    said: { type: "string", description: "what the user said" }, answer: { type: "string", description: "what the companion wrote" },
    re: { type: "string", description: "with answer alone: the id of the message it answers; none: the companion wrote first" },
    at: { type: "string", description: "when it was sent (a time, or ms; within the last year); default: now" },
    link: { type: "string", description: "an address that opens it there" } },
  run: async (p) => {
    const { channel, id } = heardAs(p), text = str(p.said).trim(), answer = str(p.answer).trim(), now = Date.now(), t = saidAt(str(p.at), now)
    if (!text && !answer) throw new OpError("give what they `said`, the `answer`, or both")
    const link: Entry["link"] = p.link ? { kind: "url", to: p.link } : undefined, log = written()
    const mine = text || (!p.re && log.has(id)), re = mine ? id : p.re ? heardAs({ channel, id: p.re }).id : ""
    const list: Entry[] = []
    if (text) list.push({ id, t, kind: "ask", channel, text, link })
    if (answer) list.push({ id: mine ? `${id}/a0` : id, t: text ? t + 1 : t, kind: "answer", re, channel, said: [answer], link: text ? undefined : link })
    return { id, added: addTalk(list).length }
  },
  text: (r) => (r.added ? `Added to the talk (${r.id}).` : `The talk had ${r.id} already: nothing added.`),
})

plugin.op({
  id: "companion.recap",
  cli: "companion recap",
  summary: "The talk so far in this vault, as a fresh companion session is told it: the last summary kept, then what was said since across days and channels, the latest exchanges word for word.",
  help: `What an outside channel's program gives its own model to answer in context: this vault's talk only, never another
vault's on this machine.

  vau companion recap
  vau companion recap --channel chat-bot --budget 3000`,
  kind: "read",
  params: { channel: { type: "string", description: "only these channels, comma-separated" },
    budget: { type: "integer", minimum: 500, maximum: 40_000, description: "about how many characters at most (default 6000)" } },
  run: async (p) => ({ text: recapAt(Date.now(), { channels: listOf(p.channel), budget: p.budget, onlyHere: true }) }),
  text: (r) => r.text || "Nothing said yet.",
})

plugin.op({
  id: "companion.summarize",
  cli: "companion summarize",
  summary: "Keep a summary of the talk up to a time as an entry of its log: what a fresh session reads in place of the older exchanges, which stay.",
  help: `The log is never rewritten: a summary is an entry beside what it sums up. companion recap starts from the last one.

  vau companion summarize "Planned the Lighthouse trip: ferry booked for Friday, Alice brings the tent."
  vau companion summarize --until 2026-11-30 "November: ..."`,
  kind: "write",
  lock: false,
  params: { text: { type: "string", required: true, description: "the summary, a few sentences" }, until: { type: "string", description: "what it covers up to (a day, a month, a time); default: now" } },
  args: ["text"],
  run: async (p) => {
    const text = str(p.text).trim(), to = timeOf(str(p.until), true, "until") ?? Date.now(), t = Date.now()
    if (!text) throw new OpError("give the summary's `text`")
    const last = written().page({ limit: 1, filter: { kinds: ["summary"], to } }).entries.find((e): e is SummaryEntry => e.kind === "summary")
    const added = addTalk([{ id: `${talk.origin()}.sum.${t.toString(36)}`, t, kind: "summary", text: text.slice(0, 20_000), from: last ? last.to + 1 : 0, to }])
    return { added: added.length, to }
  },
  text: (r) => `Kept: the talk's summary up to ${new Date(r.to).toLocaleString()}.`,
})

plugin.op({
  id: "companion.session-line",
  cli: "companion session-line",
  summary: "Say where a session stands, for its line in the companion's talk: for a program that runs agent sessions the app can't see (the app's own terminals, chats and jobs say theirs).",
  help: `A session leaves a line when it starts, when it needs the user and when it ends; its lines fold into one card by
session. The same state twice adds nothing.

  vau companion session-line --session ci:8812 --state working --title "Nightly build" --where "Build server"
  vau companion session-line --session ci:8812 --state failed --text "2 tests failed"`,
  kind: "write",
  lock: false,
  params: { session: { type: "string", required: true, description: "its stable ref, <kind>:<id>" }, state: { type: "string", required: true, enum: [...SESSION_STATES], description: "where it stands" },
    title: { type: "string", description: "its title" }, where: { type: "string", description: "where it runs (default: this machine)" },
    by: { type: "string", enum: ["user", "agent"], description: "who started it (default: agent)" },
    text: { type: "string", description: "what it asks, or what it came to" }, link: { type: "string", description: "what opens it" },
    parent: { type: "string", description: "the session that started it as its worker: it gets no line of its own" } },
  run: async (p) => {
    if (!/^[a-z][\w-]*:.+/.test(str(p.session))) throw new OpError("`session` is <kind>:<id> (cloud:abc123)")
    const e = sessionSeen(SessionSeen.parse({ session: p.session, state: p.state, title: str(p.title), by: p.by ?? "agent", where: p.where, text: p.text, link: p.link, parent: p.parent }))
    return { added: e ? 1 : 0 }
  },
  text: (r) => (r.added ? "Its line is in the talk." : "Nothing new to say of it: no line added."),
})

