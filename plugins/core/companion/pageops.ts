import fs from "node:fs"
import path from "node:path"
import { z } from "zod"
import { localDate } from "../../../core/plugins.ts"
import { SPLITS } from "../../../core/splitto.ts"
import { readText, writeNew } from "../../../core/vault.ts"
import { elevenUsage } from "./voice.ts"
import { jobTimingsText } from "./jobs.ts"
import { type Spent, spent } from "./conversation.ts"
import "./talkops.ts"
import { plugin } from "./self.ts"
import type { Moment, Act } from "./types.ts"
import { str, ownName } from "./settings.ts"
import { log, acts, BOOKKEEPING } from "./state.ts"
import { cut } from "./edits.ts"
import { AS } from "./args.ts"
import { jobs } from "./wiring.ts"
import { Presses } from "./talkentry.ts"
import { exchangesOf } from "./talkfold.ts"
import { written } from "./talkwriter.ts"

export type Timing = { t: number; seq: number; kind: string; at: string; as?: string; op?: string; pause?: number; handoff?: number; sent?: number; think?: number; word?: number; total?: number }

const Audio = z.object({ wav: z.string().nullable() })
const Shot = z.object({ png: z.string().nullable() })
const NOT_ACTS = new Set([...BOOKKEEPING, "word", "stopped"])
const WORDS = new Set(["word", "say", "comment", "suggest", "propose", "edit"])

export function timings(ms: Moment[], log: Act[]): Timing[] {
  return ms.flatMap((m, i) => {
    const until = ms.slice(i + 1).find((x) => x.seq === m.seq)?.t ?? Infinity
    const r: Timing = { t: m.t, seq: m.seq, kind: m.kind, at: m.path ? `${m.path}${m.line ? `:${m.line}` : ""}` : "", ...(m.waited !== undefined ? { pause: m.waited } : {}) }
    const hands = log.flatMap((a, hi) => (a.op === "handed" && a.t >= m.t && a.t < until && a.seqs?.includes(m.seq) ? [hi] : []))
      .filter((hi, k, all) => all.findLastIndex((x) => log[x].as === log[hi].as) === k)
    if (!hands.length) return [r]
    return hands.map((hi) => {
      const h = log[hi], after = log.slice(hi + 1).filter((a) => a.as === h.as)
      const done = after.find((a) => a.op === "next" || a.op === "done"), within = (a: Act) => !done || a.t <= done.t
      const first = after.find((a) => !NOT_ACTS.has(a.op) && within(a)), word = after.find((a) => WORDS.has(a.op) && within(a)), sent = after.find((a) => a.op === "sent" && within(a))
      return { ...r, as: h.as, handoff: h.t - m.t, ...(sent ? { sent: sent.t - h.t } : {}), ...(first ? { op: first.op, think: first.t - h.t } : {}), ...(word ? { word: word.t - h.t } : {}), ...(done ? { total: done.t - m.t } : {}) }
    })
  })
}

