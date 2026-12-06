import { getStore } from "@/core/data"
import { openFile } from "@/core/files"
import { op } from "@/core/http"
import { notify, notifyError, type NotifyOptions } from "@/core/notify"

type PromptInfo = { id: string; name: string; about: string; path: string; edited: boolean; problem?: string }
declare module "@/api" { interface PluginState { prompts?: PromptInfo[] } }

export const promptEdited = (id: string) => !!getStore()?.prompts?.some((p) => p.id === id && p.edited)

export async function editPrompt(id: string) {
  try { openFile((await op<{ path: string }>("prompts.edit", { id })).path) } catch (e) { notifyError(e, "Couldn't open the prompt") }
}

export async function resetPrompt(id: string) {
  try {
    const { name, was } = await op<{ name: string; was: string | null }>("prompts.reset", { id })
    const how: NotifyOptions = { id: `prompt-reset:${id}` }
    if (was) how.action = { label: "Undo", run: () => { op("prompts.set", { id, text: was }).catch((e) => notifyError(e, "Couldn't put the prompt back")) } }
    notify(`${name} prompt reset to default`, how)
  } catch (e) { notifyError(e, "Couldn't reset the prompt") }
}
