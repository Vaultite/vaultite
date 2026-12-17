import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { z } from "zod"
import { type Read, readJson } from "./jsonfile.ts"
import { LOCAL } from "./local.ts"
import { logger } from "./log.ts"

const log = logger("signin proxy")

export const TOKEN_HEADER = "x-vaultite-token"

const RESERVED = /^(host|origin|cookie|authorization|forwarded|x-real-ip|content-.*|sec-.*|tailscale-.*|x-vaultite-.*|x-forwarded-.*|cf-.*)$/
const MIN_TOKEN = 32

const Config = z.object({
  host: z.string().trim().toLowerCase().regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/).default(""),
  header: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]*$/).refine((h) => !RESERVED.test(h), "a header the app or another proxy sets").default(""),
  owner: z.string().trim().toLowerCase().min(1).default(""),
  tokens: z.array(z.string().min(MIN_TOKEN)).default([]),
  peers: z.record(z.string().refine((u) => !!httpsOrigin(u), "an https address"), z.string().min(MIN_TOKEN)).default({})
    .transform((r) => new Map(Object.entries(r).map(([url, token]) => [httpsOrigin(url), token]))),
}).refine((c) => [c.host, c.header, c.owner].every(Boolean) || ![c.host, c.header, c.owner].some(Boolean), "host, header and owner go together")
const ConfigFile = z.object({ signin: Config.default(Config.parse({})) })

export type Signin = z.output<typeof Config>

const OFF: Signin = Config.parse({})
let cached: { key: string; got: Signin } | null = null

export const parseSignin = (configJson: string): Read<Signin> => {
  const r = readJson("data/config.json", ConfigFile, () => configJson)
  return r.ok ? { ok: true, value: r.value.signin } : r
}

function httpsOrigin(url: string) {
  try { const u = new URL(url); return u.protocol === "https:" && !u.username && !u.password ? u.origin : "" } catch { return "" }
}

export function signin(): Signin {
  const file = path.join(LOCAL, "config.json")
  let st: fs.Stats
  try { st = fs.statSync(file) } catch { return OFF }
  const key = `${st.mtimeMs}:${st.size}`
  if (cached?.key === key) return cached.got
  let text = "{}"
  try { text = fs.readFileSync(file, "utf8") } catch { text = "{}" }
  const parsed = parseSignin(text)
  if (!parsed.ok) log.warn("the sign-in proxy is off: data/config.json's signin doesn't read", { why: parsed.why })
  cached = { key, got: parsed.ok ? parsed.value : OFF }
  return cached.got
}

export function hasToken(given: string | string[] | undefined, tokens: string[]) {
  if (Array.isArray(given) || !given || given.length < MIN_TOKEN) return false
  const a = crypto.createHash("sha256").update(given).digest()
  let ok = false
  for (const t of tokens) ok = crypto.timingSafeEqual(a, crypto.createHash("sha256").update(t).digest()) || ok
  return ok
}

export const signinPeer = (url: string, s = signin()) => s.peers.has(httpsOrigin(url))

export function peerCall(url: string, route: string, s = signin()): { at: string; headers: Record<string, string> } {
  const t = s.peers.get(httpsOrigin(url)), base = url.replace(/\/+$/, "")
  return t ? { at: `${base}/api/peer/${route}`, headers: { [TOKEN_HEADER]: t } } : { at: `${base}/api/${route}`, headers: {} }
}
