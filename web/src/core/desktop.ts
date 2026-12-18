import type { DictationSource } from "@/core/dictation"
import { notify } from "@/core/notify"
import { isMac, showLabel } from "@/core/platform"
import type { BRIDGE, Bridged } from "../../../core/desktop/ipc.ts"
import type { Lights, LightsFrame, Translucency } from "../../../core/desktop/ipcwindows.ts"
export type { Lights, LightsFrame, Translucency }
export type { UpdateMode } from "../../../core/desktop/ipcupdates.ts"
export type { MenuSnapshot } from "../../../core/desktop/ipcapp.ts"
export type { AppInfo, AppProblem } from "../../../core/desktop/ipcapps.ts"
import type { CloudSession, CloudState, WebDownload, WebPageState } from "../../../core/desktop/ipcweb.ts"
export type { CloudAccount, CloudSession, CloudState, WebDownload, WebPageInfo, WebPageState, WebSite } from "../../../core/desktop/ipcweb.ts"

export type DesktopApi = Bridged<typeof BRIDGE> & {
  desktop: true
  platform?: string
  pathOf: (file: File) => string
  on: (fn: (msg: { type: string; id?: string; bundle?: string; path?: string; url?: string; version?: string; name?: string; auto?: boolean; text?: string | null; label?: string; done?: boolean; restart?: boolean; quiet?: boolean; word?: string; suggestions?: string[] }) => void) => void
  web?: { on: (fn: (msg: WebEvent) => void) => () => void }
  apps?: { on: (fn: (msg: AppEvent) => void) => () => void }
  interfaceSize?: { on: (fn: (zoom: number) => void) => void }
  translucent?: { on: (fn: (t: Translucency) => void) => void }
  dictation?: DictationSource
}

/** Web pages in the desktop app: native views over this window in sessions of their own (logins apart from the app's),
 *  known by number, each a tab's: hidden while it's in the background, ended with it. Older builds ignore tabs. */
export type WebPages = NonNullable<DesktopApi["web"]>
export type WebEvent =
  | { type: "state"; id: number; state: WebPageState }
  /** Page `id` (tab `tab`, logins `profile`) opens `url` in a new tab, a side pane or a glance, in `container` if one was
   *  picked (null: none); `page`: the page made for it, handed to its tab with `engine("web:adopt", page, tab)`. */
  | { type: "open"; id: number; tab: string; url: string; profile: string; how: "background" | "foreground" | "side" | "glance"; container?: string | null; page?: number }
  /** Page `id`'s script opened `url` with nobody clicking: not opened (a popup blocker). */
  | { type: "blocked"; id: number; tab: string; url: string; profile: string }
  /** Tab `tab` closes itself (its page's first load was a download). */
  | { type: "close"; tab: string }
  /** The pointer moved over a page near the window's left or right edge, or just left there (window CSS px). */
  | { type: "pointer"; x: number; y: number }
  /** The pointer is at page `id`'s top edge (`at`; told again while it stays, `now`: it clicked there), or not (`left`:
   *  it left the page there): a hidden page bar slides in. */
  | { type: "top"; id: number; at: boolean; now?: boolean; left?: boolean }
  | { type: "focus"; id: number }
  /** Page `id`'s cursor changed (Electron's name: "pointer", "text"...), shown over it while the window lets the pointer
   *  through. Older builds don't tell it. */
  | { type: "cursor"; id: number; cursor: string }
  | { type: "clip"; id: number }
  | { type: "gone" | "leave"; id: number } | { type: "beside"; id: number; url: string; front: boolean }
  | { type: "block"; id: number; x: number; y: number }
  | { type: "address"; id: number }
  /** Its source asked for (⌥⌘U, its menu): a view-source: address for a tab of its own. */
  | { type: "source"; id: number; url: string }
  | { type: "key"; id: number; key: string; code: string; meta: boolean; ctrl: boolean; alt: boolean; shift: boolean }
  /** The mouse's back (-1) or forward (1) button over a page. */
  | { type: "nav"; id: number; dir: -1 | 1 }
  /** What a find found so far: the match it's at (1-based; 0: none), of how many, `final` once it's done counting. */
  | { type: "found"; id: number; request: number; active: number; matches: number; final: boolean }
  /** A download started, moved on or ended (`event`: this window shows its toast), or left the list (`gone`). Older
   *  builds tell only its end, as `name`, `path` and `ok`. */
  | { type: "download"; download?: WebDownload; event?: "started" | "done"; gone?: number; name?: string; path?: string; ok?: boolean }
  /** An image saved to the vault from a page's menu: its bytes (null: it couldn't be had), its name and type. */
  | { type: "image"; id: number; name: string; mime: string; data: Uint8Array | null; error?: string }
  | { type: "pages" }
  /** An icon came or changed (a data URL; "" when a page's own is its site's again), by its key (`icons`). */
  | { type: "icon"; host: string; icon: string }
  /** A page's notification (its title and body; the page's address and site, and its logins' profile). */
  | { type: "notify"; id: number; profile: string; url: string; site: string; title: string; body: string }
  /** A Claude Code on the web session finished or waits for the user: `url` is the session's page. */
  | { type: "session"; id: number; profile: string; url: string; site: string; kind: "done" | "waiting"; title: string; body: string; account?: { id: string; label: string } }
  /** Claude Code on the web's sessions changed (`cloud`); older builds tell only the sessions. */
  | ({ type: "cloud" } & Partial<CloudState> & { sessions: CloudSession[] })
  /** Something a feature of the browser engine tells (electron/browser/engine.ts `tell`): its own `type`. */
  | { type: `engine:${string}`; [k: string]: unknown }
