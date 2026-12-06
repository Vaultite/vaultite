// Only the owner may reach this machine's shell or screen: from loopback with no proxy headers, or through Tailscale Serve
// whose Tailscale-User-Login (Serve strips client-sent ones; loopback required so none is forged) is the owner's.
import { execFile } from "node:child_process"
import dns from "node:dns"
import fs from "node:fs"
import type { IncomingMessage } from "node:http"
import os from "node:os"

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"])
const PROXY_HEADERS = ["x-forwarded-for", "x-forwarded-host", "forwarded", "x-real-ip"]

const TAILSCALE = ["/usr/local/bin/tailscale", "/opt/homebrew/bin/tailscale", "/usr/bin/tailscale",
  "/Applications/Tailscale.app/Contents/MacOS/Tailscale"].find((p) => fs.existsSync(p)) ?? "tailscale"

let status: Promise<{ Self?: { UserID?: unknown; DNSName?: unknown; CertDomains?: unknown[] }; User?: Record<string, { LoginName?: unknown }> } | null> | null = null
function tailscale() {
  status ??= new Promise((resolve) => {
    execFile(TAILSCALE, ["status", "--json"], { timeout: 10000, maxBuffer: 16 << 20 }, (err, stdout) => {
      let st = null
      try { st = err ? null : JSON.parse(stdout) } catch { /* not running */ }
      if (!st?.Self) setTimeout(() => { status = null }, 60_000)
      resolve(st?.Self ? st : null)
    })
  })
  return status
}

export function setTailscaleStatus(st: Awaited<NonNullable<typeof status>> | null) { status = st ? Promise.resolve(st) : null }

/** An address on the tailnet (a .ts.net name, a 100.64/10 or fd7a:115c:a1e0:: address) or this machine's loopback: one a
 *  vault file or a caller names, so never a host its writer picks. */
export function onTailnet(url: string) {
  const h = tailnetHost(url)
  if (h === null) return false
  if (!h.endsWith(".ts.net")) return tailnetAddress(h)
  void namedOffTailnet(h)
  return !onFunnel.has(h)
}

function tailnetHost(url: string) {
  try { const u = new URL(url); return !/^https?:$/.test(u.protocol) || u.username || u.password ? null : u.hostname.toLowerCase().replace(/^\[|\]$/g, "") } catch { return null }
}
function tailnetAddress(h: string) {
  const v4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h)
  if (v4) return v4[1] === "127" || (v4[1] === "100" && Number(v4[2]) >= 64 && Number(v4[2]) <= 127)
  return h.endsWith(".ts.net") || h === "localhost" || h === "::1" || h.startsWith("fd7a:115c:a1e0:")
}

type Resolve = (host: string) => Promise<string[]>
const system: Resolve = async (host) => (await dns.promises.lookup(host, { all: true })).map((a) => a.address)
let resolve = system
export function setTailnetResolve(to: Resolve | null) { resolve = to ?? system; asked.clear(); onFunnel.clear() }

const RECHECK_MS = 60_000
const asked = new Map<string, Promise<boolean>>(), onFunnel = new Set<string>()
function namedOffTailnet(h: string) {
  let is = asked.get(h)
  if (is) return is
  is = resolve(h).then((found) => found.length > 0 && !found.some((a) => tailnetAddress(a.toLowerCase())), () => false)
  asked.set(h, is)
  void is.then((off) => {
    if (off) onFunnel.add(h); else onFunnel.delete(h)
    setTimeout(() => asked.delete(h), RECHECK_MS).unref()
  })
  return is
}

export async function reachedOnTailnet(url: string) {
  const h = tailnetHost(url)
  if (h === null || !onTailnet(url)) return false
  return !h.endsWith(".ts.net") || !(await namedOffTailnet(h))
}

async function ownerLogin(): Promise<string> {
  const st = await tailscale()
  return String(st?.User?.[String(st.Self?.UserID)]?.LoginName ?? "").toLowerCase()
}

/** This machine's names on the tailnet ("m1.tail1234.ts.net", "m1"), lowercase: what Tailscale Serve asks for. */
export async function tailnetNames(): Promise<string[]> {
  const self = (await tailscale())?.Self ?? {}
  const out = [self.DNSName, ...(self.CertDomains ?? [])].filter((n): n is string => typeof n === "string" && !!n).map((n) => n.toLowerCase().replace(/\.$/, ""))
  return [...new Set([...out, ...out.map((n) => n.split(".")[0])])]
}

/** Where Tailscale Serve serves this machine's `port` over https ("https://m1.tail1234.ts.net:8447"), or "" when it
 *  doesn't (a phone's Safari reaches it there: passkeys need https). */
export function servedAt(port: number): Promise<string> {
  const ours = new RegExp(`^https?://(127\\.0\\.0\\.1|localhost|\\[::1\\]):${port}/?$`)
  return new Promise((resolve) => execFile(TAILSCALE, ["serve", "status", "--json"], { timeout: 10000, maxBuffer: 4 << 20 }, (err, stdout) => {
    try {
      const web = (err ? {} : JSON.parse(stdout).Web ?? {}) as Record<string, { Handlers?: Record<string, { Proxy?: string }> }>
      const hit = Object.entries(web).find(([, w]) => ours.test(w.Handlers?.["/"]?.Proxy ?? ""))
      resolve(hit ? `https://${hit[0].replace(/:443$/, "")}` : "")
    } catch { resolve("") }
  }))
}

