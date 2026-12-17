import { imageIcon } from "@/core/pages"
import type { Draft, Pair, Mode } from "./iconDraft"
import { useEffect, useRef, useState } from "react"
import { Moon, Sun } from "lucide-react"
import { imageName } from "../../../core/imageicons.ts"
import { IconSlot } from "@/core/imageicon"
import { cn } from "@/lib/utils"


function Preview({ draft, mode }: { draft?: Draft; mode: Mode }) {
  const img = useRef<HTMLImageElement>(null)
  useEffect(() => {
    if (!(draft instanceof File) || !img.current) return
    const url = URL.createObjectURL(draft)
    img.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [draft])
  if (draft instanceof File) return <img ref={img} alt="" className="size-6 rounded" />
  const icon = draft && imageIcon(imageName(draft))
  if (icon) return <IconSlot icon={icon} surface={mode} className="size-6 rounded" />
  return mode === "light" ? <Sun className="size-4" /> : <Moon className="size-4" />
}

const modes: Mode[] = ["light", "dark"]
export function PairControls({ pair, mode, select, save }: {
  pair: Pair; mode?: Mode; select: (mode?: Mode) => void; save: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const commit = async () => {
    setBusy(true)
    try { await save() }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); setBusy(false) }
  }
  return (
    <fieldset disabled={busy} className="shrink-0 border-b-[0.5px] border-border px-3 py-1.5">
      <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-sm md:min-h-8">
        <input type="checkbox" checked={!!mode} className="size-4 accent-primary"
          onChange={() => select(mode ? undefined : pair.light && !pair.dark ? "dark" : "light")} />
        Light and dark images
      </label>
      {mode && (
        <div className="flex items-center gap-2 pb-1">
          {modes.map((m) => (
            <button key={m} type="button" aria-pressed={m === mode} onClick={() => select(m)}
              className={cn("scheme-preview flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-background text-[13px] font-medium text-foreground ring-1 ring-inset",
                m === "dark" && "dark", m === mode ? "ring-2 ring-primary" : "ring-border")}>
              <Preview draft={pair[m]} mode={m} />
              {m === "light" ? "Light" : "Dark"}
            </button>
          ))}
          <button type="button" disabled={!pair.light || !pair.dark} onClick={commit}
            className="h-11 cursor-pointer rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-50 md:h-9">
            {busy ? "Saving…" : "Set icon"}
          </button>
        </div>
      )}
      {error && <p role="alert" className="text-[13px] text-[var(--red)]">{error}</p>}
    </fieldset>
  )
}
