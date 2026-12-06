import { isDesktop, menuFor, op, openInSplit, openTab, type MenuItem } from "@vaultite"
import { Columns2, Rows2, SquareArrowOutUpRight } from "lucide-react"
import type { Session } from "./stream.ts"

type Presence = { id: string; chat?: string; terminal?: string; job?: string; ask?: { what: string; id?: string } }
type Job = { id: string; terminal?: string; where?: { cloud?: boolean }; waits?: { kind: string; question: string; choices: string[] } }
export type Ask = { presence?: Presence; job?: Job; choices: string[]; question?: string }

const kindOf = (s: Session) => s.id.slice(0, s.id.indexOf(":"))
const refOf = (s: Session) => s.id.slice(s.id.indexOf(":") + 1)
const bare = (id?: string) => (id ?? "").split("@")[0]

function presenceOf(ps: Presence[], s: Session) {
  const kind = kindOf(s), ref = bare(refOf(s))
  return ps.find((p) => (kind === "chat" ? bare(p.chat) === ref : kind === "terminal" ? bare(p.terminal) === ref : kind === "job" && p.job === ref))
}

export async function askOf(s: Session): Promise<Ask | null> {
  const job = kindOf(s) === "job" ? await op<Job>("companion.job", { id: refOf(s) }).catch(() => null) : null
  if (job?.waits?.choices.length) return { job, choices: job.waits.choices, question: job.waits.question }
  const { presences } = await op<{ presences: Presence[] }>("companion.knocks", {})
  const presence = presenceOf(presences, s)
  if (presence?.ask) return { presence, job: job ?? undefined, choices: ["Approve", "Decline"], question: presence.ask.what }
  return job || presence ? { presence, job: job ?? undefined, choices: [], question: job?.waits?.question } : null
}

const said = new Map<string, string>()
export const answeredAs = (s: Session) => said.get(s.id)
export const answered = (s: Session, word: string) => { said.set(s.id, word) }

export async function answer(a: Ask, choice: string) {
  if (a.job?.waits?.choices.length) return op("companion.job-answer", { id: a.job.id, choice })
  if (a.presence?.ask) return op("companion.presence-answer", { id: a.presence.id, answer: choice === "Approve" ? "approve" : "deny", what: a.presence.ask.what })
  throw new Error("it asks nothing to answer here")
}

export async function reply(s: Session, a: Ask | null, text: string): Promise<boolean> {
  const kind = kindOf(s), ref = refOf(s)
  if (kind === "chat") return op("claude-code.chat-send", { id: ref, text }).then(() => true)
  const terminal = kind === "terminal" ? ref : a?.job && !a.job.where?.cloud ? a.job.terminal : undefined
  if (!terminal) return false
  return op("terminal.send", { id: terminal, text }).then(() => true)
}

export function openSession(s: Session, split?: "right" | "down") {
  const fallback = () => { if (s.link) void (split ? openInSplit(s.link, split === "down" ? "bottom" : "right") : openTab(s.link)) }
  if (kindOf(s) === "job") return void op("companion.job-open", split ? { id: refOf(s), split } : { id: refOf(s) }).catch(fallback)
  fallback()
}

export const sessionMenu = (s: Session) => menuFor((): MenuItem[] => [
  { label: "Open in new tab", icon: SquareArrowOutUpRight, run: () => openSession(s) },
  ...(isDesktop() ? [{ label: "Open to the right", icon: Columns2, run: () => openSession(s, "right") }, { label: "Open below", icon: Rows2, run: () => openSession(s, "down") }] : []),
])
export const canOpen = (s: Session) => kindOf(s) === "job" || !!s.link
