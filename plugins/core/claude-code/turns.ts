import type { Entry } from "./chatlog.ts"
import type { Ask, Tool } from "./chatbits"
import { rec, recs, str } from "./inputs.ts"

export type User = Extract<Entry, { k: "user" }>
export type Row = { kind: "one"; e: Entry } | { kind: "tools"; key: string; tools: Tool[] }
export type Turn = { key: string; user: User | null; work: Row[]; rest: Row[]; tail: Row[]; ms: number; last: Entry | null
  ended: boolean }

export function layout(entries: Entry[], away: Set<string>): { turns: Turn[]; kids: Map<string, Entry[]> } {
  const kids = new Map<string, Entry[]>(), have = new Set(entries.map((e) => e.id))
  for (const e of entries) if ("parent" in e && e.parent) kids.set(e.parent, [...(kids.get(e.parent) ?? []), e])
  const groups: { user: User | null; items: Entry[] }[] = []
  for (const e of entries) {
    if (("parent" in e && e.parent) || away.has(e.id)) continue
    if (e.k === "user") { groups.push({ user: e, items: [] }); continue }
    if (!groups.length) groups.push({ user: null, items: [] })
    if (e.k === "tool" && (e.name === "AskUserQuestion" || e.name === "ExitPlanMode")) {
      if (!have.has(`ask:${e.id}`) && e.result !== undefined) groups[groups.length - 1].items.push(askOf(e))
      continue
    }
    if (e.k === "tool" && away.has(`ask:${e.id}`)) continue
    groups[groups.length - 1].items.push(e)
  }
  const turns = groups.map(({ user, items }): Turn => {
    const rows: Row[] = []
    let ms = 0
    for (const e of items) {
      const prev = rows[rows.length - 1]
      if (e.k === "result") ms += e.ms
      if (e.k === "tool") {
        if (prev?.kind === "tools") prev.tools.push(e)
        else rows.push({ kind: "tools", key: e.id, tools: [e] })
      } else if (!(e.k === "result" && e.ok)) rows.push({ kind: "one", e })
    }
    const isWork = (r: Row) => r.kind === "tools" || r.e.k === "thinking"
    let end = -1
    rows.forEach((r, n) => { if (isWork(r)) end = n })
    const before = rows.slice(0, end + 1)
    const last = items[items.length - 1] ?? null
    if (!ms && user) ms = Math.max(0, ...items.map((e) => Date.parse(e.at) - Date.parse(user.at)).filter((n) => n > 0))
    return { key: user?.id ?? `from:${items[0]?.id ?? ""}`, user, work: before.filter((r) => isWork(r) || (r.kind === "one" && r.e.k === "text")),
      rest: before.filter((r) => !isWork(r) && !(r.kind === "one" && r.e.k === "text")), tail: rows.slice(end + 1), ms: Math.max(0, ms), last, ended: items.some((e) => e.k === "result") }
  })
  return { turns, kids }
}

function askOf(t: Tool): Ask {
  const question = t.name === "AskUserQuestion" ? recs(rec(t.input).questions).map((q) => str(q.question)).filter(Boolean).join(" ") || "Claude asked" : "Claude had a plan"
  const answers = [...(t.result ?? "").matchAll(/"[^"]*"="([^"]*)"/g)].map((m) => m[1])
  const answer = t.error ? (t.name === "ExitPlanMode" ? "Kept planning" : "Not answered") : t.name === "ExitPlanMode" ? "Approved" : answers.length ? `Answered: ${answers.join("; ")}` : "Answered"
  return { k: "ask", id: `ask:${t.id}`, kind: t.name === "ExitPlanMode" ? "plan" : "question", tool: t.name, title: question, answer, at: t.at }
}

export const took = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000))
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}
