import { EventEmitter } from "node:events"
import fs from "node:fs"
import http from "node:http"
import path from "node:path"
import type { Any, VaultTest } from "./harness.ts"

const SERVER = "vaultite.example.test", AUTH = "auth.example.test", IDP = "id.example.test"
const TOKEN = "t".repeat(40)
const CONF = { host: SERVER, header: "Remote-Email", owner: "alice@example.com", tokens: [TOKEN] }
const all = (xs: boolean[]) => xs.every(Boolean)
const portOf = (s: Any): number => s.address().port
const listening = async (s: http.Server) => { s.listen(0, "127.0.0.1"); await new Promise((r) => s.once("listening", r)); return portOf(s) }
const html = (res: http.ServerResponse, body: string, status = 200, headers: Record<string, string> = {}) => res.writeHead(status, { "content-type": "text/html", ...headers }).end(body)
const go = (res: http.ServerResponse, to: string, headers: Record<string, string> = {}) => res.writeHead(302, { location: to, ...headers }).end()
const bodyOf = (req: http.IncomingMessage) => new Promise<string>((ok) => { const b: Buffer[] = []; req.on("data", (d) => b.push(d)); req.on("end", () => ok(String(Buffer.concat(b)))) })

function appSide(app: Any) {
  return http.createServer(async (req, res) => {
    const u = new URL(req.url ?? "/", "http://x")
    if (u.pathname === "/" || u.pathname === "/index.html") return html(res, "<title>Vaultite</title>")
    if (u.pathname === "/manifest.webmanifest") return res.writeHead(200).end(JSON.stringify({ name: "Vaultite" }))
    if (u.pathname === "/owner") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ why: await app.ownerWhy(req, "Plugins") }))
    const text = req.method === "POST" ? await bodyOf(req) : ""
    const r = await app.run(req.method, u.pathname.split("/").filter(Boolean).slice(1), Object.fromEntries(u.searchParams), text ? JSON.parse(text) : undefined, req)
    res.writeHead(r.status, { "content-type": "application/json" }).end(JSON.stringify(r.body))
  })
}

type Handle = (req: http.IncomingMessage, res: http.ServerResponse, u: URL) => void

function pangolinLike(appPort: () => number) {
  const sessions = new Set<string>(), tokens = new Set<string>(), codes = new Set<string>()
  const state = { signinAt: `https://${AUTH}/login`, letThroughUnsignedNoIdentity: [/^\/api\/peer\//] }
  let n = 0
  const auth: Handle = (req, res, u) => {
    if (u.pathname === "/login") return html(res, req.method === "POST" ? `<script>location.href = "https://${IDP}/authorize"</script>` : "<form method=post>")
    if (u.pathname !== "/callback" || !codes.delete(u.searchParams.get("code") ?? "")) return html(res, "no", 400)
    const t = `tok${++n}`
    tokens.add(t)
    html(res, `<script>location.href = "https://${SERVER}/_session?token=${t}"</script>`)
  }
  const idp: Handle = (req, res) => {
    if (req.method !== "POST") return html(res, "<form method=post>(a passkey)")
    const c = `code${++n}`
    codes.add(c)
    go(res, `https://${AUTH}/callback?code=${c}`)
  }
  const session: Handle = (_req, res, u) => {
    const t = u.searchParams.get("token") ?? ""
    if (!tokens.delete(t)) return html(res, "no", 403)
    sessions.add(t)
    go(res, `https://${SERVER}/`, { "set-cookie": `p_session=${t}; Secure; HttpOnly; Path=/` })
  }
  const accessToken = (res: http.ServerResponse, u: URL) => {
    const given = u.searchParams.get("p_token")
    if (given === "bounce.x") { go(res, "https://elsewhere.example.test/"); return "" }
    if (given !== "alice.secret") return ""
    const t = `tok${++n}`
    sessions.add(t)
    res.setHeader("set-cookie", `p_session=${t}; Secure; HttpOnly; Path=/`)
    return t
  }
  const hits: string[] = []
  const app: Handle = (req, res, u) => {
    hits.push(u.pathname + u.search)
    for (const k of Object.keys(req.headers)) if (k.startsWith("remote-")) delete req.headers[k]
    if (u.pathname === "/_session") return session(req, res, u)
    const sid = accessToken(res, u) || (/(?:^|; )p_session=([^;]+)/.exec(String(req.headers.cookie ?? ""))?.[1] ?? "")
    if (res.headersSent) return
    const through = state.letThroughUnsignedNoIdentity.some((r) => r.test(u.pathname)), signedIn = !through && sessions.has(sid)
    if (!signedIn && !through) return go(res, `${state.signinAt}?rd=${encodeURIComponent(u.href)}`)
    const headers: http.OutgoingHttpHeaders = { ...req.headers, "x-forwarded-for": "203.0.113.7", "x-forwarded-proto": "https" }
    if (signedIn) headers["remote-email"] = "alice@example.com"
    const up = http.request({ host: "127.0.0.1", port: appPort(), path: req.url, method: req.method, headers }, (r) => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res) })
    req.pipe(up)
  }
  const hosts = new Map<string, Handle>([[AUTH, auth], [IDP, idp], [SERVER, app]])
  const server = http.createServer((req, res) => {
    const host = String(req.headers.host), handle = hosts.get(host)
    if (handle) handle(req, res, new URL(req.url ?? "/", `https://${host}`)); else html(res, "no such site", 404)
  })
  return { server, state, hits, signOut: () => sessions.clear() }
}

