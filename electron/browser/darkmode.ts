// Dark pages: while the app's look is dark, pages follow it (a dark one, by its site or the vault's style for it, keeps
// its own look): Chromium's auto dark mode over the DevTools protocol, plus the theme's tint (darkcolors.ts) on light pages.
import { ipcMain, type Session } from "electron"
import { fileURLToPath } from "node:url"
import { AUTO_BG, solidInk, textFill, tintFilter } from "./darkcolors.ts"
import { cdp, type CdpParams } from "./cdp.ts"
import { DARK } from "./pagewire.ts"
import { canvasChanged, canvasFrom, eachPage, eachSession, handle, type EnginePage, type EngineWindow } from "./engine.ts"

const PRELOAD = fileURLToPath(new URL("./darkmode-preload.cjs", import.meta.url))

type Choice = ReturnType<typeof DARK.parse>
const NONE: Choice = { on: false, look: "theme", bg: "#000000", fg: "#ffffff", off: [] }
const choices = new Map<number, Choice>()
let lastChoice = NONE
/** A window's; pages outside one (a sign-in popup) follow the last told. */
const choiceOf = (win?: EngineWindow | null) => (win && choices.get(win.id)) || lastChoice

/** A page as dark pages see it: where its main frame is (or is going), whether that site is dark itself (its main frame
 *  says), what the protocol was told (a load since may undo it), its telling now, its other sites' frames (auto-attached). */
type State = { p: EnginePage; url: string; native: boolean; applied: string; stale: boolean; busy: boolean; again: boolean
  frames: Set<string>; attached: boolean }
const states = new Map<number, State>() // by the page's id
const byContents = new Map<number, State>() // by its contents' id

const hostOf = (url: string) => {
  try {
    const u = new URL(url)
    return u.protocol === "https:" || u.protocol === "http:" ? u.hostname.toLowerCase().replace(/^www\./, "") : ""
  } catch { return "" }
}
const onSite = (list: string[], host: string) => list.some((s) => host === s || host.endsWith(`.${s}`))
/** Whether pages at `host` go dark: a web page, not turned off for. (A site's style is judged page by page, as the page
 *  looks with it: Docs' editor dark by its style, its sign-in and error pages light, darkened.) */
const darkens = (c: Choice, host: string) => c.on && !!host && !onSite(c.off, host)

// ---------- the sheet ----------

// Auto dark misses canvas pixels and the black ink of inline SVG line diagrams.
const CANVAS = `invert(${(1 - AUTO_BG).toFixed(4)}) hue-rotate(180deg)`
const BLACK = '[fill="black" i], [fill="#000"], [fill="#000000"], [fill="rgb(0,0,0)"], [fill="rgb(0, 0, 0)"]'
const OUTLINE = '[fill="none"], [style*="fill:none"], [style*="fill: none"]'
const sheets = new Map<string, { css: string; bg: string; paperFilter: string }>()
function themedOf({ bg, fg, ink }: Choice) {
  const key = JSON.stringify([bg, fg, ink]), had = sheets.get(key)
  if (had) return had
  const tint = tintFilter(bg, fg)
  const accent = ink ? `h1 { -webkit-text-fill-color: ${solidInk(ink.h1)} }
h2 { -webkit-text-fill-color: ${solidInk(ink.h2)} }
h3 { -webkit-text-fill-color: ${solidInk(ink.h3)} }
a:any-link:not([role="button"]) {
  -webkit-text-fill-color: ${textFill(fg, ink.muted, ink.link)};
  text-decoration-color: color-mix(in srgb, ${ink.link} 35%, transparent);
}
a:any-link:hover { -webkit-text-fill-color: ${solidInk(fg)}; text-decoration-color: ${ink.link} }` : ""
  const css = `html { -webkit-text-fill-color: ${textFill(fg, ink?.muted ?? fg)} }
${accent}
canvas { filter: ${CANVAS} ${tint} !important }
svg:has(> text:is(${BLACK})):has(> path:is(${OUTLINE})):not(:has(image, foreignObject)) { filter: ${CANVAS} ${tint} }`
  if (sheets.size > 20) sheets.clear()
  const theme = { css, bg, paperFilter: `${CANVAS} brightness(1.4) contrast(1.065) ${tint}` }
  sheets.set(key, theme)
  return theme
}

function frameChoice(s: State | undefined, url: string, main: boolean) {
  const c = choiceOf(s?.p.win)
  if (!darkens(c, hostOf(main ? url : s?.url ?? url))) return null
  if (!main && (c.look !== "theme" || s?.native)) return { css: "" }
  if (c.look !== "theme") return { css: "", bg: "#121212" }
  return themedOf(c)
}

// ---------- the DevTools protocol: prefers-color-scheme and auto dark, the page's and its other sites' frames ----------

/** What page `s` should be told: "" nothing, "media" prefers dark (a site dark itself), "auto" that and auto dark. */
const wanted = (s: State) => (!darkens(choiceOf(s.p.win), hostOf(s.url)) ? "" : s.native ? "media" : "auto")
const commands = (want: string): [string, CdpParams][] => [
  ["Emulation.setEmulatedMedia", { features: want ? [{ name: "prefers-color-scheme", value: "dark" }] : [] }],
  ["Emulation.setAutoDarkModeOverride", want === "auto" ? { enabled: true } : {}],
]
const AUTO_ATTACH = { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }

