import type { Target } from "../../../core/desktop/places.ts"
import type { Writer } from "../../../core/vault.ts"
import type { Change } from "./text.ts"

export const KINDS = ["comment", "suggestion", "proposal"] as const
export type Kind = typeof KINDS[number]
export const isKind = (k: unknown): k is Kind => KINDS.some((x) => x === k)

export type Comment = Target & { id: string; kind: Kind; agent: string; t: number
  text?: string; replace?: string; anchor?: string; replies?: Reply[]
  changes?: Change[]; took?: number; left?: number
  writer?: Writer
  by?: "user" | "guest"
  ask?: string
  tint?: string; share?: string
  dismissed?: number
  orphaned?: boolean }
export type Reply = { by: "user" | "agent" | "guest"; text: string; name?: string; t?: number }
export const VERDICTS = ["accept", "reject", "dismiss", "reply"] as const
export type Verdict = typeof VERDICTS[number]
