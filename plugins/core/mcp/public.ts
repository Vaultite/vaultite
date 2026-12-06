import crypto from "node:crypto"
import fs from "node:fs"
import http, { type IncomingMessage, type ServerResponse } from "node:http"
import path from "node:path"
import { z } from "zod"
import type { OpEntry } from "../../../core/contracts/ops.ts"
import { whoOf } from "../../../core/ops.ts"
import { agentLines, APP_VERSION, fromInternet, landing, logger, OpError, type Plugin, type Who } from "../../../core/plugins.ts"
import { ARCHIVE_DIR } from "../../../core/fileprops.ts"
import { disclosed, disclosuresOf } from "../../../core/pluginmeta.ts"
import { portOf } from "../../../core/listening.ts"
import { hashed } from "../../../core/rules.ts"
import { agentName } from "../../../core/agents.ts"
import { blockedHost, localUrl } from "../../../core/web.ts"
import { byUser } from "../../../core/writegate.ts"
import { appsFrom } from "./apps.ts"
import { toolsOf } from "./catalog.ts"
import { type ConnectOptions, MCP_PATHS, serveApp, SIGNED_HEADER, upgradeApp, verifyConnect } from "./connect.ts"
import { handleBody, initializes, instructionsOf, type Session, ToolError } from "./protocol.ts"
const log = logger("mcp")

const GATED: Record<string, string> = {
  "plugin.enable": "turn on a plugin (a vault plugin runs code on this machine)",
  "plugin.disable": "turn off a plugin",
  "plugin.allow": "let a vault plugin run code on this machine",
  "plugin.grant": "let a plugin write in your vault on its own, where its manifest says",
  "plugin.install": "install a plugin from a repository",
  "plugin.update": "update installed plugins",
  "plugin.uninstall": "remove a plugin",
  "bundle.apply": "apply a bundle (it turns plugins on and off)",
  "bundle.import": "import a bundle",
  "bundle.restore": "restore the setup from before a bundle (it turns plugins on and off)",
  "settings.set": "change the app's settings",
  "ai.set": "turn Use AI on or off (off, every plugin for AI is off)",
  "ui.command": "run a command in your window",
}
const GATED_IN_MOVED_PLUGINS = new Map([["dispatch.run", { plugin: "dispatch", says: "start a coding agent on your machine with a file" }]])
const askedFirst = (id: string): string | undefined => GATED[id] ?? GATED_IN_MOVED_PLUGINS.get(id)?.says

export function gatedProblems(ops: ReadonlySet<string>, moved: Readonly<Record<string, string>>, definedThere: (plugin: string, id: string) => boolean = () => true): string[] {
  const at = "plugins/core/mcp/public.ts"
  return [
    ...Object.keys(GATED).flatMap((id) => (ops.has(id) ? [] : [`${at}: GATED names '${id}', which is no operation of the app's (one a plugin in Vaultite/plugins defines goes in GATED_IN_MOVED_PLUGINS)`])),
    ...[...GATED_IN_MOVED_PLUGINS].flatMap(([id, { plugin }]) => (ops.has(id) ? [`${at}: GATED_IN_MOVED_PLUGINS names '${id}', an operation of the app's: it goes in GATED`]
      : !moved[plugin] || !id.startsWith(`${plugin}.`) ? [`${at}: GATED_IN_MOVED_PLUGINS names '${id}', but '${plugin}' isn't a plugin moved to Vaultite/plugins with it (core/migrations.ts MOVED)`]
      : definedThere(plugin, id) ? [] : [`${at}: GATED_IN_MOVED_PLUGINS names '${id}', which Vaultite/plugins' ${plugin} no longer defines`])),
  ]
}
const APP_FILES = /^\.vaultite(\/|$)/i
const asPath = (v: string) => v.replaceAll("\\", "/").trim().split("/").filter((x) => x !== "" && x !== ".").join("/")
const hiddenPath = (v: string) => {
  if (/[\r\n]/.test(v.trim())) return false
  const parts = asPath(v).split("/")
  return parts.some((p, i) => p.startsWith(".") && !p.startsWith("..") && p.length > 1 && p.toLowerCase() !== ARCHIVE_DIR && !(i === 0 && p === ".trash")
    && (i < parts.length - 1 || !/\s/.test(p)))
}
const stringsIn = (v: unknown, depth = 0): string[] => typeof v === "string" ? [v]
  : !v || typeof v !== "object" || depth > 5 ? [] : Object.entries(v).flatMap(([k, x]) => [...(Array.isArray(v) ? [] : [k]), ...stringsIn(x, depth + 1)])

export function accessRefusal(app: string, access: Access | undefined, entry: OpEntry | null, name: string): string {
  if (access !== "read" || entry?.kind === "read") return ""
  if (!entry) return `No operation '${name}'. Call ops for the list.`
  return `${app} has read-only access to this vault: the user can change it in Connections.`
}

export function gateOf(id: string, kind: OpEntry["kind"], params: Record<string, unknown>, code: (p: string) => boolean = () => false,
  lands: (p: string) => string | null | undefined = () => undefined): string {
  if (id === "dispatch.run" && params.allow === true) return "run a shell command a setting names, on your machine"
  if (id === "plugin.allow" && params.edits === true) return "let a vault plugin run code on this machine, and its later edits without asking"
  const asked = askedFirst(id)
  if (asked) return asked
  const app = kind !== "read" && stringsIn(params).map(asPath).find((v) => APP_FILES.test(v) && !code(v))
  if (app) return `write ${app} (the app's settings and plugins)`
  const hidden = kind !== "read" && stringsIn(params).find((v) => hiddenPath(v) && !APP_FILES.test(asPath(v)))
  if (hidden) return `write ${asPath(hidden)}, a hidden file (agents' and apps' settings, which can run code, live in them)`
  for (const v of kind === "read" ? [] : stringsIn(params).filter((x) => x.length < 1000 && !/[\r\n]/.test(x.trim())).map(asPath)) {
    const to = v ? lands(v) : undefined
    if (to === null) return `write ${v}, a link to somewhere outside the vault`
    if (to !== undefined && (APP_FILES.test(to) ? !code(to) : hiddenPath(to))) return `write ${v}, a link to ${to} (settings and hidden files can run code)`
  }
  if (id === "clipper.save" && typeof params.url === "string") {
    let host = ""
    try { host = new URL(params.url).hostname } catch {}
    if (host && blockedHost(host)) return `fetch ${host}, an address on this machine's network`
  }
  const page = id === "web-viewer.open" ? params.url : id === "web-viewer.navigate" ? params.to : undefined
  if (typeof page === "string" && /^https?:/i.test(page.trim()) && localUrl(page.trim())) return `open ${page.trim()}, an address on this machine's network, in your browser`
  return ""
}