/** Tells page `s` what it wants, one telling at a time: two at once could end with the older's last command (auto dark
 *  off after the newer turned it on, the tint left over a light page). */
async function apply(s: State) {
  if (s.busy) { s.again = true; return }
  s.busy = true
  try {
    do {
      s.again = false
      if (s.p.wc.isDestroyed()) return
      const want = wanted(s), stale = s.stale
      // (never attaching to a page that was never darkened: the protocol costs nothing there)
      if (want === s.applied && (!want || !stale)) continue
      s.stale = false
      try {
        for (const [m, params] of commands(want)) await cdp(s.p.wc, m, params)
        if (want && !s.attached) { s.attached = true; await cdp(s.p.wc, "Target.setAutoAttach", AUTO_ATTACH) }
        s.applied = want
        for (const id of s.frames) void toFrame(s, id, want)
      } catch {
        // (its DevTools open: tried again as the next load commits, or the choice changes)
        s.applied = "?"
        return
      }
    } while (s.again)
  } finally { s.busy = false }
}
/** A frame of another site (its own process: the page's overrides don't reach it). */
async function toFrame(s: State, session: string, want: string) {
  const dbg = s.p.wc.debugger
  try { for (const [m, params] of commands(want)) await dbg.sendCommand(m, params, session) } catch { /* gone */ }
}
function watchFrames(s: State) {
  const dbg = s.p.wc.debugger
  dbg.on("message", (_e, method, params: { sessionId?: string; targetInfo?: { type?: string } }) => {
    if (method === "Target.attachedToTarget" && params.sessionId && params.targetInfo?.type === "iframe") {
      const id = params.sessionId
      s.frames.add(id)
      void dbg.sendCommand("Target.setAutoAttach", AUTO_ATTACH, id).catch(() => {})
      if (s.applied && s.applied !== "?") void toFrame(s, id, s.applied)
    } else if (method === "Target.detachedFromTarget" && params.sessionId) s.frames.delete(params.sessionId)
  })
  // (detached, as a page's DevTools can: the overrides are gone with it)
  dbg.on("detach", () => { s.applied = ""; s.attached = false; s.frames.clear() })
}

// ---------- pages and their frames ----------

const sessions = new Set<Session>()
eachSession((ses) => {
  sessions.add(ses)
  ses.registerPreloadScript({ type: "frame", filePath: PRELOAD })
})

/** Every frame of page `s` hears what it applies now. */
function tellFrames(s: State) {
  if (s.p.wc.isDestroyed()) return
  for (const fr of s.p.wc.mainFrame.framesInSubtree) {
    try { if (/^https?:/i.test(fr.url)) fr.send("vaultite:darkmode:set", frameChoice(s, fr.url, fr === s.p.wc.mainFrame)) } catch { /* a frame going away */ }
  }
}

eachPage((p) => {
  const s: State = { p, url: p.url, native: false, applied: "", stale: false, busy: false, again: false, frames: new Set(), attached: false }
  const wcId = p.wc.id
  states.set(p.id, s)
  byContents.set(wcId, s)
  p.wc.once("destroyed", () => { states.delete(p.id); byContents.delete(wcId) })
  watchFrames(s)
  // (before the site answers: its first paint is dark already. Taken as light till its main frame says: a dark page
  // darkened a moment shows little, a light one not darkened would flash)
  const going = (url: string) => {
    if (!hostOf(url)) return
    s.url = url
    s.native = false
    void apply(s)
    canvasChanged(p.id)
  }
  p.wc.on("did-start-navigation", (d) => { if (d.isMainFrame && !d.isSameDocument) going(d.url) })
  p.wc.on("did-redirect-navigation", (d) => { if (d.isMainFrame) going(d.url) })
  // (told again as each load commits: a commit can undo Chromium's auto dark override, in the same frame host too, and a
  // new one (another site's process) never had it. Told only as it starts, the page came out light, tinted)
  p.wc.on("did-navigate", () => { s.stale = true; void apply(s) })
  going(p.url)
})

/** The colour under a darkened page: the theme's background (a dark site's own canvas, a light one's tinted). */
canvasFrom((id) => {
  const s = states.get(id), c = choiceOf(s?.p.win)
  return s && darkens(c, hostOf(s.url)) ? c.bg : null
})

// (sync: the preload applies it before the page's first paint)
ipcMain.on("vaultite:darkmode:frame", (e, url, main) => {
  e.returnValue = typeof url === "string" && sessions.has(e.sender.session) ? frameChoice(byContents.get(e.sender.id), url, main === true) : null
})
/** A main frame found its page dark of itself (or not, any more). */
ipcMain.on("vaultite:darkmode:dark", (e, dark) => {
  const s = byContents.get(e.sender.id)
  if (!s || typeof dark !== "boolean" || e.senderFrame !== s.p.wc.mainFrame) return
  if (s.native === dark) return
  s.native = dark
  void apply(s)
  tellFrames(s)
})


/** The window's dark pages (the app's stylestate.ts): its pages follow at once, no reload. */
handle("darkmode:set", (win, x) => {
  const c = DARK.parse(x)
  const id = win.id, was = choices.get(id)
  if (was && JSON.stringify(was) === JSON.stringify(c)) return
  if (!was) win.once("closed", () => choices.delete(id))
  choices.set(id, lastChoice = c)
  for (const s of states.values()) if (s.p.win === win) {
    void apply(s)
    tellFrames(s)
    canvasChanged(s.p.id)
  }
})
