import type { Entry } from "./chatlog.ts"

const PREVIEW_URL = /https?:\/\/(?:(?:localhost|127\.0\.0\.1|\[::1\]):\d{2,5}|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net(?::\d{2,5})?)(?:\/[^\s<>)"'`]*)?/gi
const TRIM = /[.,;:!?)\]]+$/

function urlsIn(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(PREVIEW_URL)) {
    const clean = m[0].replace(TRIM, "")
    if (clean) out.push(clean)
  }
  return out
}

function entryText(e: Entry): string {
  if (e.k === "text" || e.k === "user" || e.k === "note") return e.text
  if (e.k === "tool") return [e.summary, e.result ?? ""].join("\n")
  return ""
}

const urls = new WeakMap<Entry, string[]>()
const urlsOf = (e: Entry) => { let u = urls.get(e); if (!u) urls.set(e, u = urlsIn(entryText(e))); return u }

export function previewsOf() {
  let was: readonly Entry[] = [], url = "", at = -1
  const latest = (entries: readonly Entry[], from: number, to: number) => {
    for (let i = to - 1; i >= from; i--) { const found = urlsOf(entries[i]); if (found.length) return { at: i, url: found.at(-1)! } }
    return null
  }
  return (entries: readonly Entry[]): string => {
    const n = Math.min(was.length, entries.length)
    let d = 0
    while (d < n && was[d] === entries[d]) d++
    const found = latest(entries, d, entries.length) ?? (at < d ? (at >= 0 ? { at, url } : null) : latest(entries, 0, d))
    was = entries; at = found?.at ?? -1; url = found?.url ?? ""
    return url
  }
}
