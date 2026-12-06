// Dictation: dictation.swift hears the microphone for a window or the menu-bar helper, one session at a time.
import { app, systemPreferences } from "electron"
import { z } from "zod"
import { spawn, type ChildProcess } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import type { AppWindow } from "./appwindow.ts"
import { dictationSwift, parakeetModel } from "./dictation-build.ts"
import { replacer } from "../core/dictationtext.ts"
import { pickMic, type Devices, type MicPick } from "./miclogic.ts"
import type { Keeping } from "./dictationkeep.ts"
import { messageOf } from "./browser/messageof.ts"
import type { Json } from "./linehelper.ts"
import { objectOr, opt } from "./ipcwire.ts"
import type { DICTATION } from "../core/desktop/ipcdictation.ts"
import type { Served } from "../core/desktop/ipcrow.ts"

let helper: ChildProcess | null = null
let starting: Promise<ChildProcess> | null = null
const WORDS = opt(z.string()), N = opt(z.number()), FLAG = opt(z.boolean())
const DEVICE = z.object({ uid: z.string(), name: z.string(), transport: z.string(), input: z.boolean(), output: z.boolean() })
const LINE = z.looseObject({ type: z.string(), id: N, text: WORDS, reason: WORDS, code: WORDS, message: WORDS, name: WORDS, why: WORDS, missing: FLAG, bluetooth: FLAG,
  v: N, data: WORDS, apple: FLAG, parakeet: FLAG, locale: WORDS, devices: opt(z.array(z.unknown()).transform((ds) => ds.flatMap((d) => DEVICE.safeParse(d).data ?? []))),
  input: WORDS, output: WORDS })
export type DictationMessage = z.infer<typeof LINE>
type Command = { cmd: string; [k: string]: Json }
export type DictationSink = { tell: (m: DictationMessage) => void; win?: AppWindow
  audio?: (pcm: Buffer) => void }
let owner: DictationSink | null = null
let idle: ReturnType<typeof setTimeout> | null = null
const IDLE_MS = 15 * 60_000
let sid = 0
let checked: ((msg: Pick<DictationMessage, "apple" | "parakeet" | "locale">) => void)[] = []
let devices: Devices | null = null
let listed: (() => void)[] = []
const deviceWatchers = new Set<(d: Devices) => void>()
export const onAudioDevices = (fn: (d: Devices) => void) => { deviceWatchers.add(fn); if (devices) fn(devices); return () => deviceWatchers.delete(fn) }
let heldMic = ""

const binary = () => dictationSwift.binary(path.join(app.getPath("userData"), "bin"))

function start(): Promise<ChildProcess> {
  if (helper && helper.exitCode === null && !helper.killed) return Promise.resolve(helper)
  starting ??= binary().then((bin) => {
    const child = spawn(bin, [], { stdio: ["pipe", "pipe", "ignore"] })
    let buf = ""
    child.stdout!.on("data", (b: Buffer) => {
      buf += b.toString()
      for (let i; (i = buf.indexOf("\n")) >= 0;) {
        const line = buf.slice(0, i)
        buf = buf.slice(i + 1)
        let msg: unknown
        try { msg = JSON.parse(line) } catch { continue }
        const m = LINE.safeParse(msg)
        if (m.success) heard(m.data)
      }
    })
    child.on("error", () => { if (child.exitCode === null && !child.killed) child.kill(); child.emit("exit") })
    child.stdin!.on("error", () => {})
    child.once("exit", () => {
      if (helper !== child) return
      helper = null
      devices = null
      heldMic = ""
      for (const done of checked.splice(0)) done({ apple: false, parakeet: false })
      if (owner) tell({ type: "error", code: "helper", message: "Dictation stopped unexpectedly" }, { type: "end", reason: "error" })
      keeping?.end("error")
      keeping = null
      owner = null
    })
    helper = child
    return child
  }).finally(() => { starting = null })
  return starting
}

function send(cmd: Command) { if (TEXT) return typed(cmd); helper?.stdin?.write(JSON.stringify(cmd) + "\n") }

