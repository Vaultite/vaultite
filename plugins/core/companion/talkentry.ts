import { z } from "zod"

export const CHANNELS = ["voice", "app", "note", "phone", "cli"] as const
export const SESSION_STATES = ["waiting", "starting", "working", "needs you", "ready for review", "done", "failed", "stopped"] as const
export type SessionState = typeof SESSION_STATES[number]
export const ENTRY_KINDS = ["ask", "reply", "react", "answer", "session", "summary"] as const

const PressLineIn = z.looseObject({ t: z.number(), press: z.string(), kind: z.string(), ev: z.string(), ms: z.number().optional().catch(undefined) })
export type PressLine = z.infer<typeof PressLineIn>
export const Presses = z.array(z.unknown()).catch([]).transform((a): PressLine[] => a.flatMap((l) => PressLineIn.safeParse(l).data ?? []))
const Press = z.object({ id: z.string(), steps: z.array(PressLineIn), cost: z.number().optional() })
const KeptDrawingIn = z.object({ id: z.string(), title: z.string(), marks: z.number() })
export type KeptDrawing = z.infer<typeof KeptDrawingIn>

const clip = (n: number) => z.string().transform((s) => s.slice(0, n))
export const Link = z.object({ kind: z.enum(["thread", "note", "session", "url"]), to: clip(2000), line: z.number().optional() })
export type Link = z.infer<typeof Link>

const base = { id: z.string().min(1).max(300), t: z.number(), machine: clip(100).optional(), vault: z.string().optional(), link: Link.optional() }
const text = clip(20_000)

export const SaidEntry = z.object({ ...base, kind: z.enum(["ask", "reply", "react"]), channel: clip(60).pipe(z.string().min(1)), text,
  how: z.enum(["point", "shown", "edit", "accept", "reject", "dismiss"]).optional(), where: clip(400).optional(),
  seq: z.number().optional(), summoned: z.boolean().optional(), shot: z.string().optional(),
  edit: z.object({ added: z.number(), removed: z.number() }).optional(),
  press: Press.optional() })
export const AnswerEntry = z.object({ ...base, kind: z.literal("answer"), re: z.string(), channel: clip(60).optional(),
  said: z.array(text).optional(), did: z.array(clip(2400)).optional(), results: z.array(text).optional(), drawings: z.array(KeptDrawingIn).optional(),
  word: z.number().optional(), total: z.number().optional(), withdrawn: z.boolean().optional() })
export const SessionEntry = z.object({ ...base, kind: z.literal("session"), session: z.string().min(1).max(200), state: z.enum(SESSION_STATES),
  title: clip(300), where: clip(200), by: z.enum(["companion", "user", "agent"]), agent: clip(60).optional(),
  started: z.number(), text: clip(2000).optional(), why: clip(400).optional() })
export const SummaryEntry = z.object({ ...base, kind: z.literal("summary"), text, from: z.number(), to: z.number() })
export const Entry = z.discriminatedUnion("kind", [SaidEntry, AnswerEntry, SessionEntry, SummaryEntry])
export type SaidEntry = z.infer<typeof SaidEntry>
export type AnswerEntry = z.infer<typeof AnswerEntry>
export type SessionEntry = z.infer<typeof SessionEntry>
export type SummaryEntry = z.infer<typeof SummaryEntry>
export type Entry = z.infer<typeof Entry>

export const TalkPage = z.object({ entries: z.array(Entry), before: z.string().nullable() })
export type TalkPage = z.infer<typeof TalkPage>
export const TalkNews = z.object({ t: z.literal("talk"), entries: z.array(Entry) })

export const SessionSeen = z.object({ session: z.string().min(1).max(200), state: z.enum(SESSION_STATES), title: z.string().catch(""), where: z.string().optional(),
  by: z.enum(["companion", "user", "agent"]), agent: z.string().optional(), parent: z.string().optional(), text: z.string().optional(), why: z.string().optional(),
  link: z.string().optional(), started: z.number().optional() })
export type SessionSeen = z.infer<typeof SessionSeen>
