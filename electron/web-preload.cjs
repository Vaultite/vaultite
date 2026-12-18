// What a web page tells electron/web.ts: first paint (the app's colour till then, not white), window size, ⌥-click on
// a link; from every frame, keys it left alone, mouse back/forward, typed input it holds, presses, prompt(). Isolated
// world, no Node.
"use strict"
const { contextBridge, ipcRenderer, webFrame } = require("electron")

// A site's -webkit-app-region (ChatGPT's header, for its own desktop app) would drag the app's window, Electron honouring
// every view's: a tab never does, as in Chrome. `initial` (none): `none` itself computes to no-drag, a region per element.
if (process.isMainFrame) webFrame.insertCSS("*, ::before, ::after { -webkit-app-region: initial !important }", { cssOrigin: "user" })

// ⌘F, ⌘G, ⇧⌘G and zoom: the page's first (a doc's own find), the app's once every listener let it be (webkeys.ts BROWSER_KEYS).
const MAC = process.platform === "darwin"
// (only the user's own keys and clicks, here and below: a page's script can't press the app's buttons)
addEventListener("keydown", (e) => {
  if (!e.isTrusted) return
  if ((MAC ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) || e.altKey) return
  const c = e.code
  if (!(c === "KeyF" || c === "KeyG" || c === "Equal" || c === "Minus" || c === "Digit0")) return
  setTimeout(() => {
    if (!e.defaultPrevented) ipcRenderer.send("vaultite:web:key", { key: e.key, code: e.code, meta: e.metaKey, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey })
  })
}, true)
addEventListener("keydown", (e) => {
  if (e.isTrusted && e.key === "Escape" && !e.isComposing) setTimeout(() => { if (!e.defaultPrevented) ipcRenderer.send("vaultite:web:escape") })
}, true)
// A press in a frame from another site ("Sign in with Google"): what it opens is the user's doing, as Chrome counts it.
// The main frame's own presses web.ts hears as input events, which never come from such a frame.
if (!process.isMainFrame) {
  let told = -1e9
  for (const ev of ["pointerdown", "keydown", "touchstart"]) addEventListener(ev, (e) => {
    if (!e.isTrusted || e.timeStamp - told < 250) return
    told = e.timeStamp
    ipcRenderer.send("vaultite:web:input")
  }, true)
}
// prompt(), which Electron answers null at once: the app's question box, the page waiting as in Chrome.
try {
  contextBridge.executeInMainWorld({ func: (ask) => {
    const prompt = { prompt(message = "", value = "") { return ask(String(message), String(value)) } }.prompt
    Object.defineProperty(window, "prompt", { value: prompt, writable: true, configurable: true, enumerable: true })
  }, args: [(message, value) => ipcRenderer.sendSync("vaultite:web:prompt", message.slice(0, 2000), value.slice(0, 2000))] })
} catch { /* Electron's own */ }
// Electron's navigator.permissions says never asked is denied (Google Meet then never asks): webpermissions.ts says prompt.
if (/^https?:/.test(location.href)) {
  try {
    contextBridge.executeInMainWorld({ func: (ask, listen) => {
      const P = window.Permissions
      if (!P || !P.prototype.query) return
      const query = P.prototype.query, live = new Set(), told = new WeakMap()
      const refresh = () => {
        for (const ref of live) {
          const s = ref.deref()
          if (!s) { live.delete(ref); continue }
          const t = told.get(s)
          void ask(t.name).then((now) => { if (now && now !== t.state) { t.state = now; s.dispatchEvent(new Event("change")) } }, () => {})
        }
      }
      listen(refresh)
      const wrapped = { query(desc) {
        return query.call(this, desc).then((status) => {
          const name = String(desc?.name ?? "")
          return ask(name).then((said) => {
            if (!said) return status
            const t = { name, state: said }
            told.set(status, t)
            Object.defineProperty(status, "state", { get: () => t.state, configurable: true, enumerable: true })
            live.add(new WeakRef(status))
            return status
          }, () => status)
        })
      } }.query
      Object.defineProperty(P.prototype, "query", { value: wrapped, writable: true, configurable: true, enumerable: true })
      const md = navigator.mediaDevices && window.MediaDevices && window.MediaDevices.prototype
      if (md && md.getUserMedia) {
        const gum = md.getUserMedia
        const after = { getUserMedia(c) { const r = gum.call(this, c); r.then(refresh, refresh); return r } }.getUserMedia
        Object.defineProperty(md, "getUserMedia", { value: after, writable: true, configurable: true, enumerable: true })
      }
    }, args: [(name) => ipcRenderer.invoke("vaultite:web:permission", String(name)).catch(() => null),
      (fn) => { ipcRenderer.on("vaultite:web:permissions", () => fn()) }] })
  } catch { /* Electron's own answers */ }
}
// (a page never keeps them, as in Chrome. Chromium's own step through the page's history is stopped: with the app's,
// one press went two places)
addEventListener("mouseup", (e) => {
  if (!e.isTrusted || (e.button !== 3 && e.button !== 4)) return
  e.preventDefault()
  ipcRenderer.send("vaultite:web:nav", e.button === 3 ? -1 : 1)
}, true)

