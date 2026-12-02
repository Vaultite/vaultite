import { confirmDialog, haptic, notify, notifyError, op, openAgentSession, optimistic, type Store } from "@vaultite"
import { useEvents } from "./events"
import { pathOf } from "./items"
import type { InboxItem } from "./types"

const baseOf = (p: string) => p.replace(/\.md$/i, "").split("/").pop() ?? p
const linkTo = (l: string) => /^\[\[([^\]|#]+)/.exec(l.trim())?.[1]?.trim() ?? l.trim()
export const subject = (t: string) => t.replace(/^\S+ (done|needs you|stuck) · /, "")

export const isOpen = (r: InboxItem) => !!r.question && r.status === "new" && !r.archived
export const reportIn = (store: Store | null | undefined, r: InboxItem) => {
  const name = baseOf(linkTo(r.report ?? ""))
  return name ? (store?.inbox ?? []).find((x) => !x.question && baseOf(x.id) === name) : undefined
}
export function decisionsIn(store: Store | null | undefined, path: string): InboxItem[] {
  const all = (store?.inbox ?? []).filter((r) => r.question)
  const own = all.find((r) => pathOf(r) === path)
  if (own) return [own]
  const name = baseOf(path)
  const asks = (r: InboxItem) => baseOf(linkTo(r.report ?? "")) === name || (r.also ?? []).some((l) => baseOf(linkTo(l)) === name)
  return all.filter(asks).sort((a, b) => (a.created ?? "").localeCompare(b.created ?? ""))
}
export function useWhere(r: InboxItem) {
  const { events } = useEvents()
  if (r.where) return r.where
  const e = (r.session || r.terminal) ? events.find((x) => x.kind === "session" && ((!!r.session && x.session === r.session) || (!!r.terminal && x.terminal === r.terminal))) : undefined
  return e?.title ?? ""
}

export const reachable = (r: InboxItem) => !!(r.terminal || (r.session && r.agent))
export const goTo = (r: InboxItem) => void openAgentSession({ terminal: r.terminal, session: r.session, agent: r.agent, machine: r.machine, host: !r.terminal })
  .catch((err) => notifyError(err, "Couldn't open it"))

type Decided = { decided: { path: string }[]; sent: string[]; failed: string[] }
function settle(r: InboxItem, fields: Partial<InboxItem>, write: () => Promise<Decided>, said: (out: Decided) => string) {
  haptic("medium")
  const now = { ...fields, status: "done" as const, archived: true }
  return optimistic((s) => ({ ...s, inbox: (s.inbox ?? []).map((x) => (x.id === r.id ? { ...x, ...now } : x)) }), write, "Couldn't answer it").then((out) => {
    const at = out.decided[0]?.path
    if (out.failed.length) notifyError(new Error(out.failed.join("; ")), "Answered, but couldn't tell its agent")
    else notify(said(out), { id: `decide-${r.id}`, action: at && !out.sent.length ? { label: "Undo", run: () => undo(at) } : undefined })
    return out
  }, () => null)
}
export const undo = (path: string) => op("inbox.decide", { item: path, undo: true }).catch((e) => notifyError(e, "Couldn't open it again"))

export function decide(r: InboxItem, answer: string) {
  return settle(r, { answer }, () => op<Decided>("inbox.decide", { item: pathOf(r), answer }),
    (out) => (out.sent.length ? `Answered “${answer}”: sent to ${r.from || "its agent"}` : answer === r.default && !r.blocking ? `Kept “${answer}”` : `Answered “${answer}”`))
}
export const keepDefault = (r: InboxItem) => decide(r, r.default ?? "")
export const optionsIn = (r: Pick<InboxItem, "options">) => r.options ?? []
export const pick = (r: InboxItem, option: string) => void (option === r.default && !r.blocking ? keepDefault(r) : decide(r, option))
export const keepDefaults = (rs: InboxItem[]) => rs.forEach((r) => { if (r.default) void keepDefault(r) })
export const closeIt = (r: InboxItem) => settle(r, { closed: "Closed by you" }, () => op<Decided>("inbox.decide", { item: pathOf(r), moot: "Closed by you" }), () => "Closed it, unanswered")

export async function acceptAll(rs: InboxItem[]) {
  if (!rs.length) return
  const waiting = rs.filter((r) => r.blocking)
  if (waiting.length && !(await confirmDialog({
    title: `Accept ${rs.length === 1 ? "its default" : `all ${rs.length} defaults`}?`,
    body: `${waiting.length === 1 ? "One agent waits" : `${waiting.length} agents wait`} on ${waiting.length === 1 ? "its answer: it gets its default" : "theirs: each gets its default"} and goes on.`,
    confirm: "Accept defaults",
  }))) return
  haptic("medium")
  const ids = new Set(rs.map((r) => r.id))
  const out = await optimistic((s) => ({ ...s, inbox: (s.inbox ?? []).map((x) => (ids.has(x.id) ? { ...x, answer: x.default, status: "done" as const, archived: true } : x)) }),
    () => op<{ decided: { path: string }[]; failed: string[] }>("inbox.decide", { defaults: true }), "Couldn't accept them").catch(() => null)
  if (!out) return
  const back = out.decided.map((d) => d.path)
  notify(`Accepted ${back.length === 1 ? "its default" : `${back.length} defaults`}`, { id: "decide-all", action: waiting.length ? undefined : { label: "Undo", run: () => Promise.all(back.map(undo)) } })
}
