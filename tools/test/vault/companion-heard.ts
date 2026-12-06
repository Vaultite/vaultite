import path from "node:path"
import { localDate } from "../../../core/plugins.ts"
import type { VaultTest } from "./harness.ts"
import type { Entry } from "../../../plugins/core/companion/talkentry.ts"
import type { Moment } from "../../../plugins/core/companion/types.ts"

const DAY = 86_400_000
const all = (...xs: unknown[]) => xs.every(Boolean)
type Heard = { id: string; said?: string; answer?: string; re?: string; at?: string; channel?: string }
const heard = ({ api }: VaultTest, p: Heard) => api("POST", "ops/companion.heard", { channel: "chat-bot", ...p })

async function asTheyCome($: VaultTest) {
  const { exchangesOf } = await import("../../../plugins/core/companion/talkfold.ts"), { talkText } = await import("../../../plugins/core/companion/conversation.ts")
  const at = (s: number) => new Date(Date.now() - DAY + s * 1000).toISOString()
  await heard($, { id: "9001", said: "when is the ferry?", at: at(0) })
  const [, late] = await heard($, { id: "9003", re: "9001", answer: "Want me to book it?", at: at(9) })
  const [, soon] = await heard($, { id: "9002", re: "9001", answer: "9:12 from pier 3.", at: at(4) })
  const [, again] = await heard($, { id: "9002", re: "9001", answer: "9:12 from pier 3.", at: at(4) })
  const [, first] = await heard($, { id: "9010", answer: "The ferry leaves in an hour.", at: at(60) })
  const [, got] = await $.api("POST", "ops/companion.conversation", { channel: "chat-bot" }), turns = exchangesOf(got.entries)
  const turn = turns.find((x) => x.id === "x.chat-bot.9001"), own = turns.find((x) => x.id === "x.chat-bot.9010")
  $.check("heard: the companion's messages come one by one, each its own id, several to one ask folding in the order sent",
    all([late.added, soon.added, again.added, first.added].join() === "1,1,0,1", turn?.said.join("|") === "9:12 from pier 3.|Want me to book it?"), [turn, late, soon, again])
  $.check("heard: one that answers nothing is kept, the companion speaking first on that channel", all(own?.kind === "spoke", own?.said[0] === "The ferry leaves in an hour.", own?.channel === "chat-bot"), own)
  const text = talkText(got.entries, got.name), [, cap] = await $.api("POST", "ops/companion.recap", { channel: "chat-bot" })
  $.check("heard: and read back as its own words, in the talk's text and in what a fresh session is told", all(/\[chat-bot\] \w+ wrote first: The ferry leaves in an hour\./.test(text), /you wrote first: The ferry leaves in an hour\./.test(cap.text)), [text, cap.text])
}

async function sentAgain($: VaultTest) {
  const { exchangesOf } = await import("../../../plugins/core/companion/talkfold.ts"), { talkText, recapText } = await import("../../../plugins/core/companion/conversation.ts")
  const at = new Date(Date.now() - 2 * DAY).toISOString(), first = { id: "9050", answer: "Your train leaves at 8.", at }
  const added = [await heard($, first), await heard($, first), await heard($, { id: "9051", said: "which platform?", at }), await heard($, { id: "9051", answer: "Platform 4.", at }), await heard($, { id: "9051", answer: "Platform 4.", at })].map((r) => r[1].added)
  const [, got] = await $.api("POST", "ops/companion.conversation", { channel: "chat-bot" }), mine = got.entries.filter((e: Entry) => e.id.includes(".905"))
  $.check("heard: a message the companion wrote first, sent again, adds nothing; an answer sent later under its ask's id still does, once", all(added.join() === "1,0,1,1,0", mine.map((e: Entry) => e.id.slice(11)).join() === "9050,9051,9051/a0"), [added, mine])
  const t = Date.now() - 3 * DAY, x: Entry = { id: "x.chat-bot.77", t, kind: "answer", re: "", channel: "chat-bot", said: ["Good morning."] }
  const doubled: Entry[] = [x, { ...x, id: "x.chat-bot.77/a0", re: "x.chat-bot.77" }], turns = exchangesOf(doubled), text = `${talkText(doubled, "Claude")}\n${recapText(doubled, Date.now())}`
  $.check("talk: an answer to what is itself the companion's message (a retry once kept twice) is left out of the turns, the text and the recap", all(turns.length === 1, turns[0].said.join() === "Good morning.", text.split("Good morning.").length === 3), [turns, text])
}

