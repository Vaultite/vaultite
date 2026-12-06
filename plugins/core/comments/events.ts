import type { IncomingMessage } from "node:http"
import type { Comment, Verdict } from "./types.ts"

export type Answered = { comment: Comment; verdict: Verdict; text?: string; from?: IncomingMessage }
export type Added = { comment: Comment; selection: string; from?: IncomingMessage }
export type Wrote = { comment: Comment; name: string; how: "comment" | "reply" | "suggest" | "propose" | "pending" }
type Handlers = { answered?: (e: Answered) => void; added?: (e: Added) => void; wrote?: (e: Wrote) => void }

const all = new Set<Handlers>()
export const listen = (h: Handlers) => { all.add(h); return () => { all.delete(h) } }
export const emit = {
  answered: (e: Answered) => { for (const h of all) h.answered?.(e) },
  added: (e: Added) => { for (const h of all) h.added?.(e) },
  wrote: (e: Wrote) => { for (const h of all) h.wrote?.(e) },
}