const TEXT = process.env.VAULTITE_QUIET ? process.env.VAULTITE_DICTATION_TEXT : undefined
function typed(cmd: Command) {
  const id = sid, words = () => { try { return fs.readFileSync(TEXT!, "utf8").trim() } catch { return "" } }
  if (cmd.cmd === "start") return void setTimeout(() => { if (sid === id) heard({ type: "pending", id, text: words() }) }, 300)
  if (cmd.cmd !== "stop" && cmd.cmd !== "cancel") return
  if (cmd.cmd === "stop") { heard({ type: "final", id, text: words() }); heard({ type: "pending", id, text: "" }) }
  heard({ type: "end", id, reason: cmd.cmd })
}

let swap: [RegExp, string][] = []
const swapped = (m: DictationMessage) => (swap.length && (m.type === "pending" || m.type === "final") && m.text !== undefined
  ? { ...m, text: swap.reduce((x, [re, to]) => x.replace(re, to), m.text) } : m)
function tell(...msgs: DictationMessage[]) {
  const o = owner
  if (o) for (const m of msgs) o.tell(swapped(m))
}
const sinks = new WeakMap<AppWindow, DictationSink>()
function sinkOf(win: AppWindow) {
  let s = sinks.get(win)
  if (!s) {
    const sink: DictationSink = { win, tell: (m) => { if (!win.isDestroyed()) win.webContents.send("vaultite:dictation", m) } }
    sinks.set(win, sink)
    win.on("closed", () => { if (owner === sink) { send({ cmd: "cancel" }); keeping?.end("closed"); keeping = null; owner = null } })
    s = sink
  }
  return s
}

function heard(m: DictationMessage) {
  if (m.type === "engines") { for (const done of checked.splice(0)) done(m); return }
  if (m.type === "devices") {
    devices = { devices: m.devices ?? [], input: m.input ?? "", output: m.output ?? "" }
    for (const done of listed.splice(0)) done()
    for (const fn of deviceWatchers) fn(devices)
    return
  }
  if (m.type === "mic-held") { heldMic = m.name ?? ""; return }
  if (m.type === "mic-released") { heldMic = ""; return }
  if (m.type === "ready" || (m.id !== undefined && m.id !== sid)) return
  if (m.type === "audio") return void owner?.audio?.(Buffer.from(m.data ?? "", "base64"))
  tell(m)
  if (keeping && (m.type === "final" || m.type === "pending")) {
    const text = swapped(m).text ?? ""
    if (m.type === "final") keeping.words(text, !!owner?.win && !owner.win.isDestroyed())
    else keeping.pending(text)
  }
  if (m.type === "end") {
    keeping?.end(m.reason ?? "")
    keeping = null
    owner = null
    if (idle) clearTimeout(idle)
    rest()
  }
}

async function engines(language: string) {
  if (TEXT) return { apple: true, locale: language || "en-US", parakeet: false }
  try { await start() } catch (e) { return { apple: false, parakeet: false, why: messageOf(e) } }
  const r = await new Promise<Pick<DictationMessage, "apple" | "parakeet" | "locale">>((done) => {
    checked.push(done)
    send({ cmd: "check", language })
    setTimeout(() => { checked = checked.filter((d) => d !== done); done({ apple: false, parakeet: false }) }, 10_000)
  })
  const model = r.parakeet ? parakeetModel() : null
  return { apple: !!r.apple, locale: r.locale, parakeet: !!model, ...(r.parakeet && !model ? { why: "no-model" } : {}) }
}

let serverOf: (win?: AppWindow) => number | null = () => null
export const setDictationServer = (f: typeof serverOf) => { serverOf = f }