async function refused($: VaultTest) {
  const said = { id: "9100", said: "hello" }, far = new Date(Date.now() + 2 * DAY).toISOString(), old = new Date(Date.now() - 400 * DAY).toISOString()
  const sts = [await heard($, { ...said, at: far }), await heard($, { ...said, at: old }), await heard($, { ...said, at: "9999999999999999" }), await heard($, { ...said, at: "soon" })].map((r) => r[0])
  $.check("heard: a time ahead of now, over a year back, or no time at all is refused, never thrown on", sts.join() === "400,400,400,400", sts)
  const [own, why] = await heard($, { ...said, channel: "voice" }), [odd] = await heard($, { ...said, channel: "a/b" }), [long] = await heard($, { ...said, id: "9".repeat(121) })
  $.check("heard: a channel of the app's own, or a name or id out of shape, is refused", all(own === 400, /own channels/.test(JSON.stringify(why)), odd === 400, long === 400), [own, why, odd, long])
  const [, got] = await $.api("POST", "ops/companion.conversation", { channel: "chat-bot,voice", kind: "ask" })
  $.check("heard: nothing refused reached the log", !got.entries.some((e: Entry) => e.id.includes("9100")))
  const [bad] = await $.api("POST", "ops/companion.conversation", { from: "9999999999999999" })
  $.check("conversation: a time out of range is refused", bad === 400)
}

async function overMidnight({ check }: VaultTest) {
  const W = await import("../../../plugins/core/companion/talkwriter.ts"), S = await import("../../../plugins/core/companion/state.ts")
  const { exchangesOf } = await import("../../../plugins/core/companion/talkfold.ts")
  const midnight = new Date(`${localDate(Date.now() - 5 * DAY)}T00:00:00`).getTime(), t = midnight - 2000
  const said: Moment = { seq: 7301, t, kind: "ask", text: "is the last ferry gone?", summoned: true, voice: true, for: "Claude", title: "Trips" }
  S.log.append(t, [said])
  W.written()
  S.acts.append(midnight + 3000, [{ t: midnight + 3000, as: "Claude", op: "say", text: "It left at 23:40." }])
  const turn = exchangesOf(W.written().between(t, midnight + DAY)).find((x) => x.text === said.text)
  check("talk: an ask just before midnight keeps the answer that lands after it", turn?.said.join() === "It left at 23:40.", turn)
}

async function onlyThisVault({ app, api, check, tmp }: VaultTest) {
  const { talkLog } = await import("../../../plugins/core/companion/talklog.ts"), dir = path.join(tmp, "other-vault-local")
  talkLog(() => dir).append([{ id: "o1", t: Date.now() - 60_000, kind: "ask", channel: "voice", text: "where is the Lighthouse deed?" }])
  const companion = app.plugins.find((p) => p.id === "companion")!, was = companion.otherLocalDirs
  companion.otherLocalDirs = () => [{ dir, vault: path.join(tmp, "Other") }]
  try {
    const [, cap] = await api("POST", "ops/companion.recap", {}), [, all] = await api("POST", "ops/companion.conversation", { kind: "ask" })
    check("recap: what an outside channel's program is given holds this vault's talk only, though the user's own view has the other vaults'",
      !/Lighthouse deed/.test(cap.text) && all.entries.some((e: Entry) => e.id === "o1" && e.vault), [cap.text])
  } finally { companion.otherLocalDirs = was }
}

