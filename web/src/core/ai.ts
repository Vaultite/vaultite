import { useCallback, useEffect, useState } from "react"
import { op } from "@/core/http"
import { isEnabled, PLUGINS } from "@/core/plugins"
import { getPrefs, setPrefs, usePrefs } from "@/core/prefs"
export { editPrompt, promptEdited, resetPrompt } from "@/core/prompts"

/** Whether AI is on (the default). */
export const aiOn = () => getPrefs().ai
export const useAi = () => usePrefs().ai
/** Turn AI on or off: the plugins for AI follow at once, their own switches untouched. */
export const setAi = (on: boolean) => setPrefs({ ai: on })

export type CodingAgent = { id: string; name: string; path: string | null; site: string; plugin: boolean; on: boolean }

export const codingAgents = () => op<CodingAgent[]>("ai.agents")

export function useCodingAgents() {
  const [list, setList] = useState<CodingAgent[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const reload = useCallback(() => codingAgents().then((l) => { setList(l); setError(null) }, setError), [])
  useEffect(() => { void reload() }, [reload])
  return { list, error, reload }
}

export const startWithAgent = (agent: string) => Promise.all(PLUGINS.filter((p) => isEnabled(p.id, getPrefs().disabled)).map((p) => p.firstAgent?.(agent)))