const UPLOAD_TTL = 15 * 60_000
const BODY_MAX = 4 << 20
class TooBig extends Error {}
const WAITING_MAX = 50, WAITING_MAX_EACH = 5
export const tooManyWaiting = (signIns: { from: string; done?: unknown }[], from: string) =>
  signIns.length > WAITING_MAX || signIns.filter((s) => !s.done && s.from === from).length >= WAITING_MAX_EACH
const RESULT = z.record(z.string(), z.unknown()).catch({})
const REDIRECT_HOSTS = ["claude.ai", "claude.com", "chatgpt.com", "openai.com", "cursor.com", "agent.meta.ai"]
const ACCESS_TTL = 3600, REFRESH_TTL = 30 * 86400, SIGN_IN_TTL = 10 * 60, CODE_TTL = 120
const SLOW = 15, FAILED_TTL = 10 * 60
const CODE_CHARS = "BCDFGHJKMNPQRSTVWXZ23456789"

type Settings = { url: string; port: number; redirectHosts: string[]; tools: string[] | null; withhold: string[]; approvalWait: number }
const Access = z.enum(["read", "write"])
export type Access = z.infer<typeof Access>
const Grant = z.looseObject({ name: z.string(), client: z.string(), created: z.string(), used: z.string().optional(), access: Access.optional(), refresh: z.string(),
  prev: z.string().optional(), prevUntil: z.number().optional() })
type Grant = z.infer<typeof Grant>
const Stored = z.looseObject({
  public: z.record(z.string(), z.unknown()).optional().catch(undefined),
  key: z.string().optional().catch(undefined),
  grants: z.record(z.string(), z.unknown())
    .transform((gs) => Object.fromEntries(Object.entries(gs).flatMap(([id, g]) => { const r = Grant.safeParse(g); return r.success ? [[id, r.data]] : [] }))).optional().catch(undefined),
}).catch({})
type Stored = z.infer<typeof Stored>
const PluginRows = z.array(z.looseObject({ id: z.string(), name: z.string(), tier: z.string(), edits: z.boolean().optional() }))
const Checked = z.array(z.looseObject({ id: z.string(), name: z.string().optional(), description: z.string().optional(),
  approval: z.looseObject({ state: z.string(), changed: z.array(z.string()) }).nullish() }))
type App = { name: string; redirects: string[] }
type SignIn = { id: string; code: string; app: App; clientId: string; redirect: string; state: string | null; challenge: string; started: number; from: string; base: string; done?: string; auth?: string }
type AuthCode = { clientId: string; app: App; redirect: string; challenge: string; until: number; approved: number; back?: number }
type Failed = { name: string; why: string; until: number }

const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url")
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("base64url")
const now = () => Math.floor(Date.now() / 1000)
const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))

export const RELAY_HEADER = "x-vaultite-relay"
export const RELAYED = crypto.randomBytes(24).toString("base64url"), RELAYED_GUEST = crypto.randomBytes(24).toString("base64url")

export class PublicMcp {
  plugin: Plugin
  settings: Settings
  server: http.Server | null = null
  signIns = new Map<string, SignIn>()
  codes = new Map<string, AuthCode>()
  failed: Failed[] = []
  sessions = new Map<string, Session>()
  hits = new Map<string, { n: number; until: number }>()
  viaRelay = new WeakSet<IncomingMessage>()
  guests = new WeakSet<IncomingMessage>()
  uploads = new Map<string, { pending: Record<string, unknown>; who: Who; until: number }>()
  bases = new WeakMap<Who, string>()
  lastNotice = 0
  cloudUrl: () => string | null = () => null
  appUrl: () => string | null = () => null
  connect: { key: () => string | null; handle: () => string | null; ownerTools: () => boolean } = { key: () => null, handle: () => null, ownerTools: () => false }
  ready: Promise<number>
  private listening!: (port: number) => void

  constructor(plugin: Plugin, settings: Settings) {
    this.plugin = plugin
    this.settings = settings
    this.ready = new Promise((r) => { this.listening = r })
  }

  static settingsOf(plugin: Plugin): Settings | null {
    const p = PublicMcp.stored(plugin)
    if (!p?.url) return null
    return {
      url: String(p.url).replace(/\/+$/, ""), port: Number(p.port) || 8796,
      redirectHosts: Array.isArray(p.redirectHosts) ? p.redirectHosts.map(String) : REDIRECT_HOSTS,
      ...PublicMcp.limitsOf(p),
      approvalWait: Math.min(Math.max(Number(p.approvalWait) || 45, 1), 90),
    }
  }

  static cloudOnly(plugin?: Plugin): Settings {
    return { url: "", port: 0, redirectHosts: REDIRECT_HOSTS, ...PublicMcp.limitsOf(plugin && PublicMcp.stored(plugin)), approvalWait: 45 }
  }

  static stored(plugin: Plugin) {
    return Stored.parse(plugin.secrets().mcp).public
  }