export function timingsText(day: string, rows: Timing[]) {
  const s = (ms?: number) => (ms === undefined ? "-" : (ms / 1000).toFixed(1)).padStart(7)
  const time = (t: number) => new Date(t).toTimeString().slice(0, 8)
  const pct = (xs: number[], q: number) => xs.sort((a, b) => a - b)[Math.max(0, Math.ceil(q * xs.length) - 1)]
  const sum = (label: string, rs: Timing[]) => `${label} (${rs.length}): ${(["pause", "handoff", "think", "word", "total"] as const).map((k) => {
    const xs = rs.flatMap((r) => r[k] ?? [])
    return `${k} ${xs.length ? `${s(pct(xs, 0.5)).trim()}/${s(pct(xs, 0.9)).trim()}` : "-"}`
  }).join(", ")} (median/p90, s)`
  if (!rows.length) return `No moments on ${day}.`
  return [`${day}, in seconds: pause (the user's, before the app sent it; a Talk key's, from letting it go), handoff (until it was handed: a next, or its chat session's message), think (to the first action), word (to the first word shown), total (to the next \`next\`, or its turn's end).`,
    `${"time".padEnd(8)} ${"pause".padStart(7)} ${"handoff".padStart(7)}${"think".padStart(7)}${"word".padStart(7)}  ${"total".padStart(7)}  moment`,
    ...rows.map((r) => `${time(r.t)} ${s(r.pause)} ${s(r.handoff)}${s(r.think)}${s(r.word)}  ${s(r.total)}  ${r.as ? `${r.as}: ` : ""}${r.kind}${r.op ? ` -> ${r.op}` : ""} ${cut(r.at, 50)}`),
    sum("asks and replies", rows.filter((r) => r.kind === "ask" || r.kind === "reply")), sum("all", rows),
    ...(new Set(rows.flatMap((r) => r.as ?? [])).size > 1 ? [...new Set(rows.flatMap((r) => r.as ?? []))].map((a) => sum(a, rows.filter((r) => r.as === a))) : [])].join("\n")
}

plugin.op({
  id: "companion.timings",
  cli: "companion timings",
  summary: "How fast the companion answered on a day: per moment, its wait to be handed, the think to its first action, to its first word shown, total; per job, to its card and its worker's first step.",
  help: `  vau companion timings
  vau companion timings --day 2026-10-16`,
  kind: "read",
  params: { day: { type: "string", description: "a day (YYYY-MM-DD); default: today" } },
  run: async (p) => {
    const day = str(p.day) || localDate(Date.now())
    return { day, rows: timings(log.read(day), acts.read(day)), jobs: jobs.timings(day, localDate) }
  },
  text: (r) => [timingsText(r.day, r.rows), jobTimingsText(r.jobs)].filter(Boolean).join("\n\n"),
})

/** What the user said to it aloud in the last `days` days (a Talk key's asks), newest first, with its answer: the
 *  Dictations list shows them beside dictation's, from this log, never copied. */
plugin.provide("voice:asks", (days: number) => {
  const name = ownName(), from = Date.now() - Math.max(1, Math.min(60, days)) * 86_400_000
  return exchangesOf(written().between(from, Date.now(), { channels: ["voice"] })).filter((e) => e.kind !== "shown" && e.text.trim()).reverse()
    .map((e) => ({ t: e.t, text: e.text, where: e.where, said: e.said.join(" ").slice(0, 600), who: name }))
})

plugin.op({
  id: "companion.press-media",
  owner: "The companion's presses",
  summary: "A Talk key press's kept audio (WAV) and its ask's picture of the screen (PNG), base64, for a turn's Details in the log.",
  kind: "read",
  mcp: false,
  params: { press: { type: "string", description: "the press's id (companion log)" }, shot: { type: "string", description: "its ask's picture (companion log)" } },
  run: async (p) => {
    const wav = str(p.press) ? Audio.safeParse(await plugin.desktop("talk:audio", { press: str(p.press) }).catch(() => null)).data?.wav ?? null : null
    const png = str(p.shot) ? Shot.safeParse(await plugin.desktop("talk:shot", { name: path.basename(str(p.shot)) }).catch(() => null)).data?.png ?? null : null
    return { wav, png }
  },
  text: (r) => [r.wav ? "Its audio is kept." : "No audio kept.", r.png ? "Its picture is kept." : "No picture kept."].join(" "),
})

type UsageRow = { service: string; today: Spent; week: Spent; left?: { used: number; limit: number; resets?: number; unit: string }; unread?: string; billing?: string }
const usageLine = (x: UsageRow) => [`${x.service}: today ${x.today.uses}${x.today.cost ? ` ($${x.today.cost.toFixed(3)})` : ""}, this week ${x.week.uses}${x.week.cost ? ` ($${x.week.cost.toFixed(3)})` : ""}`,
  ...(x.week.fellBack ? [`its voice failed ${x.today.fellBack ?? 0} time${x.today.fellBack === 1 ? "" : "s"} today, ${x.week.fellBack} this week, last: ${x.week.lastFallbackWhy ?? "no reason given"}`] : []),
  ...(x.left ? [`${x.left.limit - x.left.used} of ${x.left.limit} ${x.left.unit} left`] : x.unread ? [`its balance unread: ${x.unread}`] : []),
  ...(x.billing && (x.week.fellBack || x.unread) ? [`balance at ${x.billing}`] : [])].join("; ")
