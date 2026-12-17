import { AppWindow } from "./appwindow.ts"
import { revive } from "./revive.ts"
import { background } from "./titlebar.ts"
import { buildMenu, remotes, save, zoom } from "./vaultlist.ts"
import { crashedFor, hangs } from "./errors.ts"
import { guard } from "./guard.ts"
import { quitting } from "./vaultwindow.ts"
import { UNREACHED } from "./callwire.ts"
import { followSignin, probe as reach, redeemAccessLink } from "./remotesignin.ts"
import { dialog, net, type Session } from "electron"

export const remoteWins = new Map<string, AppWindow>()
const hostName = (url: string) => new URL(url).hostname.split(".")[0]

export function openRemote(url: string, accessLink?: string) {
  const open = remoteWins.get(url)
  if (open) return void open.focus()
  let r = remotes.find((x) => x.url === url)
  if (!r) remotes.push((r = { url, name: hostName(url) }))
  r.last = Date.now()
  r.open = true
  save()
  const b = r.bounds, it = r
  const win = new AppWindow({
    width: b?.width ?? 1280, height: b?.height ?? 820, x: b?.x, y: b?.y, minWidth: 800, minHeight: 480, title: r.name,
    backgroundColor: background(), webPreferences: { sandbox: true, contextIsolation: true, spellcheck: true },
  })
  remoteWins.set(url, win)
  const keep = () => { if (!win.isDestroyed() && !win.isFullScreen()) { it.bounds = win.getBounds(); save() } }
  win.on("resize", keep)
  win.on("move", keep)
  win.on("close", () => { if (!quitting) it.open = false; save(true) })
  let retry: ReturnType<typeof setTimeout> | null = null, wait = 5000, failed = false
  const load = () => void win.loadURL(`${url}/`).catch(() => {})
  win.webContents.on("did-start-loading", () => { failed = false })
  win.webContents.on("did-fail-load", (_e, code, _d, _u, main) => {
    if (!main || code === -3 || retry || win.isDestroyed()) return // -3: replaced by another load
    failed = true
    retry = setTimeout(() => { retry = null; if (!win.isDestroyed()) load() }, wait)
    wait = Math.min(wait * 2, 60_000)
  })
  win.webContents.on("did-stop-loading", () => { if (!failed) wait = 5000 })
  win.webContents.on("did-finish-load", () => win.webContents.setZoomFactor(zoom))
  win.on("closed", () => { remoteWins.delete(url); if (retry) clearTimeout(retry); buildMenu() })
  revive(win.webContents, undefined, crashedFor(win, () => it.name))
  hangs(win, () => it.name)
  const follows = followSignin(win.webContents, url, {
    shown: (host) => { if (!win.isDestroyed()) win.setTitle(host ? `${host} · Sign in to ${it.name}` : it.name) },
    stopped: (why) => {
      if (win.isDestroyed()) return
      win.setTitle(it.name)
      void dialog.showMessageBox(win, { type: "warning", message: "Vaultite stopped this sign-in", detail: `${why}. Check the sign-in proxy in front of ${new URL(url).host}.` })
    },
  })
  guard(win, url, follows)
  if (accessLink) void redeemAccessLink(accessLink, url, (at) => askOnce(at, win.webContents.session)).catch(() => false).finally(load)
  else load()
  buildMenu()
}

function askOnce(url: string, session: Session): Promise<{ status: number; location: string | null }> {
  return new Promise((done, failed) => {
    const r = net.request({ url, session, useSessionCookies: true, redirect: "manual", cache: "no-store" })
    r.on("redirect", (status, _method, location) => { r.abort(); done({ status, location }) })
    r.on("response", (res) => { res.on("data", () => {}); res.on("end", () => done({ status: res.statusCode, location: null })) })
    r.on("error", failed)
    r.end()
  })
}

export async function probe(url: string): Promise<{ ok: boolean; signin?: boolean; error?: string }> {
  try { return await reach(url) } catch (e) { return { ok: false, error: UNREACHED.parse(e) } }
}
