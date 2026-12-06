import { z } from "zod"
import { parseJson } from "../../../core/agents.ts"
import type { Act, Moment } from "./types.ts"
import type { Drawing } from "../../../core/desktop/screenmarks.ts"
import { titleOf } from "./drawings.ts"

import type { KeptDrawing, Link, PressLine } from "./talkentry.ts"
import { CHANNELS, type Entry, type SummaryEntry } from "./talkentry.ts"
import { type Exchange, exchangesOf, sessionsOf, SPOKE } from "./talkfold.ts"
export type { KeptDrawing, PressLine } from "./talkentry.ts"
export type { Exchange } from "./talkfold.ts"
type DrawnRow = { t: number; drawing: Drawing }

const DOES: Record<string, string> = { look: "pointed", draw: "drew", highlight: "highlighted", act: "acted", open: "opened", handoff: "handed off",
  edit: "wrote", comment: "commented", pass: "let it pass", stopped: "stopped", suggest: "suggested", propose: "proposed", follow: "followed", see: "looked at a pane", clear: "cleared" }
const NOT_SHOWN = new Set(["next", "handed", "sent", "done", "again", "word", "say", "result", "withdrawn", "talked"])
const ASKS = new Set(["ask", "point", "reply"])
const REACTS = new Set(["edit", "accept", "reject", "dismiss"])
const ANSWERING_MS = 120_000
const WHERE = new Set(["look", "draw", "stopped", "edit"]), WHY = new Set(["pass"])
const Shown = z.object({ title: z.unknown().optional(), job: z.unknown().optional() })
const Talked = z.object({ heard: z.unknown().optional(), said: z.unknown().optional() })
type Heard = { t: number; seq: number; kind: string; text: string; summoned: boolean; voice: true; talked?: string; app?: undefined; title?: undefined; shot?: undefined; via?: undefined }
const linkOf = (m: Moment | Heard | Reacted): Link | undefined => (!("path" in m) ? undefined : m.item && m.path ? { kind: "thread", to: m.item }
  : m.path ? { kind: "note", to: m.path, line: m.line || undefined } : m.url ? { kind: "url", to: m.url } : undefined)
const channelOf = (m: Moment | Heard | Reacted) => m.via ?? (m.voice ? "voice" : "path" in m && m.path && !m.summoned ? "note" : "app")
const proofOf = (a: Act): Heard | null => { const x = parseJson(a.text ?? "", Shown); return x ? { t: a.t, seq: -1, kind: "shown", text: `Show me: ${String(x.title ?? x.job ?? "a job")}`, summoned: false, voice: true } : null }

const costOf = (steps: PressLine[]) => { const c = steps.reduce((s, x) => s + (typeof x.cost === "number" ? x.cost : 0), 0); return c > 0 ? c : undefined }

function editOf(ms: Moment[]) {
  const hunks = ms.flatMap((m) => m.hunks ?? []), added = hunks.flatMap((h) => h.added), removed = hunks.flatMap((h) => h.removed)
  const changes = ms.flatMap((m) => m.changes ?? []), lines = (added.length ? added : removed.length ? removed : changes).map((l) => l.trim()).filter(Boolean)
  return { text: lines.join("\n").slice(0, 600), edit: { added: added.length, removed: removed.length } }
}

type Reacted = Moment & { edit?: Exchange["edit"] }
function reactions(ms: Moment[], asks: { t: number }[], acts: Act[], o: { reactions?: boolean } | undefined): Reacted[] {
  if (!o?.reactions) return []
  const answered = (from: number, to: number) => acts.some((a) => a.t >= from && a.t < to && (a.op === "done" || a.op === "next"))
  const out: { m: Moment; burst: Moment[] }[] = []
  for (const m of ms.filter((x) => REACTS.has(x.kind) && !x.scene).sort((a, b) => a.t - b.t)) {
    const ask = asks.findLast((a) => a.t <= m.t), last = out.at(-1)
    if (ask && m.t - ask.t < ANSWERING_MS && !answered(ask.t, m.t) && (!last || last.m.t < ask.t)) continue
    if (last && m.kind === "edit" && last.m.kind === "edit" && last.m.path === m.path && m.t - last.m.t < ANSWERING_MS && !answered(last.m.t, m.t) && !asks.some((a) => a.t > last.m.t && a.t <= m.t)) { last.burst.push(m); continue }
    out.push({ m, burst: [m] })
  }
  return out.map(({ m, burst }) => (m.kind === "edit" ? { ...m, ...editOf(burst) } : m))
}

