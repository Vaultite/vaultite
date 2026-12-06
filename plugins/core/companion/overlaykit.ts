import { useSyncExternalStore } from "react"
import { isDesktop, notify, onLayoutChange, op } from "@vaultite"

export const unsent = () => { notify("Couldn't send it: not connected to the server. Try again in a moment", { kind: "error", id: "companion-unsent" }) }

const touch = typeof matchMedia === "function" ? matchMedia("(hover: none) and (pointer: coarse)") : null
const isPhone = () => !isDesktop() || !!touch?.matches
const onPhone = (f: () => void) => { const off = onLayoutChange(f); touch?.addEventListener("change", f); return () => { off(); touch?.removeEventListener("change", f) } }
export const usePhone = () => useSyncExternalStore(onPhone, isPhone)

export const answerAsk = (event: string, v: "approve" | "deny") => (event.startsWith("chat:")
  ? op("claude-code.chat-answer", { id: event.slice(5), allow: v === "approve" }) : op("inbox.answer", { id: event, answer: v }))
export const coarse = matchMedia("(pointer: coarse)")
