import { useEffect, useState, useSyncExternalStore } from "react"
import { ExternalLink } from "lucide-react"
import { cn, Empty, errorText, fmtStamp, Loading, op, Panel } from "@vaultite"
import type { Spent } from "./conversation"
import { getState, subscribe } from "./live"

type UsageRow = { service: string; today: Spent; week: Spent; left?: { used: number; limit: number; resets?: number; unit: string }; billing?: string }

const EVERY = 5000
export function useOp<T>(id: string, params: Record<string, unknown>, every = EVERY) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState<unknown>(null)
  const [asked, setAsked] = useState(0)
  const key = JSON.stringify(params)
  const said = useSyncExternalStore(subscribe, () => getState().said.length)
  useEffect(() => {
    let on = true
    const ask = () => { if (document.visibilityState === "visible") op<T>(id, params).then((d) => { if (on) { setData(d); setError(null) } }, (e) => on && setError(e)) }
    ask()
    const t = setInterval(ask, every)
    return () => { on = false; clearInterval(t) }
  }, [id, key, said, every, asked])
  return { data, error, again: () => setAsked((n) => n + 1) }
}

const money = (d?: number) => (!d ? "" : d < 0.01 ? "under 1¢" : `$${d.toFixed(2)}`)
const SERVICE: Record<string, string> = { soniox: "Soniox", deepgram: "Deepgram", assemblyai: "AssemblyAI", openai: "OpenAI", elevenlabs: "ElevenLabs", apple: "This Mac's recognizer", mac: "This Mac's voice", parakeet: "Parakeet" }
const nameOf = (s: string) => SERVICE[s] ?? s.charAt(0).toUpperCase() + s.slice(1)

export function UsageBlock() {
  const { data, error, again } = useOp<{ services: UsageRow[] }>("companion.usage", {}, 60_000)
  return (
    <div data-companion-usage className="min-w-0">
      <Panel title="Usage">
        {!data ? <Loading error={error ? errorText(error, "Couldn't count what it used") : undefined} retry={again} />
          : !data.services.length ? <Empty>Nothing used this week.</Empty>
          : <div className="hairline">{data.services.map((s) => <Service key={s.service} s={s} />)}</div>}
      </Panel>
    </div>
  )
}
function Service({ s }: { s: UsageRow }) {
  const left = s.left ? Math.max(0, s.left.limit - s.left.used) : null, low = s.left ? left! / Math.max(1, s.left.limit) < 0.1 : false
  const use = (x: Spent) => [x.uses ? `${x.uses} ${x.uses === 1 ? "use" : "uses"}` : "none", x.seconds ? `${Math.round(x.seconds / 60) || "<1"} min heard` : "", money(x.cost)].filter(Boolean).join(", ")
  return (
    <div className="flex min-h-11 items-center gap-3 py-2" data-companion-service={s.service}>
      <div className="min-w-0 flex-1">
        <div className="text-[15px] leading-[20px]">{nameOf(s.service)}</div>
        <div className="text-[13px] text-muted-foreground">Today {use(s.today)} · this week {use(s.week)}</div>
      </div>
      <div className={cn("shrink-0 text-right text-[13px] tabular-nums", low ? "font-medium text-[var(--red)]" : "text-muted-foreground")}>
        {s.left ? <span data-tip={s.left.resets ? `Resets ${fmtStamp(s.left.resets)}` : undefined}>{left!.toLocaleString()} {s.left.unit} left</span>
          : s.billing ? <a href={s.billing} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-foreground hover:underline">Balance<ExternalLink className="size-3" /></a> : null}
      </div>
    </div>
  )
}
