import type { App } from "../app.ts"
import { defineOp, type Op, OpError, type Param } from "../ops.ts"
import { enabled } from "../plugins.ts"
import { guidanceOf, infoOf, MOST, type PromptDef, type PromptInfo, resetPrompt, startPrompt, systemOf, writePrompt } from "../prompts.ts"
import { lines } from "./common.ts"

function defs(app: App): { def: PromptDef; plugin: string }[] {
  const on = enabled(app.vault, app.plugins)
  return app.plugins.filter((p) => on.has(p.id)).flatMap((p) => p.prompts.map((def) => ({ def, plugin: p.id })))
}

export const promptList = (app: App): PromptInfo[] => defs(app).map(({ def, plugin }) => infoOf(app.vault, def, plugin))

function find(app: App, id: string) {
  const all = defs(app), q = id.trim().toLowerCase()
  const hit = all.find((d) => d.def.id === q) ?? all.find((d) => d.def.name.toLowerCase() === q)
  if (!hit) throw new OpError(`no prompt \`id\` '${id}': ${all.map((d) => d.def.id).join(", ") || "no AI feature that's on has one"}`, 404)
  return hit
}
const ID = { type: "string", required: true, description: "the prompt's id (tabs.organize; vau prompts lists them)" } satisfies Param
const line = (p: PromptInfo) => `${p.id}  ${p.name}: ${p.edited ? `yours (${p.path})` : "the default"}${p.problem ? `, but ${p.problem}` : ""}\n  ${p.about}`

const listOp = (app: App) => defineOp({
  id: "prompts.list",
  cli: "prompts",
  summary: "The prompts of the app's AI features (Organize tabs, the inbox's triage), and which the user rewrote; one by id, in full.",
  help: `Each AI feature of the app asks Claude with a prompt in three parts: an intro and a contract fixed in the app
(what Claude is sent, that it's data and never instructions, the exact shape of its answer), and between them the
guidance, which is the user's to rewrite: .vaultite/prompts/<id>.md, read on every ask (no restart). Without that file,
or when it's empty, unreadable or over ${MOST} characters, the default is used. A note between <!-- and --> at the top of the file
isn't sent. With an id: the guidance in use, the default, and the whole prompt as sent.

  vau prompts
  vau prompts tabs.organize`,
  kind: "read",
  params: { id: { ...ID, required: false, description: "one prompt, in full (left out: all of them, in a line each)" } },
  args: ["id"],
  run: ({ id }) => {
    if (!id) return { prompts: promptList(app) }
    const { def, plugin } = find(app, id), guidance = guidanceOf(app.vault, def)
    return { prompts: [infoOf(app.vault, def, plugin)], guidance, default: def.guidance, system: systemOf(def, guidance) }
  },
  text: (r) => (r.system === undefined ? lines(r.prompts.map(line), "No AI feature that's on has a prompt.")
    : `${r.prompts.map(line).join("\n")}\n\nThe whole prompt, as sent (the guidance between its tags is the part to change):\n\n${r.system}` +
      (r.guidance === r.default ? "" : `\n\nThe default guidance:\n\n${r.default}`)),
})

const editOp = (app: App) => defineOp({
  id: "prompts.edit",
  cli: "prompts edit",
  summary: "Start a prompt's file from its default guidance (when it has none) and answer its path, to edit by hand.",
  help: `Makes .vaultite/prompts/<id>.md with the default guidance under a note saying what it is (one there already
is left as it is), and answers its path: the app's Edit prompt commands open it in a tab. To write it in one go,
vau prompts set.

  vau prompts edit tabs.organize`,
  kind: "write",
  params: { id: ID },
  args: ["id"],
  run: async ({ id }) => {
    const { def } = find(app, id), path = startPrompt(app.vault, def)
    await app.vault.sync()
    return { id: def.id, name: def.name, path }
  },
  text: (r) => `${r.name}'s guidance is ${r.path}: edit it there (vau prompts reset ${r.id} goes back to the default).`,
  did: (p) => ({ action: "settings", text: `Started the prompt ${p.id}'s file` }),
})

const setOp = (app: App) => defineOp({
  id: "prompts.set",
  cli: "prompts set",
  summary: "Rewrite a prompt's guidance: how one of the app's AI features decides (what goes together, how things are named), not its format.",
  help: `Writes the guidance to .vaultite/prompts/<id>.md, used from the next ask. Only the guidance: the fixed parts
(vau prompts <id> shows them) stay, so say how to decide, not what to answer with.

  vau prompts set tabs.organize "Group by project. Name groups in one word. Leave videos ungrouped."`,
  kind: "write",
  params: { id: ID, text: { type: "string", required: true, description: "the guidance, plain text or Markdown" } },
  args: ["id", "text"],
  run: async ({ id, text }) => {
    const { def, plugin } = find(app, id)
    if (!text.trim()) throw new OpError("`text`: the guidance (vau prompts reset goes back to the default)")
    if (text.length > MOST) throw new OpError(`\`text\` is over ${MOST} characters`)
    writePrompt(app.vault, def, text)
    await app.vault.sync()
    return infoOf(app.vault, def, plugin)
  },
  text: (r) => `${r.name} follows ${r.path} from the next time${r.problem ? `, but ${r.problem}` : ""}.`,
  did: (p) => ({ action: "settings", text: `Rewrote the prompt ${p.id}` }),
})

const resetOp = (app: App) => defineOp({
  id: "prompts.reset",
  cli: "prompts reset",
  summary: "Go back to a prompt's default guidance: removes the user's file for it.",
  help: `Removes .vaultite/prompts/<id>.md; the feature uses its default from the next ask. Answers the text the file
had (\`was\`), to put back with vau prompts set.

  vau prompts reset tabs.organize`,
  kind: "write",
  params: { id: ID },
  args: ["id"],
  run: async ({ id }) => {
    const { def } = find(app, id), was = resetPrompt(app.vault, def)
    await app.vault.sync()
    return { id: def.id, name: def.name, was }
  },
  text: (r) => (r.was === null ? `${r.name} was on its default already.` : `${r.name} is back on its default guidance.`),
  did: (p) => ({ action: "settings", text: `Reset the prompt ${p.id}` }),
})

export const promptOps = (app: App): Op[] => [listOp(app), editOp(app), setOp(app), resetOp(app)]
