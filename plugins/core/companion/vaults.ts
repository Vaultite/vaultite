import { nicknameAt } from "../../../core/nickname.ts"
import { vaultName } from "../../../core/vaultname.ts"
import { type Exchange, recapText } from "./conversation.ts"
import { plugin } from "./self.ts"
import { exchangesOf } from "./talkfold.ts"
import { written } from "./talkwriter.ts"

const nicknames = new Map<string, string>()
export async function learnNicknames() {
  await Promise.all(plugin.otherLocalDirs().map(async ({ vault }) => { const n = await nicknameAt(vault); if (n !== null) nicknames.set(vault, n) }))
}
export const elsewhere = () => plugin.otherLocalDirs().map(({ dir, vault }) => ({ dir, vault: vaultName(vault, nicknames.get(vault)) }))

const DAY_MS = 86_400_000
export function talkElsewhere(since: number, t: number): Exchange[] {
  const from = Math.max(since, t - DAY_MS)
  return exchangesOf(written().between(from + 1, t - 1, {}, elsewhere()).filter((e) => e.vault))
}

const RECENT = 300
export function recapAt(t: number, o: { channels?: string[]; budget?: number; onlyHere?: boolean } = {}) {
  const log = written(), sum = log.page({ limit: 1, filter: { kinds: ["summary"], to: t } }).entries
  const said = log.page({ limit: RECENT, filter: { to: t - 1, kinds: ["ask", "reply", "react", "answer"], channels: o.channels }, elsewhere: o.onlyHere ? [] : elsewhere() }).entries
  return recapText([...sum, ...said], t, o.budget)
}