const NO_ANSWER = new RegExp(`^(?:${DOES.look}|${DOES.pass})\\b`)
const answeredOnly = (xs: Exchange[], asks: (Moment | Heard | Reacted)[]) => xs.flatMap((e, i) => {
  const m = asks[i]
  if (REACTS.has(e.kind) && !e.said.length && !e.did.some((d) => !NO_ANSWER.test(d))) return []
  return "edit" in m && m.edit ? [{ ...e, edit: m.edit }] : [e]
})

export const TALKED_WIN = 15_000
export function pressTaker(presses: PressLine[]) {
  const byPress = new Map<string, PressLine[]>()
  for (const l of presses) byPress.set(l.press, [...(byPress.get(l.press) ?? []), l])
  const sent = [...byPress.values()].flatMap((steps) => { const end = steps.find((s) => s.ev === "end" && s.outcome === "sent"); return end ? [{ end, steps }] : [] })
  const used = new Set<string>()
  return (t: number, win: number) => {
    const p = sent.find((x) => !used.has(x.end.press) && x.end.t <= t && t - x.end.t < win)
    if (!p) return undefined
    used.add(p.end.press)
    return { id: p.end.press, steps: p.steps, cost: costOf(p.steps) }
  }
}

export function exchanges(ms: Moment[], allActs: Act[], presses: PressLine[], name: string, o?: { reactions?: boolean; drawn?: DrawnRow[] }): Exchange[] {
  const mine = (as: string) => as === name || as.startsWith(`${name} (`)
  const acts = allActs.filter((a) => mine(a.as))
  const talked = acts.filter((a) => a.op === "talked" && a.text).flatMap((a) => { const x = parseJson(a.text, Talked); return x ? [{ t: a.t, heard: String(x.heard ?? ""), said: String(x.said ?? "") }] : [] })
  const asked: (Moment | Heard)[] = [
    ...ms.filter((m) => ASKS.has(m.kind) && !m.again && (!m.for || m.for === name)),
    ...talked.map((x) => ({ t: x.t, seq: -1, kind: "ask", text: x.heard, summoned: true as const, voice: true as const, talked: x.said })),
    ...acts.filter((a) => a.op === "shown").flatMap((a) => proofOf(a) ?? []),
  ].sort((a, b) => a.t - b.t)
  const asks: (Moment | Heard | Reacted)[] = [...asked, ...reactions(ms, asked, acts, o)].sort((a, b) => a.t - b.t)
  const press = pressTaker(presses)
  return answeredOnly(asks.map((m, i): Exchange => {
    const until = asks[i + 1]?.t ?? Infinity, all = acts.filter((a) => a.t >= m.t && a.t < until)
    const cut = all.findLastIndex((a) => a.op === "withdrawn"), mine = cut >= 0 ? all.slice(cut + 1) : all
    const handed = all.find((a) => a.op === "handed" || a.op === "sent"), word = mine.find((a) => a.op === "word" || a.op === "say"), done = all.filter((a) => a.op === "done" || a.op === "next").at(-1)
    const p = m.summoned ? press(m.t, "talked" in m ? TALKED_WIN : 3000) : undefined
    const results = mine.filter((a) => a.op === "result" && a.text).map((a) => a.text!)
    const drawings = keptDrawings(mine, o?.drawn ?? [], until)
    const e: Exchange = {
      t: m.t, seq: m.seq, kind: m.kind, text: m.text ?? "", summoned: !!m.summoned, voice: !!m.voice, channel: channelOf(m),
      where: m.title ? `${m.title}${m.app ? ` (${m.app})` : ""}` : "path" in m && m.path ? `${m.path.replace(/\.md$/, "")}${m.line ? `, line ${m.line}` : ""}` : "",
      said: "talked" in m ? [m.talked ?? ""] : mine.filter((a) => a.op === "say" && a.text).map((a) => a.text!),
      did: [...new Set(mine.filter((a) => !NOT_SHOWN.has(a.op)).map((a) => `${DOES[a.op] ?? a.op}${WHERE.has(a.op) && a.text ? ` ${a.text}` : WHY.has(a.op) && a.text ? `: ${a.text}` : ""}`))],
      ...(results.length ? { results } : {}),
      ...(handed && word ? { word: Math.max(0, (word.t - m.t) / 1000) } : {}), ...(done ? { total: (done.t - m.t) / 1000 } : {}),
      press: p,
      ...(m.shot ? { shot: m.shot } : {}),
    }
    const link = linkOf(m)
    if (link) e.link = link
    if (drawings.length) e.drawings = drawings
    return e
  }), asks)
}

