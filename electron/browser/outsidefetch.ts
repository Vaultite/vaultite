export type Fetch = (url: string, init: RequestInit) => Promise<Response>
export type Guard = { local: (url: string) => boolean; resolve: (host: string) => Promise<string[]> }

const HOPS = 10
const address = (ip: string) => `http://${ip.includes(":") ? `[${ip}]` : ip}/`

export async function insideWhy(url: string, { local, resolve }: Guard): Promise<string> {
  let u: URL
  try { u = new URL(url) } catch { return "not a web address" }
  if (!/^https?:$/.test(u.protocol)) return "not an http(s) address"
  if (local(u.href)) return "an address on this machine or its network"
  const found = await resolve(u.hostname).catch(() => [])
  return found.length && !found.some((ip) => local(address(ip))) ? "" : "a name for an address on this machine or its network"
}

export async function fetchOutside(fetch: Fetch, url: string, init: RequestInit, guard: Guard, refused: (why: string) => Error): Promise<Response> {
  let at = url
  for (let hop = 0; hop <= HOPS; hop++) {
    const why = await insideWhy(at, guard)
    if (why) throw refused(why)
    const r = await fetch(at, { ...init, redirect: "manual" })
    if (r.url && r.url !== at && await insideWhy(r.url, guard)) throw refused("a redirect to an address on this machine or its network")
    const to = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null
    if (!to) return r
    at = new URL(to, at).href
  }
  throw refused("too many redirects")
}

export async function insideForOutside(url: string, guard: Guard) {
  const m = /^(https?|wss?):/i.exec(url)
  return !!m && !!(await insideWhy(url.replace(/^ws/i, "http"), guard))
}
