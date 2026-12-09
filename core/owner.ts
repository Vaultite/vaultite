// Only the owner may reach this machine's shell or screen: from loopback with no proxy headers, or through Tailscale Serve
// whose Tailscale-User-Login (Serve strips client-sent ones; loopback required so none is forged) is the owner's.
import { execFile } from "node:child_process"
import fs from "node:fs"
import type { IncomingMessage } from "node:http"
import os from "node:os"
import { hasToken, signin, type Signin, signinPeer, TOKEN_HEADER } from "./signinproxy.ts"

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
  let h: string
  try { const u = new URL(url); if (!/^https?:$/.test(u.protocol) || u.username || u.password) return false; h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "") } catch { return false }
  const v4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h)
  if (v4) return v4[1] === "127" || (v4[1] === "100" && Number(v4[2]) >= 64 && Number(v4[2]) <= 127)
  return h.endsWith(".ts.net") || h === "localhost" || h === "::1" || h.startsWith("fd7a:115c:a1e0:")
}

export const trustedPeer = (url: string) => onTailnet(url) || signinPeer(url)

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
export type Access = { allowRemote?: boolean; allowUsers?: string[]; owner: string; tailnet?: string[]; signin?: Signin; peers?: boolean }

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
export function refusal(req: IncomingMessage, access: Access, what = "this"): string {
  const marked = markRefusal(req, what)
  if (marked || access.allowRemote) return marked
  const h = req.headers, local = LOOPBACK.has(req.socket.remoteAddress ?? ""), proxy = access.signin
  const login = oneValue(h["tailscale-user-login"])
  if (login) return servedLogin(login, hostName(h.host), local, access, what)
  if (proxy?.host && hostName(h.host) === proxy.host) return signedIn(req, proxy, local, access, what)
  if (PROXY_HEADERS.some((k) => k in h) || Object.keys(h).some((k) => k.startsWith("tailscale-"))) {
    return `${what} only answers this machine, or its owner through Tailscale Serve (this came through another proxy, a tagged device or Funnel)`
  }
  if (!local) return `${what} only answers this machine`
  const name = hostName(h.host)
  return localName(name) ? "" : `${what} doesn't answer for ${name || "no host"}`
}

function markRefusal(req: IncomingMessage, what: string) {
  if (internet.has(req)) return `${what} only answers this machine's owner, not an app on the internet`
  if (CONNECT_HEADER in req.headers) return `${what} is off over Vaultite Connect (turn on owner tools in Connections on this Mac)`
  if (GUEST_HEADER in req.headers) return `${what} only answers its machine's owner, not someone asking through another machine`
  if (req.headers.origin !== undefined && originHost(req) !== String(req.headers.host ?? "").toLowerCase()) return "the page asking isn't this app"
  return ""
}

const oneValue = (v: string | string[] | undefined) => (Array.isArray(v) ? "" : v ?? "")
const listedUser = (who: string, users: string[] = []) => users.some((u) => String(u).toLowerCase() === who)

function servedLogin(login: string, host: string, local: boolean, { allowUsers, owner, tailnet = [] }: Access, what: string) {
  // Through Tailscale Serve (it runs on this machine, so it connects from loopback, for its own name): another proxy
  // on loopback (a tunnel, a reverse proxy for VAULTITE_HOSTS) passes on what its client sent.
  const who = login.toLowerCase()
  if (local && tailnet.includes(host) && ((owner && who === owner) || listedUser(who, allowUsers))) return ""
  return `${what} only answers this machine's owner on the tailnet, not ${login} (add them to allowUsers in its settings)`
}

function signedIn(req: IncomingMessage, proxy: Signin, local: boolean, { allowUsers, peers }: Access, what: string) {
  if (!local) return `${what} only answers its owner through the sign-in proxy on this machine, not from another one`
  const said = oneValue(req.headers[proxy.header])
  if (said) {
    const who = said.trim().toLowerCase()
    if (who === proxy.owner || listedUser(who, allowUsers)) return ""
    return `${what} only answers this machine's owner through ${proxy.host}, not ${said} (add them to allowUsers in its settings)`
  }
  if (peers && hasToken(req.headers[TOKEN_HEADER], proxy.tokens)) return ""
  return `${what} only answers this machine's owner, signed in through ${proxy.host}`
}

export async function ownerRefusal(req: IncomingMessage, access: Omit<Access, "owner" | "signin">, what = "this") {
  const needs = typeof req.headers["tailscale-user-login"] === "string" && !access.allowRemote
  return refusal(req, { ...access, owner: needs ? await ownerLogin() : "", tailnet: needs ? await tailnetNames() : [], signin: signin() }, what)
}

export const signinHeader = (header: string) => { const h = signin().header; return !!h && header.toLowerCase() === h }

export const signinHost = () => signin().host