function keptDrawings(acts: Act[], drawn: DrawnRow[], until: number): KeptDrawing[] {
  const ids = [...new Set(acts.flatMap((a) => (a.op === "draw" && a.drawing ? [a.drawing] : [])))]
  return ids.flatMap((id) => {
    const d = drawn.findLast((r) => r.drawing.id === id && r.t < until)?.drawing
    return d ? [{ id, title: titleOf(d), marks: d.marks.length }] : []
  })
}

const ago = (now: number, t: number) => { const m = Math.round((now - t) / 60_000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 36 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago` }
const one = (s: string, n: number) => { const x = s.replace(/\s+/g, " ").trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x }
const OWN = new Set<string>(CHANNELS)
const outside = (e: Exchange) => (e.channel && !OWN.has(e.channel) ? e.channel : "")
const placeOf = (e: Exchange) => `${outside(e) ? `, on ${outside(e)}` : ""}${e.vault ? `, in the vault ${e.vault}` : ""}${e.where ? `, in ${one(e.where, 80)}` : ""}`
export function talkSoFar(xs: Exchange[], now: number, budget = 6000, whole = 8): string {
  const lines: string[] = []
  let used = 0
  for (let i = xs.length - 1; i >= 0; i--) {
    const e = xs[i], n = xs.length - 1 - i < whole ? 600 : 160
    const did = [...(e.results ?? []).map((r) => one(r, n === 600 ? 300 : 120)), ...(e.results?.length ? [] : e.did)]
    const line = e.kind === SPOKE ? `- ${ago(now, e.t)}${placeOf(e)}, you wrote first: ${one(e.said.join(" "), n)}` : [e.kind === "shown" ? `- ${ago(now, e.t)}, a job's proof played (${one(e.text, n)}), not an answer to anything they asked` : `- ${ago(now, e.t)}${placeOf(e)}, they ${e.voice ? "said" : "asked"}: ${one(e.text, n) || "(pointed, no words)"}`,
      ...(e.said.length ? [`  you: ${one(e.said.join(" "), n)}`] : []), ...(did.length ? [`  you did: ${did.join("; ")}`] : [])].join("\n")
    if (used + line.length > budget) break
    lines.unshift(line); used += line.length + 1
  }
  return lines.join("\n")
}

export function recapText(entries: Entry[], now: number, budget = 6000, whole = 8) {
  const sum = entries.findLast((e): e is SummaryEntry => e.kind === "summary")
  const said = talkSoFar(exchangesOf(sum ? entries.filter((e) => e.t > sum.to) : entries), now, budget, whole)
  return [sum ? `- until ${stamp(sum.to)}, in short: ${one(sum.text, 2000)}` : "", said].filter(Boolean).join("\n")
}

