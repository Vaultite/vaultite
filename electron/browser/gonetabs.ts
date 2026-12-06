import { eachPage } from "./engine.ts"
import { scrub } from "./pagesecrets.ts"

const closed = new Map<number, { url: string; at: number }>()
const STARTED = Date.now() - process.uptime() * 1000
let firstId = 0
eachPage((p) => {
  if (!firstId || p.id < firstId) firstId = p.id
  closed.set(p.id, { url: p.wc.getURL() || p.url, at: 0 })
  p.wc.on("did-navigate", (_e, url: string) => closed.set(p.id, { url, at: 0 }))
  p.wc.once("destroyed", () => {
    const was = closed.get(p.id)
    closed.delete(p.id)
    if (was && /^https?:/i.test(was.url)) closed.set(p.id, { url: scrub(was.url), at: Date.now() })
    for (const k of closed.keys()) { if (closed.size <= 500) break; closed.delete(k) }
  })
})
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60_000); return m < 1 ? "just now" : m < 120 ? `${m} min ago` : `${Math.round(m / 60)} h ago` }
export function noTab(id: number) {
  const was = closed.get(id)
  const again = (url: string) => `: open it again with \`vau browser open ${url}\``
  if (was?.at) return new Error(`no tab ${id}: it closed ${ago(was.at)}, at ${was.url}${again(was.url)}`)
  if (Number.isInteger(id) && id > 0 && (!firstId || id < firstId)) return new Error(`no tab ${id}: it ended when the desktop app restarted ${ago(STARTED)} (its pages end with it): open it again with \`vau browser open <its address>\``)
  return new Error(`no tab ${id}: \`vau browser tabs\` lists them`)
}