  static limitsOf(p: Record<string, unknown> | undefined): Pick<Settings, "tools" | "withhold"> {
    return { tools: Array.isArray(p?.tools) ? p.tools.map(String) : null, withhold: Array.isArray(p?.withhold) ? p.withhold.map(String) : [] }
  }

  start() {
    this.server = http.createServer((req, res) => {
      byUser(() => this.handle(req, res)).catch((e) => {
        log.error("public: a request failed", e)
        if (!res.headersSent) this.json(res, 500, { error: "server_error" })
        else res.end()
      })
    })
    const server = this.server
    let wait = 2000
    server.on("error", (e) => {
      if (wait === 2000) log.error("public: can't listen", undefined, { at: `127.0.0.1:${this.settings.port}`, error: e.message })
      setTimeout(() => { if (this.server === server && !server.listening) server.listen(this.settings.port, "127.0.0.1") }, wait)
      wait = Math.min(wait * 2, 60_000)
    })
    server.on("listening", () => this.listening(portOf(server)))
    server.on("upgrade", (req: IncomingMessage, socket, head: Buffer) => {
      socket.on("error", () => socket.destroy())
      void (async () => {
        if (this.guestOf(req)) {
          if (!(await this.plugin.ask("share:upgrade", false, req, socket, head))) socket.end("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
          return
        }
        if (await this.plugin.ask("machines:upgrade", false, req, socket, head)) return
        if (!same(String(req.headers[RELAY_HEADER] ?? ""), RELAYED) && await this.plugin.ask("share:upgrade", false, req, socket, head)) return
        if (new URL(req.url ?? "/", "http://localhost").pathname.startsWith("/machines/dial/")) return socket.end("HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
        const signed = this.signedOwner(req)
        if (signed !== true) return socket.end(`HTTP/1.1 ${signed ? 401 : 404} ${signed ? "Unauthorized" : "Not Found"}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`)
        upgradeApp(req, socket, head, this.connectOptions())
      })().catch(() => socket.destroy())
    })
    server.listen(this.settings.port, "127.0.0.1")
  }

  stop() {
    this.server?.close()
    this.server = null
  }


  stored(): Stored {
    return Stored.parse(this.plugin.secrets().mcp)
  }

  save(fn: (s: Stored) => void) {
    const s = structuredClone(this.stored())
    fn(s)
    this.plugin.saveSecrets(s)
  }

  key(): string {
    let k = this.stored().key
    if (!k) {
      k = crypto.randomBytes(32).toString("base64url")
      const made = k
      this.save((s) => { s.key = made })
    }
    return k
  }

  sign(s: string) {
    return crypto.createHmac("sha256", this.key()).update(s).digest("base64url")
  }

  token(kind: string, data: object) {
    const body = b64u(JSON.stringify({ k: kind, ...data }))
    return `${body}.${this.sign(body)}`
  }

  unsign<T>(kind: string, t: string, claims: z.ZodType<T>): T | null {
    const [body, sig] = t.split(".")
    if (!body || !sig || !same(sig, this.sign(body))) return null
    try {
      const d = JSON.parse(Buffer.from(body, "base64url").toString())
      return d?.k === kind ? claims.safeParse(d).data ?? null : null
    } catch { return null }
  }

  grants(): Record<string, Grant> {
    return this.stored().grants ?? {}
  }

  list() {
    return Object.entries(this.grants()).map(([id, g]) => {
      const who = whoOf("mcp", g.name)
      return { id, name: g.name, created: g.created, used: g.used ?? null, access: g.access ?? "write", actor: (who.agent && agentName(who.agent)) ?? who.agent ?? "An MCP client" }
    })
  }

  update(id: string, change: { name?: string; access?: Access }) {
    if (!this.grants()[id]) return false
    this.save((s) => {
      const g = s.grants![id]
      if (change.name) g.name = change.name.slice(0, 80)
      if (change.access === "read") g.access = "read"
      else if (change.access === "write") delete g.access
    })
    return true
  }

  disconnect(id: string) {
    if (!this.grants()[id]) return false
    this.save((s) => { delete s.grants![id] })
    return true
  }

  approve(code: string, as?: string) {
    const c = code.toUpperCase().replace(/[^A-Z0-9]/g, "")
    this.prune()
    const s = [...this.signIns.values()].find((x) => !x.done && x.code === c)
    if (!s) return null
    const authCode = crypto.randomBytes(24).toString("base64url")
    if (as) s.app = { ...s.app, name: as.slice(0, 80) }
    this.codes.set(authCode, { clientId: s.clientId, app: s.app, redirect: s.redirect, challenge: s.challenge, until: now() + CODE_TTL, approved: now() })
    s.auth = authCode
    const to = new URL(s.redirect)
    to.searchParams.set("code", authCode)
    if (s.state !== null) to.searchParams.set("state", s.state)
    to.searchParams.set("iss", s.base)
    s.done = to.toString()
    return s.app.name
  }

  waiting() {
    return this.asking().length
  }

  asking() {
    this.prune()
    return [...this.signIns.values()].filter((s) => !s.done).map((s) => s.app.name)
  }

  finishing() {
    this.prune()
    const t = now()
    return [...this.codes.values()].map((c) => {
      const name = c.app.name
      if (!c.back) return { name, stuck: t - c.approved > SLOW ? `Its sign-in page hasn't gone back to ${name} yet: keep that page open` : undefined }
      return { name, stuck: t - c.back > SLOW ? `Back at ${name}, which hasn't finished signing in: is that browser signed in to ${name}?` : undefined }
    })
  }

  failures() {
    this.prune()
    return this.failed.map(({ name, why }) => ({ name, why }))
  }

  fail(name: string, why: string) {
    log.error("public: an app didn't finish connecting", undefined, { app: name, why })
    this.failed = [...this.failed.filter((f) => f.name !== name), { name, why, until: now() + FAILED_TTL }]
  }

  prune() {
    const t = now()
    for (const [k, s] of this.signIns) if (t - s.started > SIGN_IN_TTL) this.signIns.delete(k)
    for (const [k, c] of this.codes) {
      if (c.until >= t) continue
      this.codes.delete(k)
      const name = c.app.name
      this.fail(name, c.back ? `its sign-in page went back to ${name}, but ${name} never finished signing in (is that browser signed in to it?)`
        : `its sign-in page never went back to ${name} (was it closed?)`)
    }
    this.failed = this.failed.filter((f) => f.until >= t)
    for (const [k, h] of this.hits) if (h.until < t) this.hits.delete(k)
  }


  json(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers })
    res.end(JSON.stringify(body))
  }