const two = (n: number) => String(n).padStart(2, "0")
const stamp = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}` }
const WORD = new Map([["reply", "replied"], ["edit", "edited"], ["accept", "accepted"], ["reject", "turned down"], ["dismiss", "dismissed"], ["point", "pointed"], ["shown", "proof played"]])
const flat = (s: string) => s.replace(/\s+/g, " ")
const turnText = (e: Exchange, name: string) => [`${stamp(e.t)} [${e.channel ?? "app"}] ${WORD.get(e.kind) ?? "asked"}${[e.vault && `in the vault ${e.vault}`, e.where].flatMap((w) => (w ? [` (${w})`] : [])).join("")}: ${flat(e.text)}`,
  ...(e.said.length ? [`  ${name}: ${flat(e.said.join(" "))}`] : []), ...(e.did.length ? [`  did: ${e.did.join("; ")}`] : [])].join("\n")
export function talkText(entries: Entry[], name: string) {
  const turns = exchangesOf(entries).map((e) => ({ t: e.t, text: e.kind === SPOKE ? `${stamp(e.t)} [${e.channel ?? "app"}] ${name} wrote first: ${flat(e.said.join(" "))}` : turnText(e, name) }))
  const sessions = sessionsOf(entries).map((c) => ({ t: c.at, text: `${stamp(c.at)} [session] ${c.title} (${c.where}; started by ${c.by === "user" ? "you" : c.by === "companion" ? name : "another agent"}): ${c.state}${c.result || c.now ? `: ${one(c.result || c.now || "", 300)}` : ""}` }))
  const sums = entries.flatMap((e) => (e.kind === "summary" ? [{ t: e.t, text: `${stamp(e.t)} [summary] ${stamp(e.from)} to ${stamp(e.to)}: ${e.text}` }] : []))
  return [...turns, ...sessions, ...sums].sort((a, b) => a.t - b.t).map((x) => x.text).join("\n")
}
export function elsewhereText(xs: Exchange[], now: number) {
  const said = talkSoFar(xs, now, 3000, 4)
  return said ? `(Since your last ask they talked with you in another vault on this machine: the same talk, you there too, its notes and memory kept there. Oldest first:\n${said}\nA follow-up here ("repeat that", "it") may mean something there: answer it from that.)\n` : ""
}

const SONIOX_PER_S = 0.12 / 3600
export type Spent = { service: string; uses: number; seconds?: number; cost?: number; fellBack?: number; lastFallbackWhy?: string }
const Fallback = z.object({ ev: z.literal("voice-fallback"), from: z.string(), why: z.string().optional().catch(undefined) })
function fellBack(add: (service: string, f: (x: Spent) => void) => void, l: PressLine) {
  const f = Fallback.safeParse(l).data
  if (!f || f.from === "mac") return
  add(f.from, (x) => { x.fellBack = (x.fellBack ?? 0) + 1; if (f.why) x.lastFallbackWhy = f.why })
}
export function spent(presses: PressLine[]): Spent[] {
  const by = new Map<string, Spent>(), add = (service: string, f: (x: Spent) => void) => { const x = by.get(service) ?? { service, uses: 0 }; f(x); by.set(service, x) }
  const engine = new Map<string, string>(), began = new Map<string, number>()
  for (const l of presses) {
    if (l.ev === "stt" && typeof l.engine === "string") engine.set(l.press, l.engine)
    if (l.ev === "stt-start") began.set(l.press, Number(l.ms) || 0)
    if (l.ev === "stt-end" && engine.has(l.press)) {
      const e = engine.get(l.press)!, s = Math.max(0, ((Number(l.ms) || 0) - (began.get(l.press) ?? 0)) / 1000)
      add(e, (x) => { x.uses++; x.seconds = (x.seconds ?? 0) + s; if (e === "soniox") x.cost = (x.cost ?? 0) + s * SONIOX_PER_S })
    }
    const cost = l.cost
    if (typeof cost === "number" && cost > 0) add("openai", (x) => { x.uses++; x.cost = (x.cost ?? 0) + cost })
    if (l.ev === "sound" && typeof l.by === "string") add(l.by, (x) => { x.uses++ })
    fellBack(add, l)
  }
  return [...by.values()]
}
