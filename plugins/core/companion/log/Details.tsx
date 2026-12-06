import { useEffect, useState } from "react"
import { AudioLines, Image } from "lucide-react"
import { fmtStamp, Loading, notifyError, op, openViewer } from "@vaultite"
import type { Entry, PressLine, SaidEntry } from "../talkentry.ts"
import { type Exchange, localDay } from "../talkfold.ts"

const secs = (s?: number) => (s === undefined ? "" : s < 10 ? `${s.toFixed(1)} s` : `${Math.round(s)} s`)
const money = (d?: number) => (!d ? "" : d < 0.01 ? "under 1¢" : `$${d.toFixed(2)}`)
const stepText = (s: PressLine) => Object.entries(s).filter(([k]) => !["t", "press", "kind", "ev", "ms"].includes(k)).map(([k, v]) => `${k} ${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(" · ")
type Media = { wav: string | null; png: string | null }

async function pressOf(x: Exchange): Promise<SaidEntry["press"]> {
  if (x.press || !x.summoned) return x.press
  const r = await op<{ entries: Entry[] }>("companion.log", { day: localDay(x.t), details: true, kind: "ask" })
  const e = r.entries.find((y) => y.id === x.id)
  return e && e.kind !== "answer" && e.kind !== "session" && e.kind !== "summary" ? e.press : undefined
}

export function Details({ x }: { x: Exchange }) {
  const [press, setPress] = useState<SaidEntry["press"] | null>(null), [media, setMedia] = useState<Media | null>(null)
  useEffect(() => {
    let on = true
    pressOf(x).then(async (p) => {
      if (!on) return
      setPress(p)
      const m = p || x.shot ? await op<Media>("companion.press-media", { press: p?.id, shot: x.shot }) : { wav: null, png: null }
      if (on) setMedia(m)
    }).catch((err) => { if (on) { setMedia({ wav: null, png: null }); notifyError(err, "Couldn't read its press") } })
    return () => { on = false }
  }, [x])
  const steps = press?.steps ?? []
  return (
    <div className="mt-2 flex flex-col gap-2 rounded-card border-[0.5px] border-border p-3 text-[13px]" data-log-details>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        <dt className="text-muted-foreground">Asked</dt><dd className="tabular-nums">{fmtStamp(x.t)}</dd>
        {x.word !== undefined && <><dt className="text-muted-foreground">First word</dt><dd className="tabular-nums">{secs(x.word)} after the ask</dd></>}
        {x.total !== undefined && <><dt className="text-muted-foreground">Done</dt><dd className="tabular-nums">{secs(x.total)} after the ask</dd></>}
        {press?.cost ? <><dt className="text-muted-foreground">Cost</dt><dd>{money(press.cost)}</dd></> : null}
      </dl>
      {steps.length > 0 && (
        <table className="w-full text-[12px] leading-[17px]">
          <tbody>{steps.map((s, i) => <tr key={i} className="align-top"><td className="w-14 pr-2 text-right text-muted-foreground tabular-nums">{((Number(s.ms) || 0) / 1000).toFixed(2)}</td><td className="pr-2 font-medium whitespace-nowrap">{s.ev}</td><td className="break-words text-muted-foreground select-text">{stepText(s)}</td></tr>)}</tbody>
        </table>
      )}
      {!media ? <Loading /> : (
        <div className="flex flex-col gap-2">
          {media.wav && <div className="flex items-center gap-2"><AudioLines className="size-4 text-muted-foreground" /><audio controls preload="none" src={`data:audio/wav;base64,${media.wav}`} className="h-8 w-full" /></div>}
          {media.png && <button type="button" aria-label="Its picture of the screen" onClick={() => openViewer({ name: "The screen as they asked", url: `data:image/png;base64,${media.png}` })} className="cursor-zoom-in self-start"><img src={`data:image/png;base64,${media.png}`} alt="The screen as they asked" className="max-h-64 rounded-[6px] border border-border object-contain" /></button>}
          {!media.wav && !media.png && (press || x.shot) && <span className="flex items-center gap-1.5 text-muted-foreground"><Image className="size-3.5" />No audio or picture kept.</span>}
        </div>
      )}
    </div>
  )
}
