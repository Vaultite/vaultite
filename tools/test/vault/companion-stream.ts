import type { VaultTest } from "./harness.ts"
import { Entry } from "../../../plugins/core/companion/talkentry.ts"

const M = 60_000, T = new Date(2026, 10, 3, 9, 0).getTime()
type Said = { channel?: string; where?: string; link?: { kind: "note"; to: string; line?: number } }
type Line = { by?: string; where?: string; started?: number; text?: string }
const ask = (id: string, t: number, text: string, o: Said = {}) => Entry.parse({ id, t, kind: "ask", channel: "app", text, ...o })
const said = (re: string, t: number, words: string[], did?: string[]) => Entry.parse({ id: `${re}/a0`, t, kind: "answer", re, channel: "app", said: words, did })
const line = (n: number, t: number, session: string, state: string, o: Line = {}) =>
  Entry.parse({ id: `s${n}`, t, kind: "session", session, state, title: session, where: "Cloud", by: "companion", started: t, ...o })
const card = (o: { needed: boolean; ended: number }) => ({ id: "terminal:x", title: "x", state: "stopped" as const, by: "user" as const, where: "", started: 0, at: 0, link: null, ...o })

export default async ({ check }: VaultTest) => {
  const manifest = await import("../../../plugins/core/companion/manifest.json", { with: { type: "json" } })
  check("companion: its name is Vaulty unless set", manifest.default.settings.name.default === "Vaulty")
  const { streamOf, tiny } = await import("../../../plugins/core/companion/log/stream.ts")
  const w = await import("../../../plugins/core/companion/log/words.ts")
  const keys = (es: Entry[], o: { show?: "all" | "said" | "sessions"; query?: string } = {}) => streamOf(es, {}, o).map((it) => it.key).join(" ")
  const day = [
    ask("a1", T, "Split the review and the press note"), said("a1", T + 1000, ["Started both."]),
    line(1, T + 2000, "job:review", "working"), line(2, T + 3000, "job:press", "working"),
    ask("a2", T + 10 * M, "make this shorter", { channel: "note", where: "Projects/Lighthouse launch, line 14", link: { kind: "note", to: "Projects/Lighthouse launch.md", line: 14 } }),
    said("a2", T + 10 * M + 500, ["Cut it to two sentences."], ["wrote", "pointed at Projects/Lighthouse launch.md, line 32"]),
    line(3, T + 12 * M, "job:press", "failed", { started: T + 3000, text: "Couldn't reach the press folder" }),
    line(4, T + 20 * M + 2000, "job:review", "done", { started: T + 2000 }),
    ask("a3", T + 4 * 60 * M, "what did alice want", { channel: "Telegram" }), said("a3", T + 4 * 60 * M + 900, ["Step two merged into one."]),
    line(5, T + 4 * 60 * M + 2000, "terminal:t1", "working", { by: "user", where: "This Mac" }),
    line(6, T + 4 * 60 * M + 9000, "terminal:t1", "stopped", { by: "user", where: "This Mac", started: T + 4 * 60 * M + 2000 }),
    line(7, T + 4 * 60 * M + 20_000, "terminal:t2", "working", { by: "user", where: "This Mac" }),
    line(8, T + 4 * 60 * M + 30_000, "terminal:t2", "needs you", { by: "user", where: "This Mac", started: T + 4 * 60 * M + 20_000, text: "Run `git push`?" }),
  ]
  const items = streamOf(day), turn = items.find((it) => it.k === "turn" && it.x.id === "a1")
  check("companion log: sessions the companion started in a turn are one group under its reply",
    turn?.k === "turn" && turn.started.map((s) => s.id).join() === "job:review,job:press", items)
  const laters = items.find((it) => it.k === "laters")
  check("companion log: later lines come only when something came between, stacked as one block",
    laters?.k === "laters" && laters.list.map((l) => w.laterText(l)).join(" | ") === "failed · couldn't reach the press folder | finished · 20 min", laters)
  check("companion log: a day label, then a time label after a gap of two hours", keys(day).startsWith("d:2026-11-03 x:a1") && items.some((it) => it.k === "gap"), keys(day))
  const asks = items.at(-1)
  check("companion log: a session that asks right after starting is one card that asks; one closed within a minute stays out",
    asks?.k === "cards" && asks.asking === "terminal:t2" && asks.list.length === 1 && !keys(day).includes("terminal:t1"), asks)
  const away = streamOf([...day, ask("a4", T + 5 * 60 * M, "anything else?"), said("a4", T + 5 * 60 * M + 500, ["No."])]).at(-1)
  check("companion log: needing you after something came between, the needs-you card is at the live end", away?.k === "needs" && away.s.question === "Run `git push`?", away)
  const t2 = items.find((it) => it.k === "turn" && it.x.id === "a2")
  check("companion log: what it did is one line, its note by name and its point by line",
    t2?.k === "turn" && w.didLine(t2.x)?.text === "Edited Lighthouse launch, pointed at line 32" && w.didLine(t2.x)?.kind === "edit", t2)
  check("companion log: where it was said, when not here: a note's line (a link), an outside channel; here, nothing",
    t2?.k === "turn" && w.whereOf(t2.x)?.text === "Lighthouse launch, line 14" && w.whereOf(t2.x)?.note?.line === 14 &&
    w.whereOf({ channel: "Telegram", where: "" })?.text === "via Telegram" && w.whereOf({ channel: "voice", where: "" }) === null && w.whereOf({ channel: "cli", where: "" })?.text === "via terminal")
  check("companion log: What you said hides sessions, Sessions shows only them, the tiny ones too",
    !/s:|l:|n:/.test(keys(day, { show: "said" })) && !keys(day, { show: "sessions" }).includes("x:") && keys(day, { show: "sessions" }).includes("terminal:t1"))
  check("companion log: a search keeps what matches and its day", keys(day, { query: "ALICE" }) === "d:2026-11-03 x:a3", keys(day, { query: "alice" }))
  const many = [ask("b1", T, "start four"), ...["a", "b", "c", "d"].flatMap((k, i) => [line(10 + i, T + 1000 + i, `job:${k}`, "working")]),
    ask("b2", T + M, "and?"), ...["a", "b", "c", "d"].map((k, i) => line(20 + i, T + 2 * M + i, `job:${k}`, "done", { started: T + 1000 + i }))]
  const folded = streamOf(many).find((it) => it.k === "laters")
  check("companion log: four later lines or more fold to one", folded?.k === "laters" && folded.list.length === 4 && w.foldedText(folded.list) === "4 sessions finished" && w.FOLD_AT === 4, folded)
  check("companion log: how long, as a card says it", [w.elapsed(40_000), w.elapsed(14 * M), w.elapsed(125 * M), w.elapsed(50 * 60 * M)].join() === "40 s,14 min,2 h 5 min,2 d")
  check("companion log: a hand-started session that never needed you and ended in a minute is tiny", tiny(card({ needed: false, ended: 30_000 })) && !tiny(card({ needed: true, ended: 30_000 })))
  const md = w.asMarkdown(items, "Vaulty", (d) => d, () => "9:00 AM")
  check("companion log: its export is Markdown, a day a heading", md.startsWith("## 2026-11-03") && md.includes("**Vaulty**: Started both.") && md.includes("- job:press: failed"), md)
  const now = streamOf(day, { "terminal:t2": { state: "working", at: T + 5 * 60 * M } }).at(-1)
  check("companion log: a session's state now (the socket's, the op's) updates its card in place", now?.k === "cards" && now.list[0].state === "working" && !now.asking, now)
}
