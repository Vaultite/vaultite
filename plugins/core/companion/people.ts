import type { IncomingMessage } from "node:http"
import type { RawData } from "ws"
import type { ServedSocket } from "../../../core/plugins.ts"
import { readText } from "../../../core/vault.ts"
import { anchorLine, changed, type Comment, listen } from "@plugins/comments/api"
import { profileOf } from "./profiles.ts"
import "./sync.ts"
import { plugin } from "./self.ts"
import { agentSetting, ownName, nameOf } from "./settings.ts"
import { agents, type Guest, send, offered, key, addressee, did, setAgent, wroteAt } from "./state.ts"
import { addMoment } from "./intake.ts"
import { co } from "./windows.ts"
import { messageFrom } from "./rooms.ts"

const PEOPLE = ["blue", "green", "purple", "teal", "pink", "indigo"]
const tintFor = (name: string) => PEOPLE[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PEOPLE.length]

export function mentioned(text: string): string | undefined {
  const names = new Set([key(ownName()), "companion", key(nameOf(agentSetting())), ...agents.keys(), ...Object.keys(offered())])
  for (const m of text.matchAll(/(?<![\w@./])@([\w-]+)/g)) if (names.has(key(m[1])) || (m[1].includes("-") && profileOf(m[1], offered()))) return addressee(m[1])
  return undefined
}
export function lineOf(c: Comment) {
  try { return anchorLine(readText(plugin.vault.abs(c.path!)), c) ?? c.line } catch { return c.line }
}
export function askIn(c: Comment, to: string, selection: string, from?: IncomingMessage) {
  c.ask = to
  changed(c)
  addMoment({ kind: "ask", for: to, item: c.id, path: c.path, line: lineOf(c), text: c.text, ...(selection ? { selection } : {}) }, from)
}

const unlisten = listen({
  added: ({ comment: c, selection, from }) => {
    const to = c.by === "user" && c.text ? mentioned(c.text) : undefined
    if (to) askIn(c, to, selection, from)
  },
  answered: ({ comment: n, verdict, text, from }) => {
    if (n.kind === "proposal") return void addMoment({ kind: verdict, for: n.agent, item: n.id, path: n.path, line: n.line, text }, from)
    if (n.by) {
      const to = n.by === "user" && verdict === "reply" && text ? mentioned(text) ?? n.ask : undefined
      if (!to) return
      if (n.ask !== to) { n.ask = to; changed(n) }
      return void addMoment({ kind: "reply", for: to, item: n.id, path: n.path, line: lineOf(n), text }, from)
    }
    addMoment({ kind: verdict, for: n.agent, item: n.id, path: n.path, line: n.line, text: verdict === "reply" ? text : n.text, ...(n.kind === "suggestion" ? { selection: n.find, to: n.replace } : {}) }, from)
  },
  wrote: ({ comment: c, name, how }) => {
    did(name, how === "pending" ? "propose" : how === "reply" ? "comment" : how)
    const at = { path: c.path, line: c.line, find: c.find }
    if (how === "pending") wroteAt(name, at); else setAgent(name, at)
  },
})
plugin.onUnload(unlisten)

/** A guest's app's socket, as the share's gateway checked them: typing with the owner in the notes they share. */
plugin.provide("companion:guest", (ws: ServedSocket, g: Guest) => {
  co.add(ws, { who: g.who, name: g.name, tint: tintFor(g.name), edits: g.role === "edit", see: g.see, may: g.may, slow: g.slow })
  send(ws, { t: "state", mode: "quiet", name: "", agents: [], notes: [], said: [] })
  ws.on("message", (data: RawData) => {
    const m = messageFrom(data)
    if (!m) return
    let rel: string | null = null
    try { rel = typeof m.path === "string" ? g.at(m.path) : null } catch {}
    co.heard(ws, m, rel)
  })
})