  limited(req: IncomingMessage, kind: string, n: number) {
    const who = `${kind}:${this.from(req)}`
    const h = this.hits.get(who)
    if (!h || h.until < now()) { this.hits.set(who, { n: 1, until: now() + 60 }); return false }
    return ++h.n > n
  }

  /** The address asking: the tunnel's header (Cloudflare's; the relay's), else the socket's. */
  from(req: IncomingMessage) {
    const relayed = this.relayed(req) && String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim()
    return String((relayed || req.headers["cf-connecting-ip"]) ?? req.socket.remoteAddress ?? "")
  }

  relayed(req: IncomingMessage) {
    return this.viaRelay.has(req)
  }

  untrusted(req: IncomingMessage) {
    const mark = String(req.headers[RELAY_HEADER] ?? "")
    if (same(mark, RELAYED)) this.viaRelay.add(req)
    else if (same(mark, RELAYED_GUEST)) {
      this.viaRelay.add(req)
      this.guests.add(req)
      const host = String(req.headers["x-forwarded-host"] ?? "").toLowerCase()
      req.headers.host = /^[a-z0-9.-]+(:\d+)?$/.test(host) ? host : ""
    }
    for (const k of Object.keys(req.headers)) if (/^(tailscale-|x-vaultite-)/.test(k)) delete req.headers[k]
    fromInternet(req)
  }

  guestOf(req: IncomingMessage) {
    if (!this.guests.has(req) && !same(String(req.headers[RELAY_HEADER] ?? ""), RELAYED_GUEST)) return false
    this.untrusted(req)
    return true
  }

  signedOwner(req: IncomingMessage): true | "bad" | null {
    const token = req.headers[SIGNED_HEADER]
    this.untrusted(req)
    const p = new URL(req.url ?? "/", "http://localhost").pathname
    if (token === undefined || !this.relayed(req) || this.guests.has(req) || MCP_PATHS.test(p)) return null
    return verifyConnect(this.connect.key(), token, this.connect.handle()) ? true : "bad"
  }

  connectOptions(): ConnectOptions {
    const port = Number(process.env.PORT || 8793)
    let host: string | null = null
    try { host = new URL(this.cloudUrl() ?? "").host.toLowerCase() } catch {}
    return { appPort: () => port, publicHost: () => host, ownerTools: this.connect.ownerTools, from: (req) => this.from(req) }
  }

  entryOf(name: string) {
    const all = this.plugin.host.catalog()
    return all.find((e) => e.id === name) ?? all.find((e) => e.cli === name) ?? null
  }

  base(req: IncomingMessage) {
    const h = req.headers
    if (this.relayed(req)) {
      const host = String(h["x-forwarded-host"] ?? "").toLowerCase()
      const proto = h["x-forwarded-proto"] === "http" ? "http" : "https"
      if (/^[a-z0-9.-]+(:\d+)?$/.test(host)) return `${proto}://${host}`
      return this.cloudUrl() ?? this.settings.url
    }
    return this.settings.url || this.cloudUrl() || `http://127.0.0.1:${this.settings.port}`
  }

  async body(req: IncomingMessage): Promise<string> {
    let size = 0
    const parts: Buffer[] = []
    for await (const c of req) { const chunk: Buffer = c; if ((size += chunk.length) <= BODY_MAX) parts.push(chunk) }
    if (size > BODY_MAX) throw new TooBig()
    return Buffer.concat(parts).toString("utf8")
  }

  async fields(req: IncomingMessage): Promise<Record<string, string>> {
    const text = await this.body(req)
    if (String(req.headers["content-type"] ?? "").includes("json")) {
      try { return Object.fromEntries(Object.entries(JSON.parse(text)).map(([k, v]) => [k, String(v)])) } catch { return {} }
    }
    return Object.fromEntries(new URLSearchParams(text))
  }

