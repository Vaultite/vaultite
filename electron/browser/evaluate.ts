import type { WebContents } from "electron"
import { z } from "zod"
import { cdp, cdpAnswer } from "./cdp.ts"
import { EVALUATED } from "./cdpwire.ts"
import { messageOf } from "./messageof.ts"
import { forgetWorld, worldOf } from "./pagetree.ts"

export const AS_JSON = `function () {
  let left = 20000
  const seen = new WeakSet(), cut = (s, n) => (s.length > n ? s.slice(0, n) + "…" : s)
  const list = (v) => v instanceof Set || (typeof NodeList !== "undefined" && v instanceof NodeList) || (typeof HTMLCollection !== "undefined" && v instanceof HTMLCollection)
  const conv = (v, depth) => {
    if (v === undefined || v === null) return null
    if (typeof v === "function") return "[function " + (v.name || "anonymous") + "]"
    if (typeof v === "bigint" || typeof v === "symbol") return String(v)
    if (typeof v === "number") return Number.isFinite(v) ? v : String(v)
    if (typeof v !== "object") return v
    if (seen.has(v)) return "[circular]"
    if (--left < 0 || depth > 12) return "[…]"
    seen.add(v)
    if (typeof Node !== "undefined" && v instanceof Node) return v instanceof Element ? cut(v.outerHTML, 4000) : v instanceof Document ? "[document " + v.title + "]" : cut(v.textContent || "", 4000)
    if (v instanceof Map) return Object.fromEntries([...v].map(([k, x]) => [String(k), conv(x, depth + 1)]))
    if (list(v)) return [...v].map((x) => conv(x, depth + 1))
    if (v instanceof Date) return Number.isNaN(v.getTime()) ? "Invalid Date" : v.toISOString()
    if (v instanceof Error || v instanceof RegExp) return String(v)
    if (ArrayBuffer.isView(v)) return [...new Uint8Array(v.buffer, v.byteOffset, Math.min(v.byteLength, 10000))]
    if (Array.isArray(v)) return v.map((x) => conv(x, depth + 1))
    if (typeof v.toJSON === "function") { try { return conv(v.toJSON(), depth + 1) } catch {} }
    const out = {}
    for (const k of Object.keys(v)) { try { out[k] = conv(v[k], depth + 1) } catch { out[k] = "[unreadable]" } }
    return out
  }
  return JSON.stringify(conv(this, 0)) ?? "null"
}`
const JSON_TEXT = z.object({ result: z.object({ value: z.string().optional() }) })
const MAX = 100_000
const WORLD = "vaultite-evaluate"

export function thrown(text: string, description: string | undefined) {
  const first = (description ?? text).split("\n").filter((l) => !/^\s+at /.test(l)).join(" ").trim().slice(0, 500)
  return `the expression threw ${first || "an error"}`
}
const valueOf = (v: z.infer<typeof EVALUATED>["result"]) => (v.type === "undefined" ? "null" : JSON.stringify(v.unserializableValue ?? v.value ?? null))

export async function evaluateIn(wc: WebContents, code: string, ms: number): Promise<string> {
  const contextId = await worldOf(wc, WORLD)
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_r, fail) => {
    timer = setTimeout(() => {
      void cdp(wc, "Runtime.terminateExecution").catch(() => {})
      fail(new Error(`the expression took over ${ms / 1000} s: it was stopped, so the page answers again. Make it time itself out, or wait in steps (browser wait)`))
    }, ms)
  })
  // replMode (top-level await, a const declared again in a later call) awaits the statements, not a promise they end with.
  const ran = cdpAnswer(wc, EVALUATED, "Runtime.evaluate", { contextId, expression: code, replMode: true, awaitPromise: true, objectGroup: WORLD, silent: true })
    .then((r) => (r.result.subtype === "promise" && r.result.objectId ? cdpAnswer(wc, EVALUATED, "Runtime.awaitPromise", { promiseObjectId: r.result.objectId }) : r))
  try {
    const r = await Promise.race([ran, late]).catch((e) => {
      if (!/context|target closed|frame/i.test(messageOf(e))) throw e
      forgetWorld(wc, WORLD)
      throw new Error("the page went to another address (or closed) while the expression ran: run it again on the page it's at now")
    })
    const failed = r.exceptionDetails
    if (failed) throw new Error(thrown(failed.text, failed.exception?.description ?? z.string().optional().catch(undefined).parse(failed.exception?.value)))
    const json = r.result.objectId
      ? (await cdpAnswer(wc, JSON_TEXT, "Runtime.callFunctionOn", { objectId: r.result.objectId, functionDeclaration: AS_JSON, returnByValue: true, silent: true })).result.value ?? "null"
      : valueOf(r.result)
    return json.length > MAX ? `${json.slice(0, MAX)}… (cut short)` : json
  } finally {
    clearTimeout(timer)
    void cdp(wc, "Runtime.releaseObjectGroup", { objectGroup: WORLD }).catch(() => {})
  }
}
