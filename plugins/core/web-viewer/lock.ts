import { useEffect, useState } from "react"
import { notifyError, type WebPages } from "@vaultite"
import { profileIn } from "./containers"
import { settingsRead } from "./state"

export function useLock(web: WebPages, container: string | null) {
  const [locked, setLocked] = useState<boolean | null>(container ? null : false)
  useEffect(() => {
    if (!container) return
    let gone = false
    const ask = () => void Promise.resolve(web.engine?.("lock:open", profileIn(container)))
      .then((open) => { if (!gone) setLocked(open === false) }, () => { if (!gone) setLocked(false) })
    void settingsRead().then(ask)
    const off = web.on((m) => { if (m.type === "engine:lock:locked") ask() })
    return () => { gone = true; off() }
  }, [container, web])
  const unlock = (name: string) => void Promise.resolve(web.engine?.("lock:unlock", profileIn(container), name))
    .then((ok) => { if (ok === true) setLocked(false) }, (e) => notifyError(e, "Couldn't unlock it"))
  return { locked, unlock }
}