/** Other Mac apps' windows in the desktop app's tabs (see electron/apps.ts): kept right behind the window, under a
 *  part of the page left see-through. Rects are the page's CSS pixels. */
export type AppWindows = NonNullable<DesktopApi["apps"]>
/** A shown window closed (or its app quit), was retitled or changed desktop; or an app in a tab made a new window. */
export type AppEvent = { type: "gone"; wid: number } | { type: "title"; wid: number; title: string }
  /** A shown window left the desktop (Space) on screen, or came back. */
  | { type: "here"; wid: number; here: boolean }
  | { type: "window"; bundle: string; wid: number; title: string }
  /** A window came in front with its app (a link opened in it, ⌘Tab) while no tab shows it: a tab that has it is to be
   *  shown. */
  | { type: "front"; wid: number }
  /** The window stopped letting the pointer through (it left the holes, or none has an app behind it). */
  | { type: "through"; on: false }

export const desktop: DesktopApi | null = window.vaultite ?? null
/** The desktop app's web pages, or null (a browser, an app build from before the Browser). */
export const webPages: WebPages | null = desktop?.web ?? null
/** The desktop app's other apps' windows, or null (a browser, an app build from before App windows). */
export const appWindows: AppWindows | null = desktop?.apps ?? null

let takes = 0, takenFrom: number | null = null
export const keyboardTakes = () => takes
export const pageTakenSince = (n: number) => (takes > n ? takenFrom : null)

// Chromium moves the keyboard between native views silently: every focus asks the main process for it back.
if (webPages?.take) {
  const take = webPages.take, focus = HTMLElement.prototype.focus
  HTMLElement.prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
    focus.call(this, options)
    if (document.activeElement === this) void take().then((id) => { if (typeof id === "number") { takes++; takenFrom = id } }, () => {})
  }
}

/** In the desktop app: the window, as it prints, saved as a PDF where the user picks (Export to PDF). `undefined` in a
 *  browser (or an app build without it): print instead; null: the user cancelled. */
export async function savePdf(name: string): Promise<string | null | undefined> {
  if (!desktop?.printToPDF) return undefined
  const p = await desktop.printToPDF(name)
  if (p) notify(`Saved ${p.split("/").pop()}`, { action: desktop.revealPdf ? { label: showLabel, run: () => desktop.revealPdf!(p) } : undefined })
  return p
}

/** Before recording: in the desktop app, macOS's permission for the microphone (false: refused). Browsers ask
 *  themselves, so true there. */
