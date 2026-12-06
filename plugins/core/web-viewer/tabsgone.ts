import { z } from "zod"

const lastAt = new Map<number, string>()
const TABS = z.array(z.object({ tab: z.number(), url: z.string().regex(/^https?:/i) }).nullable().catch(null))
export function heard<T>(r: T, at = lastAt): T {
  for (const t of TABS.parse(Array.isArray(r) ? r : [r])) {
    if (!t) continue
    at.delete(t.tab)
    at.set(t.tab, t.url)
  }
  for (const k of at.keys()) { if (at.size <= 500) break; at.delete(k) }
  return r
}
export const goneTab = (why: string, at = lastAt) => why.replace(/^(no tab (\d+): .*)`vau browser open <its address>`/,
  (said, head: string, n: string) => { const url = at.get(Number(n)); return url ? `${head}\`vau browser open ${url}\`` : said })