type Exchange = { set?: string; device?: string; protocol?: number; vector?: Record<string, number>; entries?: never[]; blobs?: Record<string, string> }
type Answer = { url: string; status: number; text: string; stopped?: string; outside?: boolean }

function browser(port: number, flow: Any) {
  const jar = new Map<string, Map<string, string>>()
  const send = (url: string, method = "GET", body = "", headers: Record<string, string> = {}) => new Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }>((ok, fail) => {
    const u = new URL(url), cookie = [...jar.get(u.host) ?? []].map(([k, v]) => `${k}=${v}`).join("; ")
    const r = http.request({ host: "127.0.0.1", port, path: u.pathname + u.search, method, headers: { host: u.host, cookie, ...headers } }, async (res) => {
      for (const c of [res.headers["set-cookie"] ?? []].flat()) {
        const [k, v] = c.split(";")[0].split("=")
        jar.set(u.host, (jar.get(u.host) ?? new Map()).set(k, v))
      }
      ok({ status: res.statusCode ?? 0, headers: res.headers, text: await bodyOf(res) })
    })
    r.on("error", fail)
    r.end(body)
  })
  const fetchLike = async (input: string | URL | Request, init?: RequestInit) => {
    const r = await send(String(input), init?.method)
    return new Response(r.status === 204 || r.status === 304 ? null : r.text, { status: r.status, headers: Object.entries(r.headers).map(([k, v]): [string, string] => [k, String(v)]) })
  }
  async function open(url: string, o: { pageStarted?: boolean; method?: string; body?: string } = {}): Promise<Answer> {
    if (o.pageStarted) {
      const h = flow.hop(url, false)
      if (h.go === "stop") return { url, status: 0, text: "", stopped: h.why }
      if (h.go === "outside" || (h.go === "app" && !flow.on && !/^https:\/\/[^/]+\/?(index\.html)?$/.test(url))) return { url, status: 0, text: "", outside: true }
    }
    let at = url, r = await send(at, o.method, o.body)
    for (let i = 0; i < 10 && r.status >= 300 && r.status < 400; i++) {
      const next = new URL(String(r.headers.location), at).href, h = flow.hop(next, true)
      if (h.go === "stop") return { url: next, status: 0, text: "", stopped: h.why }
      at = next
      r = await send(at)
    }
    flow.answeredChangedSignin(at, r.status)
    return { url: at, status: r.status, text: r.text }
  }
  const api = async (url: string, method = "GET", body?: Exchange, headers: Record<string, string> = {}) => {
    const r = await send(url, method, body === undefined ? "" : JSON.stringify(body), { "content-type": "application/json", origin: new URL(url).origin, ...headers })
    return { status: r.status, body: r.headers["content-type"]?.includes("json") ? JSON.parse(r.text) : r.text }
  }
  const ask = async (url: string) => { const r = await send(url); return { status: r.status, location: r.headers.location ?? null } }
  return { open, api, ask, fetch: fetchLike, signedIn: () => jar.get(SERVER)?.has("p_session") ?? false }
}

