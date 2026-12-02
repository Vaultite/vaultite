import fs from "node:fs"
import path from "node:path"
import { performance } from "node:perf_hooks"

type UiOpen = { action: "open"; path: string; newTab?: boolean; split?: "right" }
export type Driver = {
  main<T, A = null>(fn: (e: typeof Electron.CrossProcessExports, arg: A) => T | Promise<T>, a?: A): Promise<T>
  ui(body: UiOpen): Promise<Response>
  page<T>(url: string, code: string): Promise<T | null>
  app<T>(code: string): Promise<T>
}
type Ev = { t: number; k: "size"; x: number; w: number; h: number } | { t: number; k: "show" | "hide" | "start" | "commit" }
type Frame = { t: number; w: number; h: number }
type Seen = { url: string; ev: Ev[]; frames: Frame[]; film: (Frame & { jpg: string })[] }
declare global { var vaultiteSizes: Record<number, Seen> | undefined }
export type Opened = { how: string; commitMs: number; shownMs: number; rightFrameMs: number; wrongFrames: number; size: string; laidOut: string; resized: number }

const now = () => performance.timeOrigin + performance.now()
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const LINKS = ["tab", "busy", "side", "behind"]
export const openerPage = (site: string, real: string[]) => `<!doctype html><html><head><meta charset="utf-8"><title>Opener</title></head>
<body style="font:16px -apple-system,sans-serif;padding:24px">${[...LINKS.map((k) => `<p><a id="${k}" target="_blank" href="${site}/late-${k}">Open ${k}</a></p>`),
  ...real.map((u, i) => `<p><a id="real${i}" target="_blank" href="${u}">Real ${i}</a></p>`)].join("")}</body></html>`

const record = (a: Driver, film: boolean) => a.main(({ app, WebContentsView }, film) => {
  if (globalThis.vaultiteSizes) return
  const sz: Record<number, Seen> = globalThis.vaultiteSizes = {}
  const T = () => performance.timeOrigin + performance.now()
  const of = (wc: Electron.WebContents) => (sz[wc.id] ??= { url: "", ev: [], frames: [], film: [] })
  const P: Electron.WebContentsView = WebContentsView.prototype
  const bounds = P.setBounds, visible = P.setVisible
  P.setBounds = function (this: Electron.WebContentsView, b) { if (!this.webContents.isDestroyed()) of(this.webContents).ev.push({ t: T(), k: "size", x: b.x, w: b.width, h: b.height }); bounds.call(this, b) }
  P.setVisible = function (this: Electron.WebContentsView, v) { if (!this.webContents.isDestroyed()) of(this.webContents).ev.push({ t: T(), k: v ? "show" : "hide" }); visible.call(this, v) }
  const RAF = `if (!window.__szf) { window.__szf = []; const f = (t) => { window.__szf.push({ t: performance.timeOrigin + t, w: innerWidth, h: innerHeight }); if (window.__szf.length < 900) requestAnimationFrame(f) }; requestAnimationFrame(f) }`
  app.on("web-contents-created", (_e, wc) => {
    wc.on("did-start-navigation", (d) => {
      if (!d.isMainFrame) return
      of(wc).ev.push({ t: T(), k: "start" })
      if (/^https?:/.test(d.url) && !of(wc).url) of(wc).url = d.url
    })
    wc.on("did-navigate", () => { of(wc).ev.push({ t: T(), k: "commit" }); void wc.executeJavaScriptInIsolatedWorld(1999, [{ code: RAF }]).catch(() => {}) })
    if (film) wc.on("did-start-navigation", (d) => {
      if (!d.isMainFrame || !/late-|youtube/.test(d.url) || of(wc).film.length) return
      of(wc).film.push({ t: T(), w: 0, h: 0, jpg: "" })
      wc.beginFrameSubscription(false, (img) => {
        const s = of(wc).film, z = img.getSize()
        if (s.length < 40) s.push({ t: T(), w: z.width, h: z.height, jpg: img.resize({ width: Math.round(z.width / 4) }).toJPEG(70).toString("base64") })
      })
    })
  })
}, film)

const seen = (a: Driver, url: string) => a.main<Seen | null, string>(async ({ webContents }, url) => {
  const sz = globalThis.vaultiteSizes ?? {}
  const id = Object.keys(sz).map(Number).filter((i) => sz[i].url.startsWith(url)).at(-1)
  if (id === undefined) return null
  const wc = webContents.fromId(id)
  const frames: Frame[] = wc && !wc.isDestroyed() ? await wc.executeJavaScriptInIsolatedWorld(1999, [{ code: "window.__szf || []" }]).catch(() => []) : []
  return { ...sz[id], frames }
}, url)