  async handle(req: IncomingMessage, res: ServerResponse) {
    if (this.guestOf(req)) {
      if (!(await this.plugin.ask("share:public", false, req, res))) this.json(res, 404, { error: "not_found" })
      return
    }
    if (await this.plugin.ask("machines:public", false, req, res, this.base(req))) return
    const signed = this.signedOwner(req)
    if (signed === true) return serveApp(req, res, this.connectOptions())
    if (signed === "bad") return this.json(res, 401, { error: "sign_in", message: "Vaultite Cloud's sign-in for this Mac didn't check out: sign in again" })
    if (!this.relayed(req) && await this.plugin.ask("share:public", false, req, res)) return
    const url = new URL(req.url ?? "/", "http://localhost")
    const p = url.pathname.replace(/\/+$/, "") || "/"
    res.setHeader("Access-Control-Allow-Origin", "*")
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version")
    res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id, WWW-Authenticate")
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
    res.setHeader("X-Content-Type-Options", "nosniff")
    if (req.method === "OPTIONS") { res.writeHead(204); return res.end() }
    try { void this.plugin.host } catch { return this.json(res, 503, { error: "temporarily_unavailable" }, { "Retry-After": "2" }) }
    const base = this.base(req)
    if (p === "/.well-known/oauth-protected-resource" || p === "/.well-known/oauth-protected-resource/mcp") {
      return this.json(res, 200, { resource: `${base}/mcp`, authorization_servers: [base], bearer_methods_supported: ["header"], scopes_supported: ["vault"], resource_name: "Vaultite" })
    }
    if (p === "/.well-known/oauth-authorization-server" || p === "/.well-known/oauth-authorization-server/mcp") {
      return this.json(res, 200, {
        issuer: base, authorization_endpoint: `${base}/authorize`, token_endpoint: `${base}/token`, registration_endpoint: `${base}/register`,
        response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"], scopes_supported: ["vault"],
        authorization_response_iss_parameter_supported: true,
      })
    }
    if (p === "/register" && req.method === "POST") return this.register(req, res)
    if (p === "/authorize" && req.method === "GET") return this.authorize(req, res, url, base)
    if (p === "/authorize/status" && req.method === "GET") return this.status(res, url)
    if (p === "/token" && req.method === "POST") return this.tokenRoute(req, res)
    if (p === "/mcp") return this.mcp(req, res, base)
    if (p.startsWith("/upload/") && (req.method === "PUT" || req.method === "POST")) return this.upload(req, res, p.slice(8))
    if (p === "/icon.svg" || p === "/icon.png" || p === "/favicon.ico") {
      const [file, type] = p === "/icon.svg" ? ["icon.svg", "image/svg+xml"] : p === "/icon.png" ? ["icon-256.png", "image/png"] : ["apple-touch-icon.png", "image/png"]
      try {
        const body = fs.readFileSync(path.join(PUBLIC, file))
        res.writeHead(200, { "Content-Type": type, "Cache-Control": "public, max-age=86400" })
        return res.end(body)
      } catch { return this.json(res, 404, { error: "not_found" }) }
    }
    if (p === "/") {
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" })
      return res.end(`A Vaultite vault's MCP server. Add ${base}/mcp as a connector in your AI app.\n`)
    }
    this.json(res, 404, { error: "not_found" })
  }


  async register(req: IncomingMessage, res: ServerResponse) {
    if (this.limited(req, "register", 20)) return this.json(res, 429, { error: "slow_down" })
    let d: Record<string, unknown> = {}
    try { d = JSON.parse(await this.body(req)) } catch { return this.json(res, 400, { error: "invalid_client_metadata", error_description: "a JSON body" }) }
    const redirects = Array.isArray(d.redirect_uris) ? d.redirect_uris.map(String) : []
    const bad = redirects.find((r) => !this.redirectOk(r))
    if (!redirects.length || bad) {
      return this.json(res, 400, { error: "invalid_redirect_uri", error_description: bad ? `${bad} isn't an app this vault lets in (redirectHosts)` : "redirect_uris is missing" })
    }
    const name = String(d.client_name ?? "An app").slice(0, 80)
    const app: App = { name, redirects }
    const clientId = this.token("client", { a: app })
    this.json(res, 201, {
      client_id: clientId, client_id_issued_at: now(), client_name: name, redirect_uris: redirects,
      grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none",
    })
  }