async function privateLines({ app, api, check, vault }: VaultTest) {
  const root = vault.path, W = await import("../../../plugins/core/companion/talkwriter.ts")
  const seen = app.plugins.find((p) => p.id === "companion")!.service("sessions:seen")!
  await api("PATCH", "config/plugin/companion", { private: ["Sealed", "site: bank.example.com"] })
  try {
    seen({ session: "chat:p1", state: "working", title: "Tidy the letters", by: "user", cwd: path.join(root, "Sealed", "Letters") })
    seen({ session: "terminal:p2", state: "needs you", title: "Check the balance", by: "user", text: "Open bank.example.com/accounts?" })
    seen({ session: "terminal:p3", state: "needs you", title: "Fix the ferry times", by: "user", text: "Run npm test?", cwd: path.join(root, "Projects") })
  } finally { await api("PATCH", "config/plugin/companion", { private: null }) }
  const lines = W.written().page({ limit: 200, filter: { kinds: ["session"] } }).entries.flatMap((e) => (e.kind === "session" ? [e] : []))
  const of = (id: string) => lines.find((e) => e.session === id)
  check("sessions: one working in a private folder, or naming a private site, leaves its line without its words", all(of("chat:p1")?.title === "A session", of("terminal:p2")?.title === "A session", !of("terminal:p2")?.text, !JSON.stringify([of("chat:p1"), of("terminal:p2")]).includes("bank")), [of("chat:p1"), of("terminal:p2")])
  check("sessions: any other keeps its title and what it asks", all(of("terminal:p3")?.title === "Fix the ferry times", of("terminal:p3")?.text === "Run npm test?"), of("terminal:p3"))
}

async function neverEnded({ app, check }: VaultTest) {
  const W = await import("../../../plugins/core/companion/talkwriter.ts"), T = await import("../../../plugins/core/companion/talksessions.ts")
  const seen = app.plugins.find((p) => p.id === "companion")!.service("sessions:seen")!
  seen({ session: "terminal:ghost-1", state: "working", title: "Sort the photos", by: "user" })
  seen({ session: "cloud:ghost-2", state: "working", title: "Port the docs", by: "agent" })
  await T.reconcile(Date.now() + 1000)
  const states = (id: string) => W.written().page({ limit: 500, filter: { kinds: ["session"] } }).entries.flatMap((e) => (e.kind === "session" && e.session === id ? [e.state] : [])).join()
  check("sessions: one whose terminal no longer runs gets its end, one the app can't see only once it's been silent a day", all(states("terminal:ghost-1") === "working,stopped", states("cloud:ghost-2") === "working"), [states("terminal:ghost-1"), states("cloud:ghost-2")])
  await T.reconcile(Date.now() + 2 * DAY)
  await T.reconcile(Date.now() + 2 * DAY)
  check("sessions: and then it ends once", states("cloud:ghost-2") === "working,stopped", states("cloud:ghost-2"))
}

async function clientFold(check: VaultTest["check"]) {
  const { newsFor, localDay, exchangesOf } = await import("../../../plugins/core/companion/talkfold.ts"), { talkOf } = await import("../../../plugins/core/companion/livewire.ts")
  const t = new Date(2026, 10, 3, 23, 59, 50).getTime(), day = localDay(t)
  const have: Entry[] = [{ id: "q1", t, kind: "ask", channel: "voice", text: "is it late?" }]
  const pushed = talkOf({ t: "talk", entries: [have[0], { id: "q1/a0", t: t + 20_000, kind: "answer", re: "q1", channel: "voice", said: ["Nearly midnight."] },
    { id: "q2", t: t + 30_000, kind: "ask", channel: "voice", text: "tomorrow's" }, { id: 7, kind: "ask" }] })
  const added = newsFor(have, pushed, day)
  check("the panel: entries pushed to it join the day drawn (its own, and an answer to one of its asks), nothing fetched again", all(pushed.length === 3, added.map((e) => e.id).join() === "q1/a0", exchangesOf([...have, ...added])[0].said[0] === "Nearly midnight."), [pushed, added])
}

export default async ($: VaultTest) => {
  await import("../../../plugins/core/companion/plugin.ts")
  await asTheyCome($)
  await sentAgain($)
  await refused($)
  await overMidnight($)
  await onlyThisVault($)
  await privateLines($)
  await neverEnded($)
  await clientFold($.check)
}