const onWindow = (s: Seen) => s.ev.flatMap((e) => (e.k === "size" && e.x > -10000 ? [{ t: e.t, at: `${e.w}x${e.h}`, w: e.w, h: e.h }] : []))
type Sized = ReturnType<typeof onWindow>
const commitAfter = (s: Seen, t0: number) => {
  const start = s.ev.find((e) => e.k === "start" && e.t >= t0) ?? s.ev.filter((e) => e.k === "start").at(-1)
  return s.ev.find((e) => e.k === "commit" && e.t >= (start?.t ?? 0))?.t ?? 0
}
function layouts(sized: Sized, commit: number) {
  const laidOut = sized.filter((x) => x.t <= commit).at(-1)?.at ?? sized[0].at
  let resized = 0, was = laidOut
  for (const x of sized) if (x.t > commit && x.at !== was) { resized++; was = x.at }
  return { laidOut, resized }
}
function judge(how: string, s: Seen | null, t0: number): Opened {
  const sized = s ? onWindow(s) : [], last = sized.at(-1)
  const show = s?.ev.find((e) => e.k === "show" && e.t >= t0 && sized.some((b) => b.t <= e.t))
  if (!s || !last || !show) return { how, commitMs: NaN, shownMs: NaN, rightFrameMs: NaN, wrongFrames: NaN, size: "", laidOut: "", resized: NaN }
  const after = s.frames.filter((f) => f.t >= show.t), right = after.findIndex((f) => Math.abs(f.w - last.w) <= 1 && Math.abs(f.h - last.h) <= 1)
  const commit = commitAfter(s, t0)
  return { how, commitMs: Math.round(commit - t0), shownMs: Math.round(show.t - t0), rightFrameMs: right < 0 ? NaN : Math.round(after[right].t - t0),
    wrongFrames: right < 0 ? after.length : right, size: last.at, ...layouts(sized, commit) }
}

const click = (a: Driver, opener: string, id: string, keys: ("shift" | "meta")[]) => a.main(async ({ webContents }, { opener, id, modifiers }) => {
  const wc = webContents.getAllWebContents().find((w) => w.getURL().startsWith(opener))
  if (!wc) return false
  const at: { x: number; y: number } = await wc.executeJavaScript(`(() => { const r = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect(); return { x: Math.round(r.left + 8), y: Math.round(r.top + r.height / 2) } })()`)
  wc.sendInputEvent({ type: "mouseMove", ...at })
  wc.sendInputEvent({ type: "mouseDown", ...at, button: "left", clickCount: 1, modifiers })
  wc.sendInputEvent({ type: "mouseUp", ...at, button: "left", clickCount: 1, modifiers })
  return true
}, { opener, id, modifiers: keys })

export async function lateSize(a: Driver, site: string, real: string[], film: string) {
  await record(a, !!film)
  const opener = `${site}/late-opener`, out: Opened[] = []
  for (const u of real) { await a.ui({ action: "open", path: `view:web/${u}`, newTab: true }); await wait(6000) }
  await a.ui({ action: "open", path: `view:web/${opener}`, newTab: true })
  for (let i = 0; i < 100 && !(await a.page(opener, "document.readyState === 'complete'")); i++) await wait(100)
  const back = async () => { await a.ui({ action: "open", path: `view:web/${opener}` }); await wait(800) }
  for (const n of [1, 2, 3]) {
    const url = `${site}/late-typed${n}`, t0 = now()
    await a.ui({ action: "open", path: `view:web/${url}`, newTab: true })
    await wait(2500)
    out.push(judge(`typed address ${n}`, await seen(a, url), t0))
    await back()
  }
  await a.ui({ action: "open", path: `view:web/${site}/late-beside`, split: "right" })
  await wait(1500)
  const one = async (how: string, id: string, url: string, { keys = [], busy = 0, switchTo }: { keys?: ("shift" | "meta")[]; busy?: number; switchTo?: string } = {}) => {
    const t0 = now()
    if (!(await click(a, opener, id, keys))) { out.push(judge(how, null, 0)); return }
    if (busy) void a.app(`{ const e = Date.now() + ${busy}; while (Date.now() < e); }`)
    await wait(switchTo ? 1500 : busy + 4000)
    const t1 = now()
    if (switchTo) { await a.ui({ action: "open", path: `view:web/${switchTo}` }); await wait(3000) }
    const s = await seen(a, url)
    out.push(judge(how, s, switchTo ? t1 : t0))
    if (film && s?.film.length) saveFilm(film, how, s)
    await back()
  }
  await one("link, into its pane", "tab", `${site}/late-tab`)
  await one("link, the app busy 1 s", "busy", `${site}/late-busy`, { busy: 1000 })
  await one("link beside (shift)", "side", `${site}/late-side`, { keys: ["shift"] })
  await one("link behind (cmd), switched to", "behind", `${site}/late-behind`, { keys: ["meta"], switchTo: `${site}/late-behind` })
  for (const [i, u] of real.entries()) await one(`${new URL(u).host}, the app busy 1.5 s`, `real${i}`, u, { busy: 1500 })
  return out
}

function saveFilm(dir: string, how: string, s: Seen) {
  const d = path.join(dir, how.replace(/\W+/g, "-").replace(/-$/, ""))
  fs.mkdirSync(d, { recursive: true })
  for (const f of s.film.slice(1)) fs.writeFileSync(path.join(d, `${String(Math.round(f.t - s.film[0].t)).padStart(5, "0")}ms-${f.w}x${f.h}.jpg`), Buffer.from(f.jpg, "base64"))
}
