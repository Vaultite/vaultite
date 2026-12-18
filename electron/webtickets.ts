import type { WebContents, WebPreferences } from "electron"

type Attach = { preventDefault: () => void }
type Admit = (embedder: WebContents, prefs: WebPreferences, params: Record<string, string>) => boolean

let admit: Admit = () => false
export const setAdmit = (fn: Admit) => { admit = fn }

export function atTheDoor(embedder: WebContents, e: Attach, prefs: WebPreferences, params: Record<string, string>) {
  if (!admit(embedder, prefs, params)) e.preventDefault()
}