export const askMicrophone = async () => (desktop?.microphone ? desktop.microphone().catch(() => true) : true)

/** In the desktop app, the Mac's notification (`title`, a line of `body`): resolves true when the user clicks it (the
 *  window then comes to the front), false when it's dismissed; null in a browser, or an app build without it. */
export const systemNotify = (title: string, body = ""): Promise<boolean> | null =>
  desktop?.notify ? desktop.notify(title, body).catch(() => false) : null

export const floatGhost = desktop?.dragGhost ? (look: Parameters<NonNullable<DesktopApi["dragGhost"]>>[0]) => desktop!.dragGhost!(look).catch(() => false) : null

export const raiseWindow = desktop?.raiseWindow ? (popout: string | null, focus = false) => desktop!.raiseWindow!(popout, focus).catch(() => false) : null

/** The window as a PNG (base64), or null: a browser, or a build without it. */
export const captureWindow = (): Promise<{ png: string; width: number; height: number } | null> =>
  desktop?.capture ? desktop.capture().catch(() => null) : Promise.resolve(null)

const lightsDrawnByPage = document.documentElement.dataset.lights === "drawn"
export const hasLights = lightsDrawnByPage || (isMac && !!desktop?.lights)
if (hasLights && !lightsDrawnByPage) document.documentElement.dataset.lights = "native"
let frame: LightsFrame | null = null
export const lightsFrame = () => frame
export const showLights = (at: Lights | null): Promise<void> => lightsDrawnByPage ? drawLights(at)
  : isMac && desktop?.lights ? desktop.lights(at).then((f) => { if (f && typeof f === "object" && f.zoom > 0) frame = f }, () => {}) : Promise.resolve()
const MACOS_26_LIGHTS: LightsFrame = { zoom: 1, inset: 16, width: 14, height: 14, size: 14, pitch: 23 }
function drawLights(at: Lights | null) {
  frame = MACOS_26_LIGHTS
  let el = document.querySelector<HTMLElement>("body > [data-lights-drawn]")
  if (!el) {
    el = document.createElement("span")
    el.dataset.lightsDrawn = ""
    el.setAttribute("aria-hidden", "true")
    el.append(...[0, 1, 2].map(() => document.createElement("i")))
    el.style.setProperty("--light-size", `${MACOS_26_LIGHTS.size}px`)
    el.style.setProperty("--light-pitch", `${MACOS_26_LIGHTS.pitch}px`)
    document.body.append(el)
  }
  el.toggleAttribute("data-shown", !!at)
  if (at) { el.style.left = `${MACOS_26_LIGHTS.inset + at.x}px`; el.style.top = `${at.mid - MACOS_26_LIGHTS.height / 2}px` }
  return Promise.resolve()
}

export const bareWindow = (on: boolean) => { void desktop?.bare?.(on).catch(() => false) }

/** The desktop app's Look up and spell checker (the editor's menu): null in a browser or a build without them. */
export const lookUp = desktop?.lookUp && isMac ? desktop.lookUp : null
type Spelled = { word: string; suggestions: string[] }
let waiting: ((s: Spelled | null) => void)[] = []
export const spellingHeard = (s: Spelled | null) => { const w = waiting; waiting = []; w.forEach((f) => f(s)) }
/** The spell checker sees a right-click only once the page leaves it to the system (not prevented): `at` answers
 *  what it said of the word under it (null: nothing came), `learn` adds a word to its dictionary. */
export const spelling = desktop?.learnWord ? {
  at: () => new Promise<Spelled | null>((ok) => { waiting.push(ok); setTimeout(() => ok(null), 300) }),
  learn: desktop.learnWord,
} : null

/** The Dock's icon in the desktop app (electron/appmenu.ts): null in a browser or a build without it. */
export const dockIcon = () => desktop?.dock ?? null

/** Something from outside the vault (an absolute path: /x, Windows' C:/x), opened in the desktop app. */
export { isOutside } from "../../../core/fileprops.ts"

export const hasFiles = (dt: DataTransfer | null) => !!dt && [...dt.types].includes("Files")