export default async ($: VaultTest) => {
  const CONFIG = path.join(process.env.VAULTITE_LOCAL!, "config.json")
  const before = fs.existsSync(CONFIG) ? fs.readFileSync(CONFIG, "utf8") : null
  const write = (signin?: typeof CONF) => {
    const next = before === null ? {} : JSON.parse(before)
    if (signin) next.signin = signin; else delete next.signin
    fs.mkdirSync(path.dirname(CONFIG), { recursive: true })
    fs.writeFileSync(CONFIG, JSON.stringify(next, null, signin ? 0 : 2))
  }
  const up = appSide($.app), appPort = await listening(up)
  const front = pangolinLike(() => appPort), port = await listening(front.server)
  try {
    write(CONF)
    await throughProxy($, port, front)
    write()
    await settingAbsent($, port)
    write(CONF)
    await accessLinks($, port, front)
  } finally {
    up.close(); front.server.close()
    if (before === null) fs.rmSync(CONFIG, { force: true }); else fs.writeFileSync(CONFIG, before)
  }
  await windowWiring($)
  await noBridge($)
}

async function accessLinks({ check }: VaultTest, port: number, front: ReturnType<typeof pangolinLike>) {
  const { SigninFlow, redeemAccessLink: redeemLink } = await import("../../../electron/remotesignin.ts")
  const { serverAddress } = await import("../../../core/serveraddress.ts")
  const server = `https://${SERVER}`
  const typed = serverAddress(`${SERVER}/?p_token=alice.secret#x`)
  check("signin apps: a typed access link keeps and shows only the server's address; the link is apart, whole but its fragment, and only over https", all([
    typed?.url === server, typed?.accessLink === `${server}/?p_token=alice.secret`, serverAddress(`http://${SERVER}/?p_token=a`)?.accessLink === undefined,
    serverAddress("studio.tail1234.ts.net:8447")?.accessLink === undefined, serverAddress("https://alice:pw@studio.example.test") === null]), typed)

  front.signOut()
  const b = browser(port, new SigninFlow(server)), before = front.hits.length
  const redeemed = await redeemLink(typed!.accessLink!, server, b.ask)
  const owner = await b.api(`${server}/owner`), after = front.hits.slice(before)
  check("signin apps: the access link is asked once, with no page, the proxy's cookie kept; the app's requests after it never carry it", all([
    redeemed, b.signedIn(), owner.body.why === "", after.length === 2, after[0] === "/?p_token=alice.secret", !after[1].includes("p_token")]), { redeemed, owner, after })

  const c = browser(port, new SigninFlow(server)), was = front.hits.length
  const elsewhere = await redeemLink("https://elsewhere.example.test/?p_token=alice.secret", server, c.ask)
  const plain = await redeemLink(`http://${SERVER}/?p_token=alice.secret`, server, c.ask)
  const bounced = await redeemLink(`${server}/?p_token=bounce.x`, server, c.ask)
  check("signin apps: an access link is asked only on the server's own https address: another site's, plain http, or a redirect away is never followed", all([
    !elsewhere, !plain, !bounced, !c.signedIn(), front.hits.length - was === 1]), { elsewhere, plain, bounced, hits: front.hits.slice(was) })
}

async function noBridge({ check }: VaultTest) {
  const read = (p: string) => fs.readFileSync(path.join(import.meta.dirname, "..", "..", "..", p), "utf8")
  const ios = read("ios/App/App/SignIn.swift"), android = read("android/app/src/main/java/app/vaultite/android/SignInActivity.java")
  const main = read("android/app/src/main/java/app/vaultite/android/MainActivity.java")
  check("signin apps: the phones' sign-in screens are web views with no bridge (no Capacitor, no script handlers or injected scripts)", all([
    !/import Capacitor|CAPBridge|userContentController|addUserScript|messageHandlers|registerPlugin/.test(ios),
    !/getcapacitor|addJavascriptInterface|addWebMessageListener|addDocumentStartJavaScript|WebMessage/.test(android),
    /bridged = new Servers\(this\)\.originRules\(\)/.test(main)]))
}

