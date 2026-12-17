import { useEffect, useReducer, useRef, useState } from "react"
import { getStore, reload, type Store } from "@/core/data"
import { get } from "@/core/http"
import { notify } from "@/core/notify"
import { checkServer } from "@/core/connection"
import { SLOW } from "@/core/reading"
import { ReadFailed, ReadSlow } from "@/components/Pending"
import type { Phase } from "../../../core/startup.ts"

function namesOf(files: string[]) {
  const names = files.slice(0, 3).map((f) => f.slice(f.lastIndexOf("/") + 1).replace(/\.md$/, ""))
  return files.length > 3 ? `${names.join(", ")} and ${files.length - 3} more` : names.join(", ")
}

type Opening = { ready: boolean; phase: Phase; downloading: string[] }
const DOING: Record<Phase, string> = { imports: "Starting Vaultite…", plugins: "Starting the plugins…", vault: "Reading the vault…",
  opening: "Opening the vault…", ready: "Reading the vault…" }

function usePolledOpening(heardStarting: () => void) {
  const [opening, setOpening] = useState<Opening | null>(null)
  const heard = useRef(heardStarting)
  useEffect(() => { heard.current = heardStarting })
  useEffect(() => {
    let on = true, timer: ReturnType<typeof setTimeout>
    const look = async () => {
      if (getStore()) return
      const r = await get<Opening>("loading").catch(() => null)
      if (!on) return
      setOpening(r)
      if (r && !r.ready) heard.current()
      timer = setTimeout(look, 1000)
    }
    timer = setTimeout(look, 500)
    return () => { on = false; clearTimeout(timer) }
  }, [])
  return opening
}

export function VaultLoading({ error }: { error: unknown }) {
  const [retried, setRetried] = useState<unknown>()
  const unanswered = error !== undefined && error !== retried
  const [tries, tried] = useReducer((n: number) => n + 1, 0)
  const [slowAt, setSlowAt] = useState<number | null>(null)
  const retry = () => { setRetried(error); tried(); checkServer(); void reload() }
  const opening = usePolledOpening(() => { setSlowAt(null); if (unanswered) retry() })
  const starting = opening?.ready === false
  useEffect(() => {
    if (unanswered || starting) return
    const late = setTimeout(() => { setSlowAt(tries); checkServer() }, SLOW)
    return () => clearTimeout(late)
  }, [unanswered, starting, tries])
  const read = { value: undefined, error, slow: slowAt === tries, retry }
  if (unanswered && !starting) return <ReadFailed read={read} what="Couldn't load the vault" className="mt-10" />
  return (
    <div aria-busy data-vault-loading data-starting={starting || undefined} className="loading-in mt-10 space-y-1 text-[17px] text-muted-foreground md:text-[15px]" style={{ animationDelay: "500ms" }}>
      <p>{starting ? DOING[opening.phase] : "Reading the vault…"}</p>
      <Downloading files={opening?.downloading ?? []} />
      {starting && <p role="status" className="loading-in mt-6" style={{ animationDelay: `${SLOW}ms` }} data-starting-takes-long>This can take a minute.</p>}
      <ReadSlow read={read} className="mt-6" />
    </div>
  )
}

function Downloading({ files }: { files: string[] }) {
  if (!files.length) return null
  return <p>Waiting for iCloud to download {files.length === 1 ? "a file" : `${files.length} files`}: {namesOf(files)}</p>
}

let told = false
export function DownloadingNotice({ store }: { store: Store | null }) {
  useEffect(() => {
    if (!store || told) return
    told = true
    const files = store.vault.downloading ?? []
    if (files.length) notify(`iCloud is still downloading ${files.length === 1 ? "a file" : `${files.length} files`} (${namesOf(files)}): they show when they arrive`, { duration: 8000 })
  }, [store])
  return null
}
