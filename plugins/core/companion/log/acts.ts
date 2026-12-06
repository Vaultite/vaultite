import { op } from "@vaultite"
import type { Entry } from "@plugins/claude-code/chatlog"
import { type Act, turnsOf } from "../turns"

type Status = { sessions: { name: string; id: string }[]; summoned: { id: string | null } | null }
const READ = 600

let ids: Promise<string[]> | null = null
const sessionIds = () => (ids ??= op<Status>("companion.status").then((r) => [...new Set([...r.sessions.map((s) => s.id), r.summoned?.id ?? ""].filter(Boolean))], () => []))

export async function actsBetween(from: number, to: number): Promise<Act[]> {
  const read = await Promise.all((await sessionIds()).map((id) => op<{ entries: Entry[] }>("claude-code.chat-read", { id, limit: READ }).then((r) => r.entries, () => [])))
  ids = null
  return read.flatMap((entries) => turnsOf(entries).flatMap((t) => t.acts))
    .filter((a) => { const t = Date.parse(a.at); return t >= from - 1000 && t < to && a.k !== "read" && a.k !== "text" })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}
