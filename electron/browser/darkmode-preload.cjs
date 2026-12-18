// Dark pages in each frame (electron/browser/darkmode.ts): a main frame finds whether its page is dark itself, before its
// first paint and as it loads, and tints itself while it isn't. Isolated world, no Node.
"use strict"
const { ipcRenderer, webFrame } = require("electron")

if (/^https?:/.test(location.href)) {
  const main = window.top === window
  /** What the engine says applies here (null: dark pages are off for this site). */
  let choice = null
  /** Whether the page is dark of itself, and what the engine was last told (light till then, as it takes it). */
  let dark = false, told = false
  let key = "", sheet = ""
  const put = (css) => {
    if (css === sheet) return
    if (key) webFrame.removeInsertedCSS(key)
    // (author CSS, which Chromium orders first: a layer's !important beats the page's own. Not the user's origin, which
    // Electron can't take out again)
    key = css ? webFrame.insertCSS(`@layer vaultite-dark {\n${css}\n}`) : ""
    sheet = css
  }
  const show = () => put(choice && !(main && dark) ? choice.css : "")

  let ctx = null
  /** A colour as the browser draws it (any syntax: oklch(), color-mix()), [r, g, b, a] 0-255. */
  const rgba = (c) => {
    ctx ??= new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = "transparent"
    ctx.fillStyle = c
    ctx.fillRect(0, 0, 1, 1)
    return ctx.getImageData(0, 0, 1, 1).data
  }
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const luminance = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
  const fill = (el) => { const c = rgba(getComputedStyle(el).backgroundColor); return c[3] > 128 ? c : null }
  // A small nearest-neighbour sample distinguishes flat, white-backed screenshots from photos and transparent art.
  function whitePaper(img) {
    const ctx = new OffscreenCanvas(32, 32).getContext("2d", { willReadFrequently: true })
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(img, 0, 0, 32, 32)
    const pixels = new Uint32Array(ctx.getImageData(0, 0, 32, 32).data.buffer)
    const colors = new Set()
    let white = 0
    for (const pixel of pixels) {
      if (pixel >>> 24 !== 255) return false
      if (pixel === 0xffffffff) white++
      colors.add(pixel)
    }
    return white > pixels.length * 0.6 && white < pixels.length && colors.size < 100
  }
  const sampled = new WeakMap()
  function screenshot(img) {
    if (!img.complete || img.naturalWidth < 400 || img.naturalHeight < 200 || !img.src || img.src !== img.currentSrc) return false
    const url = new URL(img.src)
    if (url.origin !== location.origin || !/\.png$/i.test(url.pathname)) return false
    const cached = sampled.get(img)
    if (cached?.src === img.src) return cached.white
    let white = false
    try { white = whitePaper(img) } catch { /* tainted or undecodable */ }
    sampled.set(img, { src: img.src, white })
    return white
  }
  function screenshotRules() {
    const slides = []
    for (let i = 0; i < 16; i++) {
      const img = document.images[i]
      if (!img) break
      if (screenshot(img)) slides.push(`img[src="${CSS.escape(img.getAttribute("src"))}"]`)
    }
    return slides.length ? `${slides.join(",")} { filter: ${choice.paperFilter} }` : ""
  }
  let paper = ""
  function clearPaper() {
    if (paper) webFrame.removeInsertedCSS(paper)
    paper = ""
  }
  const pale = (c) => c && c[3] === 255 && Math.min(c[0], c[1], c[2]) >= 220
  function surfaceSelector(el) {
    if (el.id) return "#" + CSS.escape(el.id)
    if (el.parentElement !== document.body) return ""
    return `body > ${CSS.escape(el.localName)}:nth-child(${Array.prototype.indexOf.call(document.body.children, el) + 1})`
  }
  function pageSurfaces() {
    const body = document.body, root = document.documentElement
    const surfaces = (main && !dark) || pale(fill(root)) ? ["html"] : []
    if (body && pale(fill(body))) surfaces.push("body")
    for (let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2); el && el !== root && el !== body; el = el.parentElement) {
      if (!pale(fill(el))) continue
      const r = el.getBoundingClientRect()
      if (r.width < innerWidth * 0.6 || r.height < innerHeight * 0.75) continue
      const selector = surfaceSelector(el)
      if (selector) surfaces.push(selector)
    }
    return surfaces
  }
  function pagePaper() {
    const surfaces = pageSurfaces()
    const background = surfaces.length ? `${surfaces.join(",")} { background-color: ${choice.bg} !important }` : ""
    const rules = background + (main && !dark && choice.paperFilter ? screenshotRules() : "")
    return rules ? webFrame.insertCSS(`@layer vaultite-dark { ${rules} }`) : ""
  }
  function ownDark() {
    const root = document.documentElement, body = document.body
    let c = (body && fill(body)) || fill(root)
    if (!c && body) {
      for (let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2); el && el !== body && el !== root; el = el.parentElement) {
        if ((c = fill(el))) break
      }
    }
    if (c) return luminance(c) < 0.2
    const scheme = getComputedStyle(root).colorScheme
    return /dark/.test(scheme) && (!/light/.test(scheme) || matchMedia("(prefers-color-scheme: dark)").matches)
  }
  const barHex = (c) => {
    if (c[3] !== 255 || (choice && luminance(c) >= 0.2)) return ""
    return "#" + Array.from(c.slice(0, 3), (v) => v.toString(16).padStart(2, "0")).join("")
  }
  // Sample below thin progress bars. Even at zero opacity they can intercept every hit at the very top.
  function edgeAt(x) {
    for (let el = document.elementFromPoint(innerWidth * x, 8); el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      const color = barHex(rgba(getComputedStyle(el).backgroundColor))
      if (color) return color
    }
    return ""
  }
  function barColor() {
    // Computed colours on a light page Chromium darkened are still light. Keep the app's dark bar there.
    if (choice && !dark) return ""
    const middle = edgeAt(0.5), left = edgeAt(0.2)
    if (middle && middle === left) return middle
    const right = edgeAt(0.8)
    if (right && (right === middle || right === left)) return right
    for (const meta of document.head?.querySelectorAll('meta[name="theme-color" i]') ?? []) {
      if (meta.media && !matchMedia(meta.media).matches) continue
      const color = barHex(rgba(meta.content))
      if (color) return color
    }
    return barHex(rgba(getComputedStyle(document.body).backgroundColor)) || barHex(rgba(getComputedStyle(document.documentElement).backgroundColor))
  }
  let lastColor = ""
  function check() {
    if (!document.documentElement || (main && !document.body && document.readyState === "loading")) return
    clearPaper()
    if (!main) {
      if (choice?.bg) paper = pagePaper()
      return
    }
    if (choice) {
      let d = dark
      try { d = ownDark() } catch { return }
      if (d !== dark) { dark = d; show() }
      if (choice.bg) paper = pagePaper()
      if (d !== told) { told = d; ipcRenderer.send("vaultite:darkmode:dark", d) }
    }
    if (!document.body) return
    const color = barColor()
    if (color !== lastColor) { lastColor = color; ipcRenderer.send("vaultite:web:bar-color", color) }
  }

  const take = (c) => {
    choice = c && typeof c === "object" && typeof c.css === "string" ? c : null
    show()
    if (!main) return
    clearPaper()
    // Chromium can paint the root while the response is still streaming its head, before the first body sample.
    if (choice && !document.body) paper = webFrame.insertCSS(`@layer vaultite-dark {
      html, body { background-color: ${choice.bg} !important }
    }`)
  }
  try { take(ipcRenderer.sendSync("vaultite:darkmode:frame", location.href, main)) } catch { /* none */ }
  ipcRenderer.on("vaultite:darkmode:set", (_e, c) => { take(c); check() })
  // (a site style arriving or changing after the page loaded can make it dark, or light again: judged as it now looks)
  ipcRenderer.on("vaultite:sitestyles:css", () => requestAnimationFrame(check))

  if (!main) {
    document.addEventListener("DOMContentLoaded", check, { once: true })
  } else {
    let pending = false
    const beforePaint = () => {
      if (pending) return
      pending = true
      requestAnimationFrame(() => { pending = false; check() })
    }
    let timer = 0
    const schedule = () => {
      if (!timer) timer = setTimeout(() => { timer = 0; beforePaint() }, 100)
    }
    const theme = { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-color-mode"] }
    const changes = new MutationObserver(() => choice ? beforePaint() : schedule())
    const observePage = () => {
      if (!document.body && document.readyState === "loading") return requestAnimationFrame(observePage)
      if (document.documentElement) changes.observe(document.documentElement, theme)
      if (document.body) changes.observe(document.body, { ...theme, childList: document.readyState !== "complete" })
      if (document.head) changes.observe(document.head, { subtree: true, childList: true, attributeFilter: ["content", "media"] })
      check()
    }
    requestAnimationFrame(observePage)
    document.addEventListener("DOMContentLoaded", observePage, { once: true })
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", schedule)
    addEventListener("resize", schedule)
    addEventListener("pageshow", (e) => { if (e.persisted) { lastColor = ""; schedule() } })
    addEventListener("load", () => { observePage(); setTimeout(check, 1000) }, { once: true })
    try { navigation.addEventListener("navigatesuccess", () => requestAnimationFrame(check)) } catch { /* no Navigation API */ }
  }
}