const BILLING: Record<string, string> = { openai: "https://platform.openai.com/settings/organization/billing/overview", soniox: "https://console.soniox.com", elevenlabs: "https://elevenlabs.io/app/subscription" }
plugin.op({
  id: "companion.usage",
  cli: "companion usage",
  summary: "What the companion's services used today and this week (counted by Vaultite from its presses), each voice's failures and why (out of credits, a refused key), and what's left where the provider says: did I run out of credits? this.",
  help: `Per service: its uses, seconds heard and cost today and over the last 7 days; how often its voice failed an answer
over to the next (a worse one, at last this Mac's) and the last reason; ElevenLabs' characters left this month from
its API (with this machine's key); for the others, where to see the balance. The Claude plans' limits are Claude
Code's (vau limits).

  vau companion usage`,
  kind: "read",
  run: async (): Promise<{ services: UsageRow[] }> => {
    const days = Array.from({ length: 7 }, (_, i) => localDate(Date.now() - i * 86_400_000))
    const got = await Promise.all(days.map((day) => plugin.desktop("talk:presses", { day }).catch(() => [])))
    const lines = got.map((x) => Presses.parse(x))
    const today = spent(lines[0]), week = spent([...lines].reverse().flat()), eleven = await elevenUsage(plugin)
    const services = [...new Set([...week.map((x) => x.service), ...(eleven ? ["elevenlabs"] : [])])]
    return { services: services.map((service) => ({ service, today: today.find((x) => x.service === service) ?? { service, uses: 0 }, week: week.find((x) => x.service === service) ?? { service, uses: 0 },
      ...(service === "elevenlabs" && eleven ? "unread" in eleven ? { unread: eleven.unread } : { left: { ...eleven, unit: "characters" } } : {}), ...(BILLING[service] ? { billing: BILLING[service] } : {}) })) }
  },
  text: (r) => (r.services.length ? r.services.map(usageLine).join("\n") : "Nothing used this week."),
})

plugin.op({
  id: "companion.page",
  cli: "companion page",
  summary: "Open the Companion page: what its services used and what's left of their limits. Its log (asks, answers, sessions) is its own view: vau open view:companion-log.",
  help: `Written into the pages folder first when the vault doesn't have it yet (its blocks: companion-usage and
agent-limits).

  vau companion page
  vau companion page --split right`,
  kind: "write",
  lock: false,
  params: { split: { type: "string", enum: [...SPLITS], description: "in a new pane on that side (right, left, down: below, up: above)" }, newTab: { type: "boolean", description: "in a new tab" }, as: AS },
  run: async (p, ctx) => {
    const home = plugin.vault.pagesHome(), at = home ? `${home}/Companion.md` : "Companion.md"
    if (!fs.existsSync(plugin.vault.abs(at))) writeNew(plugin.vault.abs(at), readText(path.join(plugin.dir, "pages", "Companion.md")))
    const shown = await ctx.op("ui.open", { path: at, ...(p.split ? { split: p.split } : {}), ...(p.newTab ? { newTab: true } : {}) }).then(() => true, () => false)
    return { path: at, shown, split: str(p.split) }
  },
  text: (r) => (r.shown ? `Opened ${r.path}${r.split ? ` in a split ${r.split}` : ""}.` : `${r.path} is ready, but no window of the app is open to show it in.`),
})

plugin.block("companion-usage", async () => (await plugin.host.call("companion.usage", {})).text)
