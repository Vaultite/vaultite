import { z } from "zod"
import type { Session } from "./stream.ts"

export type Params = Record<string, string | number | boolean | undefined>
export type Op = <T>(id: string, params: Params) => Promise<T>
type Presence = { id: string; state?: string; chat?: string; terminal?: string; job?: string; ask?: { what: string; id?: string } }
type Job = { id: string; terminal?: string; where?: { cloud?: boolean }; waits?: { kind: string; question: string; choices: string[] } }
export type Ask = { question: string; choices: string[]; canReply: boolean; presence?: Presence; job?: Job }
export type Answered = { done: true } | { moved: Ask | null }

const MOVED_ON = 409, BACK_MS = 6000, LOOK_MS = 400
const Failed = z.object({ status: z.number() })
const Typed = z.object({ submitted: z.boolean().nullish(), why: z.string().optional() })
export const kindOf = (s: Session) => s.id.slice(0, s.id.indexOf(":"))
export const refOf = (s: Session) => s.id.slice(s.id.indexOf(":") + 1)
const bare = (id?: string) => (id ?? "").split("@")[0]
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function presenceOf(ps: Presence[], s: Session) {
  const kind = kindOf(s), ref = bare(refOf(s))
  return ps.find((p) => (kind === "chat" ? bare(p.chat) === ref : kind === "terminal" ? bare(p.terminal) === ref : kind === "job" && p.job === ref))
}
const localTerminal = (job?: Job) => (job && !job.where?.cloud ? job.terminal : undefined)

export async function askOf(s: Session, op: Op): Promise<Ask | null> {
  const job = kindOf(s) === "job" ? await op<Job>("companion.job", { id: refOf(s) }).catch(() => undefined) : undefined
  if (job?.waits?.choices.length) return { job, question: job.waits.question, choices: job.waits.choices, canReply: job.waits.kind === "permission" && !!localTerminal(job) }
  const presence = presenceOf((await op<{ presences: Presence[] }>("companion.knocks", {})).presences, s)
  if (presence?.ask) return { presence, job, question: presence.ask.what, choices: ["Approve", "Decline"], canReply: kindOf(s) === "chat" || !!presence.terminal }
  return kindOf(s) === "chat" ? { question: "", choices: [], canReply: true } : null
}

export async function answer(s: Session, a: Ask, choice: string, op: Op): Promise<Answered> {
  try {
    if (a.job?.waits?.choices.length) await op("companion.job-answer", { id: a.job.id, choice })
    else if (a.presence?.ask) await op("companion.presence-answer", { id: a.presence.id, answer: choice === "Approve" ? "approve" : "deny", what: a.presence.ask.what })
    else throw new Error("it asks nothing to answer here")
    return { done: true }
  } catch (e) {
    if (Failed.safeParse(e).data?.status === MOVED_ON) return { moved: await askOf(s, op) }
    throw e
  }
}

async function stillWaits(s: Session, job: Job | undefined, op: Op) {
  if (job) return !!(await op<Job>("companion.job", { id: job.id })).waits
  const p = presenceOf((await op<{ presences: Presence[] }>("companion.knocks", {})).presences, s)
  return !!p?.ask || p?.state === "needs you"
}
async function backAtItsPrompt(s: Session, job: Job | undefined, op: Op) {
  for (const until = Date.now() + BACK_MS; Date.now() < until; await sleep(LOOK_MS)) if (!(await stillWaits(s, job, op))) return true
  return false
}

const terminalOf = (a: Ask | null) => (a?.canReply ? a.presence?.terminal ?? localTerminal(a.job) : undefined)
async function typeAtPrompt(terminal: string, text: string, op: Op) {
  const typed = Typed.parse(await op("terminal.send", { id: terminal, text }))
  if (typed.submitted === false) throw new Error(`it didn't take your reply${typed.why ? `: ${typed.why}` : ""}`)
}

export async function reply(s: Session, a: Ask | null, text: string, op: Op): Promise<Answered> {
  if (kindOf(s) === "chat") { await op("claude-code.chat-send", { id: refOf(s), text }); return { done: true } }
  const terminal = terminalOf(a)
  if (!a || !terminal) throw new Error("what it asks is answered in its own terminal")
  const declined = await answer(s, a, a.job?.waits ? "no" : "Decline", op)
  if ("moved" in declined) return declined
  if (!(await backAtItsPrompt(s, a.job?.waits ? a.job : undefined, op))) throw new Error("it still asks something: answer it in its terminal")
  await typeAtPrompt(terminal, text, op)
  return { done: true }
}