  redirectOk(r: string) {
    try {
      const u = new URL(r)
      // A desktop app's own loopback (Grok Bot's, RFC 8252): the code still goes only to that machine.
      if (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) return true
      return u.protocol === "https:" && this.settings.redirectHosts.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`))
    } catch { return false }
  }

  appOf(clientId: string): App | null {
    return this.unsign("client", clientId, z.object({ a: z.object({ name: z.string(), redirects: z.array(z.string()) }) }))?.a ?? null
  }

  authorize(req: IncomingMessage, res: ServerResponse, url: URL, base: string) {
    const q = url.searchParams
    const app = this.appOf(q.get("client_id") ?? "")
    const redirect = q.get("redirect_uri") ?? ""
    if (!app) return this.page(res, 400, "This app isn't registered", "Add the connector again from the app you're connecting.")
    if (!app.redirects.includes(redirect)) return this.page(res, 400, "This sign-in can't go on", "Its return address isn't the one the app registered.")
    const back = (error: string, description: string) => {
      const to = new URL(redirect)
      to.searchParams.set("error", error)
      to.searchParams.set("error_description", description)
      if (q.get("state") !== null) to.searchParams.set("state", q.get("state")!)
      res.writeHead(302, { Location: to.toString() })
      res.end()
    }
    if (q.get("response_type") !== "code") return back("unsupported_response_type", "response_type is code")
    if (q.get("code_challenge_method") !== "S256" || !q.get("code_challenge")) return back("invalid_request", "PKCE with S256 is required")
    if (this.limited(req, "authorize", 10)) return this.page(res, 429, "Too many sign-ins", "Wait a minute and try again.")
    this.prune()
    if (tooManyWaiting([...this.signIns.values()], this.from(req))) return this.page(res, 429, "Too many sign-ins", "Wait a few minutes and try again.")
    const code = Array.from(crypto.randomBytes(6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("")
    const s: SignIn = { id: crypto.randomBytes(24).toString("base64url"), code, app, clientId: q.get("client_id")!, redirect,
      state: q.get("state"), challenge: q.get("code_challenge")!, started: now(), from: this.from(req), base }
    this.signIns.set(s.id, s)
    if (Date.now() - this.lastNotice > 30_000) {
      this.lastNotice = Date.now()
      void this.plugin.runOp("ui.notify", { text: `${app.name} wants to connect to your vault: type the code its page shows`, actionOpen: "view:connections" }).catch(() => {})
    }
    this.signInPage(res, s)
  }

  status(res: ServerResponse, url: URL) {
    const s = this.signIns.get(url.searchParams.get("id") ?? "")
    if (!s || now() - s.started > SIGN_IN_TTL) return this.json(res, 200, { state: "expired" })
    if (!s.done) return this.json(res, 200, { state: "waiting" })
    this.signIns.delete(s.id)
    const c = s.auth && this.codes.get(s.auth)
    if (c) c.back = now()
    this.json(res, 200, { state: "approved", to: s.done })
  }

  async tokenRoute(req: IncomingMessage, res: ServerResponse) {
    if (this.limited(req, "token", 60)) return this.json(res, 429, { error: "slow_down" })
    const f = await this.fields(req)
    const fail = (error: string, description: string, status = 400) => this.json(res, status, { error, error_description: description })
    if (f.grant_type === "authorization_code") {
      const c = this.codes.get(f.code ?? "")
      this.codes.delete(f.code ?? "")
      if (!c || c.until < now()) {
        log.warn("public: an app traded a sign-in code that's unknown or expired")
        return fail("invalid_grant", "the code is unknown or expired")
      }
      const refuse = (why: string) => { this.fail(c.app.name, `its tokens were refused: ${why}`); return fail("invalid_grant", why) }
      if (f.client_id && f.client_id !== c.clientId) return refuse("the code is another app's")
      if (f.redirect_uri && f.redirect_uri !== c.redirect) return refuse("redirect_uri isn't the sign-in's")
      if (!f.code_verifier || !same(sha(f.code_verifier), c.challenge)) return refuse("code_verifier doesn't match the challenge")
      this.failed = this.failed.filter((x) => x.name !== c.app.name)
      const id = crypto.randomBytes(9).toString("base64url")
      const refresh = `${id}.${crypto.randomBytes(32).toString("base64url")}`
      const at = new Date().toISOString()
      this.save((s) => { s.grants = { ...s.grants, [id]: { name: c.app.name, client: c.clientId, created: at, used: at, refresh: sha(refresh) } } })
      void this.plugin.runOp("ui.notify", { text: `${c.app.name} is connected to your vault`, actionOpen: "view:connections" }).catch(() => {})
      return this.issue(res, id, refresh)
    }
    if (f.grant_type === "refresh_token") {
      const t = f.refresh_token ?? ""
      const id = t.split(".")[0]
      const g = this.grants()[id]
      const h = sha(t)
      if (!g || !(same(h, g.refresh) || (g.prev && same(h, g.prev) && (g.prevUntil ?? 0) > now()))) return fail("invalid_grant", "the refresh token is unknown, used or revoked")
      if (Date.parse(g.used ?? g.created) / 1000 + REFRESH_TTL < now()) return fail("invalid_grant", "the connection went unused for 30 days")
      const refresh = `${id}.${crypto.randomBytes(32).toString("base64url")}`
      this.save((s) => {
        const x = s.grants?.[id]
        if (!x) return
        x.prev = x.refresh; x.prevUntil = now() + 600; x.refresh = sha(refresh); x.used = new Date().toISOString()
      })
      return this.issue(res, id, refresh)
    }
    fail("unsupported_grant_type", "authorization_code or refresh_token")
  }

  issue(res: ServerResponse, grant: string, refresh: string) {
    this.json(res, 200, {
      access_token: this.token("access", { g: grant, e: now() + ACCESS_TTL }), token_type: "Bearer", expires_in: ACCESS_TTL,
      refresh_token: refresh, scope: "vault",
    }, { Pragma: "no-cache" })
  }


  grantOf(req: IncomingMessage): [string, Grant] | null {
    const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization ?? ""))
    const t = m && this.unsign("access", m[1], z.object({ g: z.string(), e: z.number() }))
    if (!t || t.e < now()) return null
    const g = this.grants()[t.g]
    return g ? [t.g, g] : null
  }

  async mcp(req: IncomingMessage, res: ServerResponse, base: string) {
    const grant = this.grantOf(req)
    if (!grant) {
      return this.json(res, 401, { error: "invalid_token", error_description: "sign in first" }, {
        "WWW-Authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource", scope="vault"`,
      })
    }
    if (this.limited(req, `mcp-${grant[0]}`, 600)) return this.json(res, 429, { error: "slow_down" })
    if (req.method === "GET") {
      res.writeHead(405, { Allow: "POST, DELETE", "Content-Type": "text/plain; charset=utf-8" })
      return res.end("This MCP server answers POSTs only.")
    }
    const sid = String(req.headers["mcp-session-id"] ?? "")
    if (req.method === "DELETE") { this.sessions.delete(sid); return this.json(res, 200, { ok: true }) }
    if (req.method !== "POST") return this.json(res, 405, { error: "method_not_allowed" })
    let body: unknown
    try { body = JSON.parse(await this.body(req)) } catch (e) {
      if (e instanceof TooBig) {
        return this.json(res, 413, { jsonrpc: "2.0", id: null, error: { code: -32600, message: `A request here is at most ${BODY_MAX >> 20} MB. ` +
          "To save a file of any size, call upload_file without file, url or data: it answers a one-time upload link to PUT the bytes to (curl -T <file> <link>)." } })
      }
      return this.json(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })
    }
    this.touch(grant)
    req.headers["x-forwarded-for"] = this.from(req) || "public"
    const session: Session = { ...this.sessions.get(sid) ?? { client: null } }
    const out = await handleBody(body, session, {
      version: APP_VERSION,
      instructions: () => instructionsOf(agentLines(this.plugin.vault).map((l) => l.text), this.plugin.host.catalog(), grant[1].access === "read" ? [READ_ONLY] : [WAITS]),
      identity: { icons: [{ src: `${base}/icon.png`, mimeType: "image/png", sizes: ["256x256"] }, { src: `${base}/icon.svg`, mimeType: "image/svg+xml", sizes: ["any"] }] },
      ctx: (client, tool) => {
        const who: Who = whoOf("mcp", grant[1].name)
        this.bases.set(who, base)
        return { client, op: this.opFor(grant, who, tool, req) }
      },
      tools: () => this.toolsFor(grant[1]),
      apps: () => appsFrom(this.plugin.allServices("mcp:apps")),
      appUrl: () => this.appUrl(),
    })
    const headers: Record<string, string> = {}
    if (initializes(body)) {
      const id = crypto.randomUUID()
      this.sessions.set(id, session)
      while (this.sessions.size > 200) this.sessions.delete(this.sessions.keys().next().value!)
      headers["Mcp-Session-Id"] = id
    }
    if (out === null) { res.writeHead(202, headers); return res.end() }
    this.json(res, 200, out, headers)
  }

  toolsFor(g: Grant) {
    const allow = this.settings.tools && new Set(this.settings.tools)
    const entries = this.plugin.host.catalog().filter((e) => (!e.owner || askedFirst(e.id)) && !this.withheld(e) && (g.access !== "read" || e.kind === "read"))
    return toolsOf(entries).filter((t) => !allow || allow.has(t.name))
  }

  limitOf(entry: OpEntry | null) {
    if (!entry) return ""
    if (this.withheld(entry)) return `${entry.id} isn't available to apps on the internet: the user withheld it (mcp.public.withhold).`
    if (this.settings.tools && entry.mcp && !this.settings.tools.includes(entry.mcp)) return `${entry.id} isn't available to apps on the internet: its tool ${entry.mcp} isn't among the ones the user lets them use (mcp.public.tools).`
    return ""
  }

  withheld(e: OpEntry) {
    return this.settings.withhold.some((x) => x === e.id || x === e.plugin)
  }

  opFor([grantId, g]: [string, Grant], who: Who, tool: string, req?: IncomingMessage) {
    return async (name: string, params: Record<string, unknown>) => {
      const entry = this.entryOf(name)
      if (entry?.owner && !askedFirst(entry.id)) throw new ToolError(`${entry.id} is only for this machine's owner, on that machine: not an app on the internet.`)
      const limit = this.limitOf(entry)
      if (limit) throw new ToolError(limit)
      const refused = accessRefusal(g.name, g.access, entry, name)
      if (refused) throw new ToolError(refused)
      const id = entry?.id ?? name
      await this.approved(grantId, g.name, id, params)
      return this.plugin.host.call(id, params, who, { report: `mcp ${tool}`, http: entry?.owner ? undefined : req })
    }
  }

  async approved(grant: string, app: string, id: string, params: Record<string, unknown>) {
    const entry = this.plugin.host.catalog().find((e) => e.id === id)
    const root = this.plugin.vault.path
    const lands = (p: string) => { const at = landing(root, p.replace(/^\/+/, "")); return at.linked ? at.rel : undefined }
    const why = entry ? gateOf(id, entry.kind, params, await this.pluginCode(), lands) : ""
    if (!why) return
    const ask = this.plugin.service("inbox:ask"), answerOf = this.plugin.service("inbox:answer")
    if (!ask || !answerOf) throw new ToolError(`This needs the user's yes (to ${why}), asked through Vaultite's Inbox, which is off: they can turn it on, or do it on their machine.`)
    const key = sha(JSON.stringify([grant, id, params])).slice(0, 40)
    const event = await ask({ source: "mcp", key, title: `${app} asks to ${why}`, body: await this.askBody(id, params) })
    const answer = await answerOf(event, this.settings.approvalWait * 1000)
    if (answer === "approve" || answer === "deny") this.plugin.service("inbox:drop")?.("mcp", key)
    if (answer === "approve") return
    if (answer === "deny") throw new ToolError(`The user said no to this (${id}): don't do it.`)
    if (answer === "gone") throw new ToolError("The request for the user's yes is gone: call again to ask again.")
    throw new ToolError(`Waiting for the user's yes: Vaultite asked them on their phone (and in its Inbox) whether you may ${why}. Tell them, and once they approve, call this again with exactly the same arguments: it then runs at once.`)
  }

  async pluginCode() {
    const list = PluginRows.parse((await this.plugin.host.call("plugin.list", {})).result)
    const app = new Set(list.filter((p) => p.tier !== "vault").map((p) => p.id)), edits = new Set(list.filter((p) => p.edits).map((p) => p.id))
    const root = this.plugin.vault.abs(".vaultite/plugins")
    return (p: string) => {
      const abs = path.resolve(this.plugin.vault.abs(p.replace(/^\/+/, "")))
      const [id, ...rest] = path.relative(root, abs).split(path.sep)
      if (!id || id === ".." || !rest.length || !/^[a-z][a-z0-9-]*$/.test(id) || app.has(id) || edits.has(id)) return false
      const dir = path.join(root, id)
      return rest.join("/") !== "data.json" && hashed(dir, abs)
    }
  }

  async askBody(id: string, params: Record<string, unknown>) {
    const raw = `${id} ${JSON.stringify(params, null, 2)}`
    if (id !== "plugin.allow" && id !== "plugin.enable") return raw
    const q = String(params.id ?? "").toLowerCase().trim()
    const list = PluginRows.parse((await this.plugin.host.call("plugin.list", {})).result)
    const own = list.find((p) => p.tier === "vault" && (p.id === q || p.name.toLowerCase() === q))
    const vp = own && Checked.parse((await this.plugin.host.call("plugin.check", { path: own.id })).result)[0]
    if (!vp) return raw
    const does = disclosed(disclosuresOf(vp))
    const changes = vp.approval
    return [
      `${vp.name} (${vp.id})${vp.description ? `: ${vp.description}` : ""}`,
      does.length ? `It ${does.join("; ")}.` : "It discloses nothing beyond the vault.",
      changes ? `${changes.state === "new" ? "Never allowed here" : "Changed since allowed"}: ${changes.changed.join(", ") || "its files"}.` : "",
      raw,
    ].filter(Boolean).join("\n")
  }

  uploadLink(pending: Record<string, unknown>, who: Who) {
    const base = this.bases.get(who) ?? (this.settings.url || this.cloudUrl())
    if (!base) return null
    const now = Date.now()
    for (const [k, u] of this.uploads) if (u.until < now) this.uploads.delete(k)
    const token = crypto.randomBytes(24).toString("base64url")
    this.uploads.set(token, { pending, who, until: now + UPLOAD_TTL })
    return { url: `${base}/upload/${token}`, expires: new Date(now + UPLOAD_TTL).toISOString() }
  }

  async upload(req: IncomingMessage, res: ServerResponse, token: string) {
    const u = this.uploads.get(token)
    if (!u || u.until < Date.now()) return this.json(res, 404, { error: "this upload link is used or expired: ask for a new one" })
    this.uploads.delete(token)
    try {
      const r = await this.plugin.host.call("file.upload", u.pending, u.who, { report: "mcp upload", http: req, input: req })
      return this.json(res, 201, { ...RESULT.parse(r.result), text: r.text })
    } catch (e) {
      const empty = e instanceof OpError && e.message === "the file is empty"
      return this.json(res, e instanceof OpError ? e.status : 500, { error: empty ? "no bytes came: PUT the file as the body (curl -T <file> <link>)" : e instanceof Error ? e.message : String(e) })
    }
  }

  touch([id, g]: [string, Grant]) {
    if (g.used && Date.now() - Date.parse(g.used) < 600_000) return
    this.save((s) => { if (s.grants?.[id]) s.grants[id].used = new Date().toISOString() })
  }


  /** `origin` named beside 'self': in an opaque-origin sandbox (Vaultite Cloud's) Safari's 'self' matches nothing. */
  page(res: ServerResponse, status: number, title: string, text: string, extra = "", nonce = "", origin = "") {
    const own = origin ? ` ${origin}` : ""
    res.writeHead(status, {
      "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; connect-src 'self'${own}; img-src 'self'${own}; frame-ancestors 'none'; base-uri 'none'${nonce ? `; script-src 'nonce-${nonce}'` : ""}`,
    })
    res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vaultite</title><link rel="icon" href="icon.svg" type="image/svg+xml"><style>${CSS}</style></head><body><main><div class="brand"><img src="/icon.svg" alt="">Vaultite</div><h1>${esc(title)}</h1><p>${esc(text)}</p>${extra}</main></body></html>`)
  }

  signInPage(res: ServerResponse, s: SignIn) {
    const nonce = crypto.randomBytes(16).toString("base64")
    const code = `${s.code.slice(0, 3)} ${s.code.slice(3)}`
    const extra = `<div class="code"><span aria-label="code">${esc(code)}</span><button type="button" id="copy" aria-label="Copy code">${COPY}</button></div>
<p class="muted" id="state">Open Vaultite on your phone or computer, go to Connections, and type this code. This page goes on by itself.</p>
<p class="muted small">Didn't start this? Close the page: nothing connects without the code.</p>
<script nonce="${nonce}">
const id = ${JSON.stringify(s.id)}
const copy = document.getElementById("copy")
copy.onclick = async () => {
  const text = ${JSON.stringify(s.code)}
  // (Vaultite Cloud serves this page sandboxed, where the clipboard API can refuse: then the old way)
  try { await navigator.clipboard.writeText(text) } catch {
    const t = Object.assign(document.createElement("textarea"), { value: text })
    document.body.append(t); t.select(); const ok = document.execCommand("copy"); t.remove()
    if (!ok) return
  }
  copy.innerHTML = ${JSON.stringify(CHECK)}; copy.setAttribute("aria-label", "Copied")
  setTimeout(() => { copy.innerHTML = ${JSON.stringify(COPY)}; copy.setAttribute("aria-label", "Copy code") }, 1500)
}
async function poll() {
  try {
    const r = await (await fetch("authorize/status?id=" + encodeURIComponent(id), { cache: "no-store" })).json()
    if (r.state === "approved") { document.getElementById("state").textContent = "Connected. Going back..."; location.replace(r.to); return }
    if (r.state === "expired") { document.getElementById("state").textContent = "This sign-in expired. Start again from the app."; return }
  } catch {}
  setTimeout(poll, 2000)
}
poll()
</script>`
    this.page(res, 200, `Connect ${s.app.name} to your vault`, `${s.app.name} asks to read and write your vault.`, extra, nonce, new URL(s.base).origin)
  }
}

const PUBLIC = path.resolve(import.meta.dirname, "../../../web/public")

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const CSS = `:root{color-scheme:light dark;--bg:#fbfbfa;--fg:#1d1d1b;--muted:#6b6b66;--line:#e4e4df}
@media (prefers-color-scheme:dark){:root{--bg:#191918;--fg:#ececea;--muted:#9a9a94;--line:#2e2e2c}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
main{max-width:420px;margin:12vh auto;padding:0 16px}.brand{display:flex;align-items:center;gap:10px;font-weight:600;margin-bottom:24px}.brand img{width:32px;height:32px}
h1{font-size:22px;line-height:1.3;margin:0 0 8px}p{margin:0 0 16px}.muted{color:var(--muted)}.small{font-size:14px}
.code{position:relative;font:600 34px/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.12em;padding:18px 0;margin:8px 0 20px;text-align:center;border:1px solid var(--line);border-radius:10px}
.code span{user-select:all}.code button{position:absolute;right:8px;top:50%;transform:translateY(-50%);display:grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:8px;background:none;color:var(--muted);cursor:pointer}
.code button:hover{background:var(--line);color:var(--fg)}.code svg{width:20px;height:20px}`

const svg = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const COPY = svg(`<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>`)
const CHECK = svg(`<path d="M20 6 9 17l-5-5"/>`)

const READ_ONLY = "You have read-only access to this vault: the tools only read. The user can give you write access in Vaultite's Connections."
const WAITS = `What can run code on the user's machine (turning a plugin on or off, allowing it or what it writes on its own, the Use AI switch, writing a hidden file or folder: .vaultite/ except a vault plugin's code, .claude/, .codex/..., bundles, settings, palette commands, dispatch.run: a coding agent given a note to work on) waits for their yes on their phone: if a tool says it's waiting, tell them, and call it again with the same arguments once they approve.`