type Cloud = { url: string; key: string; model?: string; languages: string[]; name: string }
const PAIR = z.tuple([z.string(), z.string()]).rest(z.unknown()).transform(([a, b]): [string, string] => [a, b])
const CLOUD_ANSWER = z.object({
  url: z.string().optional().catch(undefined), key: z.string().optional().catch(undefined), model: z.string().optional().catch(undefined),
  provider: z.string().catch("soniox").default("soniox"), name: z.string().catch("Soniox").default("Soniox"),
  languages: z.array(z.string()).optional().catch(undefined), why: z.string().optional().catch(undefined),
  terms: z.array(z.unknown()).catch([]), replacements: z.array(z.unknown()).catch([]), keep: z.unknown().optional(),
}).catch({ terms: [], replacements: [], provider: "soniox", name: "Soniox" })
type Words = { terms: string[]; replacements: [string, string][] }
let lastWords: Words & { keep?: boolean } = { terms: [], replacements: [] }
export const expectedWords = () => lastWords
async function cloudFor(sink: DictationSink, language: string): Promise<{ cloud?: Cloud; provider?: string; why?: string; keep?: boolean } & Words> {
  const port = serverOf(sink.win)
  if (!port) return lastWords
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/dictation/cloud`, { headers: { "X-Vaultite-Client": "app/desktop" }, signal: AbortSignal.timeout(2000) })
    const c = CLOUD_ANSWER.parse(r.ok ? await r.json() : {})
    const terms = c.terms.flatMap((t) => (typeof t === "string" ? [t] : []))
    const replacements = c.replacements.flatMap((x) => { const pair = PAIR.safeParse(x); return pair.success ? [pair.data] : [] })
    if (r.ok) lastWords = { terms, replacements, keep: c.keep !== false }
    const words = lastWords
    if (!c.url || !c.key) return { why: c.why ?? (r.ok ? undefined : `Vaultite's server answered ${r.status}`), ...words }
    // (Soniox switches between the hinted languages on its own)
    const said = c.languages?.length ? c.languages : [language, ...app.getPreferredSystemLanguages()]
    const languages = [...new Set(said.map((l) => l.split(/[-_]/)[0].toLowerCase()).filter((l) => /^[a-z]{2,3}$/.test(l)))].slice(0, 6)
    const url = new URL(c.url, `ws://127.0.0.1:${port}/`).href
    return { cloud: { url, key: c.key, model: c.model, languages, name: c.name }, provider: c.provider, ...words }
  } catch (e) { return { why: `Vaultite's server didn't answer (${e instanceof Error && e.name === "TimeoutError" ? "timed out" : messageOf(e)})`, ...lastWords } }
}

export const termsOf = (terms: string[]) => [...new Set(terms.filter((w) => !!w.trim()).map((w) => w.trim().slice(0, 100)))].slice(0, 100)

const starts = new Set<() => void>()
export const onDictating = (fn: () => void) => { starts.add(fn); return () => starts.delete(fn) }

