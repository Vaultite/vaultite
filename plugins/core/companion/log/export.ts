import { dateText, notify, notifyError, numberText, op, saveFile } from "@vaultite"
import { getState } from "../live"
import type { Entry } from "../talkentry.ts"
import { hereNow } from "./data"
import { type Now, streamOf } from "./stream.ts"
import { asMarkdown } from "./words"

type Read = { entries: Entry[]; before: string | null; sessions: Now }
const PAGE = 5000, MAX_PAGES = 40

const label = (day: string) => dateText(new Date(`${day}T12:00`), { weekday: "long", month: "long", day: "numeric", year: "numeric" })
const time = (t: number) => dateText(t, { hour: "numeric", minute: "2-digit" })

async function pages(): Promise<{ all: Entry[]; sessions: Now; cut: boolean }> {
  const all: Entry[] = [], sessions: Now = {}
  let before: string | null = null
  for (let i = 0; i < MAX_PAGES; i++) {
    const params: { limit: number; before?: string } = { limit: PAGE }
    if (before) params.before = before
    const r: Read = await op<Read>("companion.log", params)
    all.unshift(...r.entries.filter((e) => !e.vault))
    for (const [k, v] of Object.entries(r.sessions)) if (!(k in sessions)) sessions[k] = v
    before = r.before
    if (!before) return { all, sessions, cut: false }
  }
  return { all, sessions, cut: true }
}

export async function exportLog() {
  try {
    const { all, sessions, cut } = await pages()
    if (!all.length) return notify("Nothing in the log yet")
    const name = getState().name, text = asMarkdown(streamOf(all, sessions, { show: "all" }), { name, label, time, here: hereNow() })
    const url = URL.createObjectURL(new Blob([`# ${name}'s log\n\n${text}`], { type: "text/markdown" }))
    saveFile(url, `${name} log.md`)
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    if (cut) notify(`Exported the latest ${numberText(PAGE * MAX_PAGES)} entries of the log`)
  } catch (e) { notifyError(e, "Couldn't export the log") }
}
