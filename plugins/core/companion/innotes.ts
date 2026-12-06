import fs from "node:fs"
import { z } from "zod"
import { byUser, OpError } from "../../../core/plugins.ts"
import "./wiring.ts"
import { plugin } from "./self.ts"
import { str } from "./settings.ts"
import { asking, did, MAX_TEXT, key, setAgent } from "./state.ts"
import { place, fold } from "./bubbles.ts"
import { cut } from "./edits.ts"
import { AS, LINE, who } from "./args.ts"

const Card = z.looseObject({ id: z.string(), title: z.string(), state: z.string() })

export function openTaskLine(src: string, line: number, text: string) {
  const lines = src.split("\n"), open = (l: string | undefined) => !!l && /^\s*(?:[-*+]|\d+[.)])\s+\[ \]\s/.test(l) && (!text || l.includes(text))
  if (open(lines[line - 1])) return line - 1
  const all = lines.flatMap((l, i) => (open(l) ? [i] : []))
  return all.length === 1 ? all[0] : -1
}

const queues = new Map<string, Promise<unknown>>()
function oneAtATime<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const run = (queues.get(key) ?? Promise.resolve()).then(fn, fn), tail = run.catch(() => {})
  queues.set(key, tail)
  void tail.then(() => { if (queues.get(key) === tail) queues.delete(key) })
  return run
}

plugin.op({
  id: "companion.do",
  cli: "companion do",
  summary: "Do it: hand a task to a worker, as the Do it on a task line does: a line of a note goes in progress ([/]), and the worker ticks it when it's done.",
  help: `What a user's tap on Do it runs: a line of a note (path, line; text, its words, finds it if it moved), or only words. The worker
starts at once through companion handoff.

  vau companion do --path Notes/Trip.md --line 12
  vau companion do --text "Compare the two flights in Notes/Trip.md"`,
  kind: "write",
  lock: false,
  params: { path: { type: "string", format: "path", description: "the note the task is in (Notes/Trip.md)" }, line: { type: "integer", minimum: 1, description: "its line, from 1" },
    text: { type: "string", description: "the task's words; without a path, all there is to go on" } },
  run: async (p, ctx) => {
    const rel = str(p.path), words = str(p.text).trim()
    if (!rel && !words) throw new OpError("say what: a note's path and line, or the task's text")
    const got = rel ? await oneAtATime(`do:${rel}`, async () => {
      const src = fs.readFileSync(plugin.vault.abs(rel), "utf8"), i = openTaskLine(src, Number(p.line) || 0, words), lines = src.split("\n")
      if (i < 0) throw new OpError(`no open task ${words ? `"${cut(words, 60)}" ` : ""}at line ${p.line} of ${rel}`, 404)
      const line = lines[i]
      let before = ""
      for (let k = i - 1; k >= 0 && src.indexOf(before + line) !== src.lastIndexOf(before + line); k--) before = `${lines[k]}\n${before}`
      const mark = { old: before + line, new: before + line.replace("[ ]", "[/]") }
      await ctx.op("file.edit", { path: rel, ...mark }).catch(() => { throw new OpError(`that task was just handed over, or changed: ${cut(line.trim(), 60)}`, 409) })
      return { line, at: i + 1, mark }
    }) : null
    const line = got?.line ?? "", at = got?.at ?? 0, mark = got?.mark ?? null
    const said = rel ? line.replace(/^\s*(?:[-*+]|\d+[.)])\s+\[ \]\s+/, "") : words
    const task = rel
      ? [`Do this task from the note ${rel} (line ${at}): ${said}`, "Read the note first: it's the context. When it's fully done, mark the line done (tasks_complete, or `[x]` with vau edit). If it needs the user (a decision, a sign-in, anything outward like a post or a message), leave it open and say what you need."].join("\n\n")
      : [`Do this: ${said}`, "If it needs the user (a decision, a sign-in, anything outward like a post or a message), stop and say what you need."].join("\n\n")
    try {
      return Card.parse(await ctx.op("companion.handoff", { task, say: `On it: ${cut(said, 60)}`, title: cut(said, 80) }))
    } catch (e) {
      if (mark) await ctx.op("file.edit", { path: rel, old: mark.new, new: mark.old }).catch(() => {})
      throw e
    }
  },
  text: (r) => `Handed off (${r.id}): "${r.title}", ${r.state}.`,
  did: (p) => ({ action: "run", text: `Do it: ${JSON.stringify(cut(str(p.text) || `${str(p.path)}:${p.line}`, 60))}` }),
})

plugin.op({
  id: "companion.pass",
  cli: "companion pass",
  summary: "Let what you were handed pass, saying why in a few words: the user sees it by your cursor's seen tick.",
  help: `When you choose not to act on a moment (not for you, they're still writing), rather than ending your turn in silence.

  vau companion pass "not for me"
  vau companion pass "waiting for you to finish"`,
  kind: "read",
  params: { reason: { type: "string", required: true, description: "why, in a few words (lower case, no period)" }, as: AS },
  args: ["reason"],
  run: async (p) => {
    const name = who(p), why = cut(str(p.reason).trim().replace(/[.\s]+$/, ""), 40)
    did(name, "pass", undefined, why)
    asking.delete(key(name))
    setAgent(name, { seen: true, ...(why ? { why } : {}) })
    return { why }
  },
  text: () => "Passed: end your turn.",
})

plugin.op({
  id: "companion.place",
  cli: "companion place",
  summary: "Put an agent's bubble in the note, as its words: after the paragraph it was said by (the user's call, Put in note).",
  kind: "write",
  lock: false,
  params: { id: { type: "string", required: true, description: "the bubble (a say's id)" } },
  args: ["id"],
  run: async (p, ctx) => {
    if (!byUser(ctx.who)) throw new OpError("only the user moves an agent's words (Put in note on its bubble)", 403)
    return await place(str(p.id))
  },
  text: (r) => `Put in ${r.path} at line ${r.line}.`,
})

plugin.op({
  id: "companion.fold",
  cli: "companion fold",
  summary: "Show what an agent wrote in a note as its bubble instead (the app takes its lines out of the note): the user's call.",
  kind: "write",
  lock: false,
  params: { as: { type: "string", required: true, description: "the agent that wrote it" }, path: { type: "string", required: true, format: "path", description: "the note" },
    line: LINE, text: { type: "string", required: true, description: "what it wrote" } },
  run: async (p, ctx) => {
    if (!byUser(ctx.who)) throw new OpError("only the user moves an agent's words (Fold into a bubble)", 403)
    const n = fold(str(p.as), str(p.path), Number(p.line) || 1, str(p.text).slice(0, MAX_TEXT))
    return { id: n.id }
  },
  text: (r) => `Folded into bubble ${r.id}.`,
})