const DICTATE = z.object({ engine: WORDS, language: WORDS, silence: opt(z.coerce.number()), keep: FLAG, tap: FLAG, microphone: WORDS, hold: FLAG, where: z.unknown().optional() })
export type DictateOptions = z.infer<typeof DICTATE>
const ROAM = z.object({ pending: WORDS, held: FLAG, free: FLAG, start: FLAG })
async function listedDevices(ms = 400) {
  if (devices || !helper) return devices
  await new Promise<void>((done) => { listed.push(done); setTimeout(done, ms) })
  return devices
}
const rest = () => { idle = setTimeout(() => { idle = null; if (!owner && !keeps.size) stopDictation() }, IDLE_MS) }
export const keeps = new Set<unknown>()
export async function helperDevices() {
  if (TEXT) return null
  try { await start() } catch { return null }
  if (!owner && !idle) rest()
  return listedDevices(3000)
}
export async function dictate(sink: DictationSink, opts: DictateOptions): Promise<{ ok: boolean; code?: string; message?: string; engine?: string; why?: string; mic?: MicPick }> {
  let engine = opts.engine === "parakeet" ? "parakeet" : "apple"
  const language = opts.language ?? ""
  if (process.env.VAULTITE_QUIET && !process.env.VAULTITE_DICTATION_FILE && !TEXT) return { ok: false, code: "quiet" }
  const [allowed, { cloud, provider, why, terms, replacements, keep }] = await Promise.all([process.env.VAULTITE_DICTATION_FILE || TEXT ? true : systemPreferences.askForMediaAccess("microphone"), cloudFor(sink, language)])
  if (!allowed) return { ok: false, code: "permission" }
  for (const fn of starts) fn()
  let model = engine === "parakeet" ? parakeetModel() : null
  if (engine === "parakeet" && !model) {
    if (!cloud) return { ok: false, code: "model" }
    engine = "apple"
    model = null
  }
  try { if (!TEXT) await start() } catch (e) { return { ok: false, code: "helper", message: messageOf(e) } }
  if (idle) { clearTimeout(idle); idle = null }
  const file = !!(process.env.VAULTITE_QUIET && (process.env.VAULTITE_DICTATION_FILE || TEXT))
  const mic = file ? undefined : pickMic(opts.microphone, await listedDevices())
  if (owner && owner !== sink) { tell({ type: "end", reason: "elsewhere" }); keeping?.end("elsewhere") }
  owner = sink
  keeping = keep !== false && opts.where ? (list ?? await loadList()).keepFor(sink, opts.where) : null
  swap = replacer(replacements.map(([s, w]) => `${s}: ${w}`))
  send({ cmd: "start", id: ++sid, engine, language, model: model ?? "", silence: opts.silence ?? 0, ...(cloud ? { cloud } : {}), ...(opts.tap ? { tap: true } : {}),
    ...(mic ? { mic: [mic.uid, ...mic.fallback].filter(Boolean), hold: opts.hold === true } : {}),
    words: termsOf(terms),
    ...(opts.keep === true ? { record: path.join(app.getPath("logs"), "dictation-last.wav") } : {}),
    ...(file ? { file: process.env.VAULTITE_DICTATION_FILE } : {}) })
  if (why && !cloud) tell({ type: "fallback", message: why })
  return { ok: true, engine: cloud ? provider : engine, ...(why && !cloud ? { why } : {}), ...(mic ? { mic } : {}) }
}
export const releaseMic = () => { heldMic = ""; send({ cmd: "release" }) }
export const micHeld = () => heldMic
export const stopFor = (sink: DictationSink, cancel = false) => { if (owner === sink) send({ cmd: cancel ? "cancel" : "stop" }) }
export const freeFor = (sink: DictationSink) => { if (owner === sink) send({ cmd: "free" }) }
export const handOver = (from: DictationSink, to: DictationSink) => {
  if (owner !== from) return false
  owner = to
  if (keeping && list) { keeping.end("moved"); keeping = list.keepFor(to, { kind: "app" }) }
  return true
}
export type Roam = z.infer<typeof ROAM>
let roamer: { take: (win: AppWindow, sink: DictationSink, o: Roam) => boolean; stop: () => boolean } | null = null
export const onRoam = (r: typeof roamer) => { roamer = r }
export const dictating = () => owner
export { engines as dictationEngines }

export const dictationHandlers: Served<typeof DICTATION, AppWindow> = {
  "dictation:engines": (_win, language) => engines(typeof language === "string" ? language : ""),
  "dictation:start": (win, o) => (roamer?.stop() ? { ok: false, code: "roaming" } : dictate(sinkOf(win), objectOr(DICTATE).parse(o))),
  "dictation:roam": (win, o) => roamer?.take(win, sinkOf(win), objectOr(ROAM).parse(o)) ?? false,
  "dictation:free": (win) => freeFor(sinkOf(win)),
  "dictation:stop": (win) => stopFor(sinkOf(win)),
  "dictation:cancel": (win) => stopFor(sinkOf(win), true),
  "dictation:microphones": (win, watch) => import("./mics.ts").then((m) => m.microphones(win, watch)),
}

let keeping: Keeping | null = null
let list: typeof import("./dictationlist.ts") | null = null
const loadList = async () => (list ??= await import("./dictationlist.ts"))
export const keptLanded = (sink: DictationSink, o: { to: string; name?: string; text?: string; inbox?: boolean }) => list?.keptLanded(sink, o)

export function stopDictation() {
  if (idle) { clearTimeout(idle); idle = null }
  const h = helper
  helper = null
  owner = null
  if (h && h.exitCode === null) { h.stdin?.end(); setTimeout(() => { if (h.exitCode === null) h.kill() }, 3000) }
}