async function throughProxy({ check }: VaultTest, port: number, front: ReturnType<typeof pangolinLike>) {
  const { SigninFlow, probe } = await import("../../../electron/remotesignin.ts")
  const server = `https://${SERVER}`, flow = new SigninFlow(server), b = browser(port, flow)

  check("signin apps: Connect's check takes a server behind a sign-in proxy (it sends the request on to sign in), not a site that isn't Vaultite", all([
    (await probe(server, b.fetch)).signin === true, (await probe(`https://${AUTH}`, b.fetch)).ok === false]))

  const first = await b.open(`${server}/`)
  check("signin apps: opening the server follows its redirect to the proxy's sign-in page, on another host, as a sign-in",
    all([first.url.startsWith(`https://${AUTH}/login`), first.status === 200, flow.on, flow.hosts.join() === AUTH]), first)
  const signedIn = await b.open(`https://${AUTH}/login`, { pageStarted: true, method: "POST" })
  const idp = await b.open(`https://${IDP}/authorize`, { pageStarted: true })
  const back = await b.open(`https://${IDP}/authorize`, { pageStarted: true, method: "POST" })
  const token = /token=([^"]+)/.exec(back.text)?.[1] ?? ""
  const home = await b.open(`${server}/_session?token=${token}`, { pageStarted: true })
  check("signin apps: the sign-in goes through the identity provider the proxy's page hands off to, and back to the app, which ends it", all([
    signedIn.status === 200, idp.status === 200, back.url.startsWith(`https://${AUTH}/callback`), home.url === `${server}/`, home.text.includes("Vaultite"),
    !flow.on, flow.hosts.length === 0, b.signedIn()]), { signedIn, idp, back, home })

  const owner = await b.api(`${server}/owner`), phone = await b.api(`${server}/api/sync/phone`)
  const exchange = await b.api(`${server}/api/sync/exchange`, "POST", { set: "nothing-here", device: "iphone", protocol: 0, vector: {}, entries: [], blobs: {} })
  check("signin apps: with the proxy's cookie the app's requests are the owner's (owner-only parts, the offline copy's sync), the machines' door let through beside them", all([
    owner.body.why === "", phone.status === 200, exchange.status === 404]), { owner, phone, exchange })

  const outside = await b.open("https://elsewhere.example.test/", { pageStarted: true })
  check("signin apps: once signed in, the window follows nothing but the server: a page's way to another site opens outside", all([outside.outside === true, !flow.on]), outside)

  const visitor = browser(port, new SigninFlow(server))
  const forged = await visitor.api(`${server}/api/peer/sync/exchange`, "POST", {}, { "remote-email": "alice@example.com" })
  const forgedApp = await visitor.api(`${server}/owner`, "GET", undefined, { "remote-email": "alice@example.com" })
  check("signin apps: a visitor's own identity header, on the machines' door the proxy lets through or elsewhere, is no one's", all([
    forged.status === 403, forgedApp.status === 302]), { forged, forgedApp })

  const ask = { set: "nothing-here", device: "studio", protocol: 0, vector: {}, entries: [], blobs: {} }, withToken = { "x-vaultite-token": TOKEN }
  const atDoor = await visitor.api(`${server}/api/peer/sync/exchange`, "POST", ask, withToken)
  const self = await visitor.api(`${server}/api/peer/machines/self`, "GET", undefined, withToken), noSelf = await visitor.api(`${server}/api/peer/machines/self`)
  front.state.letThroughUnsignedNoIdentity.push(/^\//)
  const appDoor = await visitor.api(`${server}/api/sync/exchange`, "POST", ask, withToken)
  const tokenPhone = await visitor.api(`${server}/api/sync/phone`, "GET", undefined, withToken)
  const tokenOwner = await visitor.api(`${server}/owner`, "GET", undefined, withToken)
  const tokenTerminal = await visitor.api(`${server}/api/terminals/sessions`, "GET", undefined, withToken)
  front.state.letThroughUnsignedNoIdentity.pop()
  check("signin apps: a machine's token opens the machines' door (peer/) only: not the app's sync, the owner's parts or a terminal, even through a proxy letting all through", all([
    atDoor.status === 404, self.status === 200, noSelf.status === 403, appDoor.status === 403, tokenPhone.status === 403, tokenOwner.body.why !== "",
    tokenTerminal.status === 403]), { atDoor, self, noSelf, appDoor, tokenPhone, tokenOwner, tokenTerminal })

  front.signOut()
  front.state.signinAt = `http://${AUTH}/login`
  const plain = await b.open(`${server}/`)
  check("signin apps: a server that sends the window to sign in over plain http mid-session is stopped there, and says so",
    all([plain.stopped?.includes("http://auth.example.test/login") === true, !flow.on]), plain)
  front.state.signinAt = `https://${AUTH}/login`

  const again = await b.open(`${server}/`)
  const hops = []
  for (const h of ["https://a.example.test/", "https://b.example.test/", "https://c.example.test/", "https://d.example.test/"]) hops.push(flow.hop(h, false))
  check("signin apps: a sign-in that wanders through more sites than any sign-in takes is stopped, and its hosts forgotten", all([
    again.url.startsWith(`https://${AUTH}/`), hops.slice(0, 3).every((h) => h.go === "signin"), hops[3].go === "stop", !flow.on, flow.hosts.length === 0]), hops)
  const midway = async (url: string) => { await b.open(`${server}/`); return flow.on && flow.hop(url, false).go === "stop" && !flow.on }
  check("signin apps: a page's way to http, or with a login in its address, mid-sign-in is stopped",
    all([await midway("http://id.example.test/"), await midway("https://alice:pw@id.example.test/")]))
}

async function settingAbsent({ check }: VaultTest, port: number) {
  const { SigninFlow } = await import("../../../electron/remotesignin.ts")
  const server = `https://${SERVER}`, b = browser(port, new SigninFlow(server))
  await b.open(`${server}/`)
  await b.open(`https://${AUTH}/login`, { pageStarted: true, method: "POST" })
  const back = await b.open(`https://${IDP}/authorize`, { pageStarted: true, method: "POST" })
  await b.open(`${server}/_session?token=${/token=([^"]+)/.exec(back.text)?.[1] ?? ""}`, { pageStarted: true })
  const owner = await b.api(`${server}/owner`), phone = await b.api(`${server}/api/sync/phone`)
  check("signin apps: without `signin` in data/config.json, the proxy's signed-in header is no one's", all([b.signedIn(), owner.body.why !== "", phone.status === 403]), { owner, phone })
}

async function windowWiring({ check }: VaultTest) {
  const { followSignin } = await import("../../../electron/remotesignin.ts")
  const page: Any = new EventEmitter(), shown: (string | null)[] = [], stopped: string[] = []
  const follows = followSignin(page, `https://${SERVER}`, { shown: (h) => shown.push(h), stopped: (w) => stopped.push(w) })
  const redirect = (url: string, isMainFrame = true) => { let prevented = false; page.emit("will-redirect", { url, isMainFrame, preventDefault: () => { prevented = true } }); return prevented }
  const before = follows(`https://${AUTH}/login`)
  const started = !redirect(`https://${AUTH}/login`)
  const inFrame = !redirect("http://ads.example.test/", false)
  page.emit("did-navigate", {}, `https://${AUTH}/login`, 200)
  const handoff = follows(`https://${IDP}/authorize`)
  page.emit("did-navigate", {}, `https://${SERVER}/`, 200)
  const after = follows(`https://${IDP}/authorize`)
  const http = redirect(`http://${AUTH}/login`)
  page.emit("did-navigate", {}, `https://${SERVER}/`, 403)
  const ownPage = follows(`https://${SERVER}/oauth2/start`)
  check("signin apps: the window's events: a page can't start a sign-in, the server's redirect can; it's shown by host, ends on the app, an http hop is refused", all([
    before === "outside", started, inFrame, handoff === "follow", after === "outside", http, stopped.length === 1, ownPage === "follow",
    JSON.stringify(shown) === JSON.stringify([AUTH, IDP, null, SERVER])]), { before, started, inFrame, handoff, after, http, stopped, ownPage, shown })
}
