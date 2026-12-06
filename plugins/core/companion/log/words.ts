import type { SessionState } from "../talkentry.ts"
import type { Exchange } from "../talkfold.ts"
import type { Item, Later, Session } from "./stream.ts"

export type ActKind = "edit" | "point" | "comment" | "draw" | "highlight" | "open" | "hand" | "pass" | "follow" | "suggest" | "act" | "clear" | "stop" | "read" | "add" | "other"
type DidLine = { kind: ActKind; text: string }
type Where = { text: string; note?: { path: string; line?: number } }

const VERBS: [RegExp, ActKind, string][] = [
  [/^wrote\b/, "edit", "edited"], [/^pointed\b/, "point", "pointed"], [/^commented\b/, "comment", "commented"], [/^drew\b/, "draw", "drew"],
  [/^highlighted\b/, "highlight", "highlighted"], [/^opened\b/, "open", "opened"], [/^handed off\b/, "hand", "handed off"], [/^let it pass\b/, "pass", "let it pass"],
  [/^followed\b/, "follow", "followed"], [/^looked at a pane\b/, "follow", "looked at a pane"], [/^(suggested|proposed)\b/, "suggest", ""], [/^acted\b/, "act", "acted"],
  [/^cleared\b/, "clear", "cleared"], [/^stopped\b/, "stop", "stopped"], [/^read\b/, "read", "read"], [/^added\b/, "add", "added"],
]

const base = (p: string) => p.replace(/\.md\b/g, "").split("/").pop() ?? p
export const placeName = (where: string) => where.split(", ").map((part, i) => (i === 0 ? base(part) : part)).join(", ")
function placesIn(s: string, note: string) {
  const at = /^(at |on |in )?(.+?)\.md\b(.*)$/.exec(s)
  if (!at) return s
  const name = base(at[2]), rest = at[3].replace(/^,\s*/, "")
  return name === note && rest ? `${at[1] ?? ""}${rest}` : `${at[1] ?? ""}${name}${at[3]}`
}

function editText(rest: string, note: string) {
  const m = /^(\d+) lines? in (.+)$/.exec(rest), name = m ? placeName(m[2]) : note
  const count = m ? ` · ${m[1]} ${m[1] === "1" ? "line" : "lines"}` : ""
  return `edited ${name || "a note"}${count}`
}

function actText(d: string, note: string): DidLine {
  const v = VERBS.find(([re]) => re.test(d))
  if (!v) return { kind: "other", text: placesIn(d, note) }
  const [re, kind, word] = v, raw = d.replace(re, "").trim()
  if (kind === "edit") return { kind, text: editText(raw, note) }
  const rest = placesIn(raw.replace(/^:\s*/, ": "), note)
  return { kind, text: [word || d.split(" ")[0], rest].filter(Boolean).join(rest.startsWith(":") ? "" : " ") }
}

export const actLine = (d: string, note = "") => { const t = actText(d, note).text; return t.charAt(0).toUpperCase() + t.slice(1) }
const inNote = (x: Pick<Exchange, "link">) => x.link?.kind === "note" || x.link?.kind === "thread"
export function didLine(x: Pick<Exchange, "did" | "where" | "link">): DidLine | null {
  const note = inNote(x) ? placeName(x.where).split(", ")[0] : ""
  const acts = x.did.map((d) => actText(d, note)).filter((a, i, all) => all.findIndex((b) => b.text === a.text) === i)
  if (!acts.length) return null
  const text = acts.map((a) => a.text).join(", ")
  return { kind: acts[0].kind, text: text.charAt(0).toUpperCase() + text.slice(1) }
}

const OWN_CHANNELS = new Set(["voice", "app", "phone", "note"])
export const answeredHere = (channel?: string) => OWN_CHANNELS.has(channel ?? "app")
function noteOf(x: Pick<Exchange, "where" | "link">): Where["note"] {
  if (x.link?.kind === "note") return { path: x.link.to, line: x.link.line }
  return x.link?.kind === "thread" && x.where ? { path: `${x.where.split(", line ")[0]}.md` } : undefined
}
function saidWhere(x: Pick<Exchange, "channel" | "where">) {
  const ch = x.channel ?? "app"
  if (ch === "note") return x.where ? placeName(x.where) : ""
  return ch === "cli" ? "via terminal" : OWN_CHANNELS.has(ch) ? "" : `via ${ch}`
}
export function whereOf(x: Pick<Exchange, "channel" | "where" | "vault" | "link">): Where | null {
  const said = saidWhere(x), text = [x.vault ? `In ${x.vault}` : "", said].filter(Boolean).join(" · ")
  if (!text) return null
  const note = said ? noteOf(x) : undefined
  return note ? { text, note } : { text }
}

export function elapsed(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${Math.max(1, s)} s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  if (h >= 24) return `${Math.floor(h / 24)} d`
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`
}

export const sessionTime = (s: Session, now: number) => elapsed((s.ended ?? now) - s.started)

export type Here = { machine: string; word: string }
export const placeOf = (s: Pick<Session, "where" | "machine">, here: Here) => s.where || (s.machine && here.machine && s.machine !== here.machine ? s.machine : here.word)
export function cardLine(s: Session, here: Here): string {
  const rest = s.result || s.now || (s.by === "user" ? "started by you" : "")
  return [placeOf(s, here), rest].filter(Boolean).join(" · ")
}

const LATER_WORD: Partial<Record<SessionState, string>> = { "needs you": "needed you", "ready for review": "is ready for review", done: "finished", failed: "failed", stopped: "stopped" }
export function laterText(l: Later): string {
  const word = LATER_WORD[l.state] ?? l.state, said = l.text?.replace(/\s+/g, " ").trim()
  if (l.state === "done") return `${word} · ${elapsed(l.t - l.s.started)}`
  return said ? `${word} · ${said.charAt(0).toLowerCase()}${said.slice(1)}` : word
}

export const FOLD_AT = 4
export const foldedText = (list: Later[]) => `${list.length} sessions ${list.every((l) => l.state === "done") ? "finished" : "ended"}`

type Md = { name: string; label: (day: string) => string; time: (t: number) => string; here: Here }
const sessionMd = (s: Session, o: Md) => `- ${s.title}: ${s.state} (${cardLine(s, o.here)})`
function turnMd(it: Extract<Item, { k: "turn" }>, o: Md): string[] {
  const x = it.x, w = whereOf(x), d = didLine(x)
  return [...(x.text ? [`**You** (${o.time(x.t)}${w ? `, ${w.text}` : ""}): ${x.text}`, ""] : []), ...(d ? [`*${d.text}*`, ""] : []),
    ...(x.said.length ? [`**${o.name}**: ${x.said.join("\n\n")}`, ""] : []), ...it.started.map((s) => sessionMd(s, o)), ...(it.started.length ? [""] : [])]
}
function itemMd(it: Item, o: Md): string[] {
  switch (it.k) {
    case "day": return [`## ${o.label(it.day)}`, ""]
    case "gap": return []
    case "turn": return turnMd(it, o)
    case "cards": return [...it.list.map((s) => sessionMd(s, o)), ""]
    case "laters": return [...it.list.map((l) => `- ${l.s.title} ${laterText(l)}`), ""]
    case "needs": return [`- ${it.s.title} needs you${it.s.question ? `: ${it.s.question}` : ""}`, ""]
  }
}
export const asMarkdown = (items: Item[], o: Md) => `${items.flatMap((it) => itemMd(it, o)).join("\n").trim()}\n`