// Typed input still in its fields, unsent: told as it starts and ends (web.ts), so the tab isn't archived meanwhile. Only
// what the user typed (trusted input), and only while it's still there (a chat box cleared after Enter isn't).
const typedIn = new Set()
let typed = false
const filled = (el) => el.isConnected && (el.isContentEditable ? !!el.textContent.trim() : !!el.value && el.type !== "hidden")
const recheck = () => {
  for (const el of typedIn) if (!filled(el)) typedIn.delete(el)
  if (typed === typedIn.size > 0) return
  typed = !typed
  ipcRenderer.send("vaultite:web:typed", typed)
}
addEventListener("input", (e) => {
  const el = e.composedPath()[0]
  if (!e.isTrusted || !(el instanceof HTMLElement) || !(el.isContentEditable || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return
  if (el instanceof HTMLInputElement && /^(checkbox|radio|range|color|file|button|submit)$/.test(el.type)) return
  typedIn.add(el.isContentEditable ? el.closest("[contenteditable]:not([contenteditable=false])") ?? el : el)
  recheck()
}, true)
addEventListener("submit", (e) => { for (const el of typedIn) if (e.target instanceof HTMLFormElement && e.target.contains(el)) typedIn.delete(el); setTimeout(recheck) }, true)
for (const ev of ["focusout", "keyup"]) addEventListener(ev, () => { if (typedIn.size) setTimeout(recheck, 50) }, true)

if (process.isMainFrame && /^https?:/.test(location.href)) {
  try {
    new PerformanceObserver((_list, o) => { o.disconnect(); ipcRenderer.send("vaultite:web:painted") }).observe({ type: "paint", buffered: true })
  } catch { /* no paint timing: web.ts goes white once it's loaded */ }
  addEventListener("pageshow", (e) => { if (e.persisted) requestAnimationFrame(() => ipcRenderer.send("vaultite:web:painted")) })
  // (the app's sidebars aren't the page's window: sites take a window much wider than the page for DevTools docked open,
  // and Discord then keeps its sign-in only in memory, gone with the tab)
  try {
    contextBridge.executeInMainWorld({ func: () => {
      const size = (name, get) => Object.defineProperty(window, name, { get, set: () => {}, configurable: true, enumerable: true })
      size("outerWidth", () => window.innerWidth)
      size("outerHeight", () => window.innerHeight + 85)
    } })
  } catch { /* the window's own sizes */ }
  // ⌥-click on a link: Glance, when that plugin is on (web.ts tells), rather than Chromium's download of it.
  let glance = false
  ipcRenderer.on("vaultite:web:glance", (_e, on) => { glance = on === true })
  addEventListener("click", (e) => {
    if (!e.isTrusted || !glance || e.button !== 0 || !e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return
    const a = e.target instanceof Element ? e.target.closest("a[href]") : null
    if (!a || !/^https?:/i.test(a.href)) return
    e.preventDefault()
    e.stopImmediatePropagation()
    ipcRenderer.send("vaultite:web:glance", a.href)
  }, true)
}
