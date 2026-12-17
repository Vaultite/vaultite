import fs from "node:fs"
import http from "node:http"
import path from "node:path"
import type { Access } from "../../../core/owner.ts"
import type { Any, VaultTest } from "./harness.ts"

type Conf = { host?: string; header?: string; owner?: string; tokens?: string[]; peers?: Record<string, string> }
const all = (xs: boolean[]) => xs.every(Boolean)
const TOKEN = "t".repeat(40), PEER = "s".repeat(40)
const conf = { host: "vaultite.example.com", header: "Remote-Email", owner: "Alice@example.com", tokens: [TOKEN], peers: { "https://studio.example.com": PEER } }
const owner = { "remote-email": "alice@example.com" }
const req = (headers: Record<string, string>, from = "127.0.0.1"): Any =>
  ({ headers: { host: "vaultite.example.com", "x-forwarded-for": "203.0.113.7", ...headers }, socket: { remoteAddress: from } })

export default async ($: VaultTest) => {
  const { check } = $
  const { parseSignin } = await import("../../../core/signinproxy.ts")
  const { refusal } = await import("../../../core/owner.ts")
  const parse = (c: Conf) => parseSignin(JSON.stringify({ signin: c }))
  const refused = (c: Conf) => !parse(c).ok
  const got = parse(conf)
  if (!got.ok) throw new Error(got.why)
  const signin = got.value
  const why = (r: Any, more: Partial<Access> = {}) => refusal(r, { owner: "", signin, ...more })

  check("signin proxy: host, header and owner go together; a header Tailscale, the app or a proxy sets isn't one; peers are https", all([
    refused({ host: "vaultite.example.com" }), refused({ ...conf, header: "Tailscale-User-Login" }), refused({ ...conf, header: "X-Forwarded-User" }),
    refused({ ...conf, header: "Host" }), refused({ ...conf, peers: { "http://studio.example.com": PEER } }), refused({ ...conf, tokens: ["short"] }),
    !refused({}), !refused({ peers: { "https://studio.example.com": PEER } })]))
  check("signin proxy: its owner, signed in, from loopback for its host is the owner (whatever the case)",
    all([why(req(owner)) === "", why(req({ "remote-email": "ALICE@example.com" })) === ""]))
  check("signin proxy: the header from another machine is refused, even for its host",
    all([why(req(owner, "192.168.1.20")).includes("not from another one"), why(req(owner, "100.64.0.9")) !== ""]))
  check("signin proxy: someone else signed in, none, or two values (a visitor's kept beside the proxy's) are refused; allowUsers lets one in", all([
    why(req({ "remote-email": "eve@example.com" })).includes("eve@example.com"), why(req({})) !== "",
    why(req({ "remote-email": "alice@example.com, eve@example.com" })) !== "", why(req({ "remote-email": "bob@example.com" }), { allowUsers: ["Bob@example.com"] }) === ""]))
  check("signin proxy: the header for another host is no one's, and off it's never anyone's", all([
    why(req({ ...owner, host: "other.example.com" })) !== "", refusal(req(owner), { owner: "" }) !== "", why(req({ ...owner, host: "127.0.0.1:8793" })) !== ""]))
  check("signin proxy: Tailscale's login, Connect's and a guest's marks still decide first", all([
    why(req({ ...owner, "tailscale-user-login": "eve@example.com" }), { owner: "alice@example.com", tailnet: [] }).includes("eve"),
    why(req({ ...owner, "x-vaultite-connect": "1" })).includes("Connect"), why(req({ ...owner, "x-vaultite-guest": "1" })).includes("another machine")]))
  check("signin proxy: a machine's token does for what machines trade (sync) only, from loopback, and only the right one", all([
    why(req({ "x-vaultite-token": TOKEN }), { peers: true }) === "", why(req({ "x-vaultite-token": TOKEN })) !== "",
    why(req({ "x-vaultite-token": "u".repeat(40) }), { peers: true }) !== "", why(req({ "x-vaultite-token": TOKEN }, "192.168.1.20"), { peers: true }) !== ""]))

  const CONFIG = path.join(process.env.VAULTITE_LOCAL!, "config.json")
  const before = fs.existsSync(CONFIG) ? fs.readFileSync(CONFIG, "utf8") : null
  try {
    const next = before === null ? {} : JSON.parse(before)
    next.signin = conf
    fs.writeFileSync(CONFIG, JSON.stringify(next))
    await fromConfig($)
  } finally {
    if (before === null) fs.rmSync(CONFIG, { force: true }); else fs.writeFileSync(CONFIG, before)
  }
}

