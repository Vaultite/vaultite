import type { WebContents } from "electron"

const MAX_SIGNIN_SITES = 4

type Hop = { go: "app" } | { go: "signin"; host: string } | { go: "stop"; why: string } | { go: "outside" }

const originOf = (url: string) => { try { return new URL(url).origin } catch { return "" } }
const appPath = (url: string) => { try { const p = new URL(url).pathname; return p === "/" || p === "/index.html" } catch { return false } }

export class SigninFlow {
  private sites: string[] = []
  private open = false
  readonly server: string
  constructor(server: string) { this.server = server }

  get on() { return this.open }
  get hosts() { return this.sites.map((o) => new URL(o).host) }

  hop(url: string, redirect: boolean): Hop {
    const origin = originOf(url)
    if (origin === this.server) return { go: "app" }
    if (!this.open && !redirect) return { go: "outside" }
    const u = new URL(url)
    if (u.protocol !== "https:" || u.username || u.password) {
      this.end()
      return { go: "stop", why: `The sign-in went to ${u.protocol === "https:" ? u.host : url.split(/[?#]/)[0]}, which isn't a plain https address` }
    }
    if (!this.sites.includes(origin)) {
      if (this.sites.length >= MAX_SIGNIN_SITES) {
        this.end()
        return { go: "stop", why: `The sign-in went through more than ${MAX_SIGNIN_SITES} sites (${[...this.hosts, u.host].join(", ")})` }
      }
      this.sites.push(origin)
    }
    this.open = true
    return { go: "signin", host: u.host }
  }

  answeredChangedSignin(url: string, status: number) {
    if (originOf(url) !== this.server) return false
    const proxysOwnPage = status === 401 || status === 403
    if (!this.open && proxysOwnPage && url.startsWith("https:")) { this.open = true; return true }
    if (this.open && status >= 200 && status < 300 && appPath(url)) { this.end(); return true }
    return false
  }

  end() { this.open = false; this.sites = [] }
}

export type Follow = "follow" | "refuse" | "outside"

type Page = Pick<WebContents, "on">
type Shown = { shown: (signinHost: string | null) => void; stopped: (why: string) => void }

export function followSignin(page: Page, server: string, o: Shown) {
  const flow = new SigninFlow(server)
  const said = (h: Hop) => {
    if (h.go === "stop") o.stopped(h.why)
    if (h.go === "signin") o.shown(h.host)
  }
  page.on("will-redirect", (e) => {
    if (!e.isMainFrame) return
    const h = flow.hop(e.url, true)
    said(h)
    if (h.go === "stop" || h.go === "outside") e.preventDefault()
  })
  page.on("did-navigate", (_e, url, status) => {
    if (!flow.answeredChangedSignin(url, status)) return
    o.shown(flow.on ? new URL(url).host : null)
  })
  return (url: string): Follow => {
    const h = flow.hop(url, false)
    said(h)
    if (h.go === "stop") return "refuse"
    return h.go === "signin" || (h.go === "app" && flow.on) ? "follow" : "outside"
  }
}

type Ask = (url: string) => Promise<{ status: number; location: string | null }>

export async function redeemAccessLink(accessLink: string, server: string, ask: Ask) {
  let at = accessLink
  for (let hops = 0; hops < MAX_SIGNIN_SITES; hops++) {
    if (originOf(at) !== server || !at.startsWith("https:")) return false
    const r = await ask(at)
    if (r.status < 300 || r.status >= 400 || !r.location) return r.status < 400
    at = new URL(r.location, at).href
  }
  return false
}

export async function probe(url: string, get = fetch): Promise<{ ok: boolean; signin?: boolean; error?: string }> {
  const r = await get(`${url}/manifest.webmanifest`, { redirect: "manual", signal: AbortSignal.timeout(8000), cache: "no-store", headers: { accept: "text/html,*/*" } })
  const text = r.ok ? await r.text() : ""
  if (r.ok && text.includes("Vaultite")) return { ok: true }
  const sentToSignIn = r.status >= 300 && r.status < 400 && !!r.headers.get("location")
  if (url.startsWith("https:") && (sentToSignIn || r.status === 401 || r.status === 403)) return { ok: true, signin: true }
  return { ok: false, error: r.ok ? "That isn't a Vaultite server" : `It answered ${r.status}` }
}
