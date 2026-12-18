import crypto from "node:crypto"
import { app, type Event, type WebContents, type WebPreferences } from "electron"
import type { AppWindow } from "./appwindow.ts"
import { mayOpen, mayPicture } from "./browser/engine.ts"
import { pictureOf } from "./browser/shade.ts"
import { type Page, pages, shows, stateOf } from "./webbase.ts"
import { end, restore } from "./weblife.ts"
import { make } from "./webpage.ts"
import { prefsOf } from "./websession.ts"
import { setAdmit } from "./webtickets.ts"

type Ticket = { win: AppWindow; url: string; profile: string; card: string; used: boolean; came: (p: Page) => void; failed: (e: Error) => void; page: Promise<Page> }
const NO_HISTORY_BEFORE_A_RESTORE = ""
const TICKET_MS = 10_000, PICTURE_MS = 1500
const tickets = new Map<string, Ticket>()
const guests = new WeakMap<WebContents, Ticket>()
let coming: Ticket | null = null

export function ticket(win: AppWindow, url: string, profile: string, card: string): string {
  const id = crypto.randomUUID()
  let came: Ticket["came"] = () => {}, failed: Ticket["failed"] = () => {}
  const page = new Promise<Page>((ok, no) => { came = ok; failed = no })
  page.catch(() => {})
  tickets.set(id, { win, url, profile, card, used: false, came, failed, page })
  setTimeout(() => { tickets.delete(id); failed(new Error("its card went away")) }, TICKET_MS).unref()
  return id
}
export async function pageOfTicket(win: AppWindow, id: string) {
  const t = tickets.get(id)
  if (!t || t.win !== win) throw new Error("no such card")
  const p = await t.page
  return { id: p.id, state: stateOf(p) }
}

setAdmit((embedder, prefs, params) => {
  const t = tickets.get(params.partition ?? "")
  if (!t || t.used || t.win.isDestroyed() || t.win.webContents !== embedder || !mayOpen(t.profile)) return false
  t.used = true
  for (const k of Object.keys(prefs)) Reflect.deleteProperty(prefs, k)
  const mine: WebPreferences & { disablePopups: boolean } = { ...prefsOf(t.profile), disablePopups: false, autoplayPolicy: "document-user-activation-required" }
  Object.assign(prefs, mine)
  params.src = NO_HISTORY_BEFORE_A_RESTORE
  coming = t
  const attached = (_e: Event, guest: WebContents) => {
      if (guests.get(guest) !== t) return
    embedder.off("did-attach-webview", attached)
    arrive(t, guest)
  }
  embedder.on("did-attach-webview", attached)
  return true
})
// Electron makes the guest within will-attach-webview's own call, so the next one made is the one let in.
app.on("web-contents-created", (_e, wc) => {
  if (wc.getType() !== "webview" || !coming) return
  guests.set(wc, coming)
  coming = null
  shut(wc)
})

function arrive(t: Ticket, guest: WebContents) {
  if (!mayOpen(t.profile)) { t.failed(new Error("this container is locked")); guest.close(); return }
  const p = make(t.win, t.url, t.profile, t.card, { card: guest })
  p.holds = 1
  t.came(p)
}

const refuse = () => { throw new Error("the window can't do that to a page") }
const SHUT = ["executeJavaScript", "insertCSS", "removeInsertedCSS", "insertText", "send", "sendToFrame", "sendInputEvent", "setUserAgent", "printToPDF"]
// Electron calls the element's methods on the guest for any script of the window's page: what reaches into a signed-in
// page is refused, so main uses wc.mainFrame and CDP.
function shut(guest: WebContents) {
  guest.setMaxListeners(30)
  for (const name of SHUT) Object.defineProperty(guest, name, { value: refuse })
  const load = guest.loadURL.bind(guest)
  Object.defineProperty(guest, "loadURL", { value: (url: string, o?: Electron.LoadURLOptions) => (shows(url) ? load(url, o) : Promise.reject(new Error("only http and https pages"))) })
}

export async function cardPicture(p: Page, url: string): Promise<Uint8Array | null> {
  const wc = p.view.webContents
  if (!p.card || p.fresh || p.error || p.crashed || wc.isDestroyed() || !shows(wc.getURL()) || !mayPicture(p.profile)) return null
  const img = await Promise.race([pictureOf(wc, () => wc.capturePage()).catch(() => null), new Promise<null>((r) => setTimeout(r, PICTURE_MS, null).unref())])
  if (!img || img.isEmpty() || !mayPicture(p.profile)) return null
  const { width, height } = img.getSize()
  await (await restore()).keepFrame(p.tab, img, { url, profile: p.profile, width, height })
  return img.toJPEG(85)
}

export async function closeCard(p: Page, url: string) {
  const shot = await cardPicture(p, url).catch(() => null)
  if (pages.has(p.id)) end(p)
  return shot
}
