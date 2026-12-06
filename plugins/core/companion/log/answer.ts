import { isDesktop, menuFor, op, openInSplit, openTab, type MenuItem } from "@vaultite"
import { Columns2, Rows2, SquareArrowOutUpRight } from "lucide-react"
import * as asking from "./asking.ts"
import type { Session } from "./stream.ts"

export type { Ask, Answered } from "./asking.ts"
export const askOf = (s: Session) => asking.askOf(s, op)
export const answer = (s: Session, a: asking.Ask, choice: string) => asking.answer(s, a, choice, op)
export const reply = (s: Session, a: asking.Ask | null, text: string) => asking.reply(s, a, text, op)

const said = new Map<string, string>()
export const answeredAs = (s: Session) => said.get(s.id)
export const answered = (s: Session, word: string) => { said.set(s.id, word) }

export function openSession(s: Session, split?: "right" | "down") {
  const fallback = () => { if (s.link) void (split ? openInSplit(s.link, split === "down" ? "bottom" : "right") : openTab(s.link)) }
  if (asking.kindOf(s) === "job") return void op("companion.job-open", split ? { id: asking.refOf(s), split } : { id: asking.refOf(s) }).catch(fallback)
  fallback()
}

export const sessionMenu = (s: Session) => menuFor((): MenuItem[] => [
  { label: "Open in new tab", icon: SquareArrowOutUpRight, run: () => openSession(s) },
  ...(isDesktop() ? [{ label: "Open to the right", icon: Columns2, run: () => openSession(s, "right") }, { label: "Open below", icon: Rows2, run: () => openSession(s, "down") }] : []),
])
export const canOpen = (s: Session) => asking.kindOf(s) === "job" || !!s.link
