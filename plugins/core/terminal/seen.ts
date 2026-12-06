import { z } from "zod"
import { agentName } from "../../../core/agents.ts"
import { requestWriter, str } from "../../../core/vault.ts"
import { plugin } from "./shared.ts"
import { agentHere, metas, terms } from "./terms.ts"

const startedBy = new Map<string, { by: "user" | "agent"; parent?: string }>(), starting = new Set<Promise<unknown>>()
const Started = z.looseObject({ id: z.string() })

plugin.around("terminal.start", async (call, next) => {
  if (!call.params.agent) return next()
  const from = requestWriter.getStore()?.terminal, run = next()
  starting.add(run)
  try {
    const id = Started.safeParse(await run).data?.id
    if (id) startedBy.set(id, { by: call.who.agent ? "agent" : "user", parent: from && agentHere(from) ? from : undefined })
    return await run
  } finally { starting.delete(run) }
})

const SEEN = new Map([["working", "working"], ["blocked", "needs you"], ["idle", "done"], ["done", "done"], ["error", "failed"]])
const titleOf = async (id: string) => metas.get(id)?.name || (await plugin.ask<{ title?: string } | null>("terminal:info", null, id).catch(() => null))?.title || ""
async function seen(id: string, state: string | undefined, text?: string) {
  const agent = agentHere(id), tell = plugin.service("sessions:seen")
  if (!tell || !agent || !state || !terms.has(id)) return
  await Promise.allSettled(starting)
  const s = startedBy.get(id)
  tell({ session: `terminal:${id}`, state, title: state === "stopped" ? "" : await titleOf(id), by: s?.by ?? "user", parent: s?.parent && `terminal:${s.parent}`,
    agent: agentName(agent) ?? agent, text, link: `view:terminal/${id}` })
}
plugin.onEvent({ types: ["terminal.state"] }, (ev) => void seen(str(ev.id), SEEN.get(str(ev.state)), ev.state === "blocked" ? str(ev.msg) : undefined).catch(() => {}))
plugin.onEvent({ types: ["terminal.ended"] }, (ev) => void seen(str(ev.id), "stopped").catch(() => {}).finally(() => startedBy.delete(str(ev.id))))