export const hostName = (host: unknown) => String(host ?? "").toLowerCase().replace(/:\d+$/, "").replace(/^\[|\]$/g, "")

/** The host of the request's Origin header: "" when it has none or it isn't a URL ("null": a sandboxed frame). */
export function originHost(req: IncomingMessage) {
  try { return new URL(String(req.headers.origin ?? "")).host.toLowerCase() } catch { return "" }
}

/** Asked from another machine, or through a proxy (Tailscale Serve connects from loopback too, but says so). */
export function overNetwork(req: IncomingMessage) {
  const h = req.headers
  return !LOOPBACK.has(req.socket.remoteAddress ?? "") || PROXY_HEADERS.some((k) => k in h) || Object.keys(h).some((k) => k.startsWith("tailscale-"))
}

const localName = (name: string) => name === "localhost" || name.endsWith(".localhost") || LOOPBACK.has(name) || name === os.hostname().toLowerCase()

export const fromThisMachine = (req: IncomingMessage) =>
  !overNetwork(req) && localName(hostName(req.headers.host)) && originHost(req) === String(req.headers.host ?? "").toLowerCase()

/** `tailnet`: this machine's tailnet names (tailnetNames), the Host a login through Tailscale Serve comes with. */
export type Access = { allowRemote?: boolean; allowUsers?: string[]; owner: string; tailnet?: string[] }

/** Requests from apps on the internet (MCP's public listener): never the owner, whatever their headers say. */
const internet = new WeakSet<IncomingMessage>()
export const fromInternet = (req: IncomingMessage) => { internet.add(req) }
/** Set by Connect (plugins/core/mcp/connect.ts) on what it hands the app while the owner's tools are off over it. */
export const CONNECT_HEADER = "x-vaultite-connect"

const OWNER_PATHS = /^\/api\/(terminals?|dispatch|screens|herdr|bundles|machines|schedule|vaults|ui|file\/open|vaultite-cloud\/export|web-viewer\/(tabs|live))(\/|$)/
const OWNER_OPS = /^(plugin|bundle|terminal|dispatch|screens|herdr|schedule|machines|vault-plugin|vaultite-cloud|settings|kept)\.|^ui\.command$/
export const ownerOp = (id: string) => OWNER_OPS.test(id)

export function ownerPathRefusal(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean).map((x) => { try { return decodeURIComponent(x) } catch { return x } })
  if (OWNER_PATHS.test(`/${parts.join("/")}`)) return "this only answers on this Mac (turn on owner tools over Connect in Connections)"
  if (parts[0] === "api" && parts[1] === "ops" && OWNER_OPS.test(parts[2] ?? "")) return "this only runs on this Mac (turn on owner tools over Connect in Connections)"
  return ""
}

/** Set by a machine passing a request on (Machines) for someone who isn't its owner: it only takes rights away. */
export const GUEST_HEADER = "x-vaultite-guest"

/** Why this request may not have what `what` ("the terminal") hands out, or "" when it may. */
export function refusal(req: IncomingMessage, { allowRemote, allowUsers, owner, tailnet = [] }: Access, what = "this"): string {
  if (internet.has(req)) return `${what} only answers this machine's owner, not an app on the internet`
  if (CONNECT_HEADER in req.headers) return `${what} is off over Vaultite Connect (turn on owner tools in Connections on this Mac)`
  if (GUEST_HEADER in req.headers) return `${what} only answers its machine's owner, not someone asking through another machine`
  const h = req.headers
  if (h.origin !== undefined && originHost(req) !== String(h.host ?? "").toLowerCase()) return "the page asking isn't this app"
  if (allowRemote) return ""
  const local = LOOPBACK.has(req.socket.remoteAddress ?? "")
  const login = h["tailscale-user-login"]
  if (typeof login === "string" && login) {
    // Through Tailscale Serve (it runs on this machine, so it connects from loopback, for its own name): another proxy
    // on loopback (a tunnel, a reverse proxy for VAULTITE_HOSTS) passes on what its client sent.
    const who = login.toLowerCase()
    const users = (allowUsers ?? []).map((u) => String(u).toLowerCase())
    if (local && tailnet.includes(hostName(h.host)) && ((owner && who === owner) || users.includes(who))) return ""
    return `${what} only answers this machine's owner on the tailnet, not ${login} (add them to allowUsers in its settings)`
  }
  if (PROXY_HEADERS.some((k) => k in h) || Object.keys(h).some((k) => k.startsWith("tailscale-"))) {
    return `${what} only answers this machine, or its owner through Tailscale Serve (this came through another proxy, a tagged device or Funnel)`
  }
  if (!local) return `${what} only answers this machine`
  const name = hostName(h.host)
  return localName(name) ? "" : `${what} doesn't answer for ${name || "no host"}`
}

export async function ownerRefusal(req: IncomingMessage, access: Omit<Access, "owner">, what = "this") {
  const needs = typeof req.headers["tailscale-user-login"] === "string" && !access.allowRemote
  return refusal(req, { ...access, owner: needs ? await ownerLogin() : "", tailnet: needs ? await tailnetNames() : [] }, what)
}