async function fromConfig({ app, check }: VaultTest) {
  const { peerCall, signinPeer } = await import("../../../core/signinproxy.ts")
  const { ownerRefusal, trustedPeer } = await import("../../../core/owner.ts")
  const { PublicMcp } = await import("../../../plugins/core/mcp/public.ts")
  const sync = app.plugins.find((p) => p.id === "sync")!
  check("signin proxy: read from data/config.json, the owner-only parts with no switch of their own (app.ownerWhy) take its owner", all([
    await app.ownerWhy(req(owner), "Plugins") === "", await app.ownerWhy(req(owner, "192.168.1.20"), "Plugins") !== "",
    await ownerRefusal(req({ "remote-email": "eve@example.com" }), {}) !== ""]))
  check("signin proxy: sync takes a machine's token, the terminal never does", all([
    await sync.refusal(req({ "x-vaultite-token": TOKEN }), "Device sync", { peers: true }) === "", await sync.refusal(req({ "x-vaultite-token": TOKEN }), "the terminal") !== ""]))
  check("signin proxy: Machines and sync reach an https peer this machine's config names (at its token's door, sending its token there only), not another off the tailnet", all([
    trustedPeer("https://studio.example.com/"), signinPeer("https://studio.example.com"), !trustedPeer("https://evil.example.com"), !trustedPeer("http://studio.example.com"),
    peerCall("https://studio.example.com/", "sync/exchange").at === "https://studio.example.com/api/peer/sync/exchange",
    peerCall("https://studio.example.com", "sync/exchange").headers["x-vaultite-token"] === PEER, Object.keys(peerCall("https://evil.example.com", "sync/exchange").headers).length === 0,
    peerCall("https://studio.tail1234.ts.net", "sync/exchange").at === "https://studio.tail1234.ts.net/api/sync/exchange", trustedPeer("https://studio.tail1234.ts.net")]))
  const pub = new PublicMcp(app.plugins.find((p) => p.id === "mcp")!, { url: "https://own.example", port: 0, redirectHosts: [], tools: null, withhold: [], approvalWait: 1 })
  const guest = req({ ...owner, "x-vaultite-token": TOKEN })
  pub.untrusted(guest)
  check("signin proxy: the guests' door drops its header and a machine's token, as it drops Tailscale's, and what comes through is never the owner", all([
    !("remote-email" in guest.headers), !("x-vaultite-token" in guest.headers),
    (await ownerRefusal(guest, {})).includes("internet"), await sync.refusal(guest, "Device sync", { peers: true }) !== ""]), guest.headers)
  const handed = await throughConnect()
  check("signin proxy: Connect never hands the app its header", all(["host" in handed, !("remote-email" in handed)]), handed)
}

async function throughConnect(): Promise<http.IncomingHttpHeaders> {
  const { serveApp } = await import("../../../plugins/core/mcp/connect.ts")
  let handed: http.IncomingHttpHeaders = {}
  const appSide = http.createServer((r, res) => { handed = r.headers; res.end("{}") }).listen(0, "127.0.0.1")
  await new Promise((r) => appSide.once("listening", r))
  const port = (s: Any): number => s.address().port
  const front = http.createServer((r, res) => serveApp(r, res, { appPort: () => port(appSide), publicHost: () => "alice.vaultite.app", ownerTools: () => true, from: () => "203.0.113.9" })).listen(0, "127.0.0.1")
  await new Promise((r) => front.once("listening", r))
  await fetch(`http://127.0.0.1:${port(front)}/api/state`, { headers: { "remote-email": "alice@example.com" } })
  appSide.close(); front.close()
  return handed
}
