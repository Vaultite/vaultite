import { useState } from "react"
import { ArrowUp, Check, PencilLine } from "lucide-react"
import { Button, cn } from "@vaultite"
import { decide, optionsIn, pick } from "./decide"
import { pathOf } from "./items"
import { filesNamed, Picture } from "./Pictures"
import type { InboxItem } from "./types"

const effectText = (t: string) => (/^[a-z]+(\s|$)/.test(t) ? t[0].toUpperCase() + t.slice(1) : t)

const took = (r: InboxItem, option: string) => option === r.default && !r.blocking
const boxLook = (kept: boolean, framed?: boolean) => cn(framed ? "border-t-[0.5px] border-border" : "rounded-control border-[0.5px] border-border hover:border-foreground/25",
  kept && "bg-primary/10 hover:bg-primary/15", kept && !framed && "border-primary/40 hover:border-primary/60")
const Mark = ({ n, kept }: { n: number; kept: boolean }) => (
  <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-chip border-[0.5px] text-[11px] font-semibold tabular-nums max-md:size-6 max-md:text-[13px]",
    kept ? "border-transparent bg-primary text-primary-foreground" : "border-border bg-foreground/[0.04] text-muted-foreground group-hover/opt:border-foreground/30 group-hover/opt:text-foreground")}>
    {kept ? <Check className="size-3.5" strokeWidth={3} /> : n}</span>
)

function Option({ r, option, n, framed }: { r: InboxItem; option: string; n: number; framed?: boolean }) {
  const def = option === r.default, kept = took(r, option), does = r.effects?.[n - 1] ?? ""
  return (
    <button type="button" data-option={n} data-default={def || undefined} data-keep={kept || undefined} aria-description={does || undefined}
      onClick={(e) => { e.stopPropagation(); pick(r, option) }}
      className={cn("group/opt flex w-full cursor-pointer items-start gap-2.5 px-3 py-2 text-left outline-none transition-colors hover:bg-foreground/[0.06] focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-inset active:bg-foreground/[0.1] max-md:min-h-12 max-md:py-2.5",
        boxLook(kept, framed))}>
      <Mark n={n} kept={kept} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-[14px] leading-[20px] font-medium text-foreground text-pretty max-md:text-[17px] max-md:leading-[24px]">{option}</span>
          {def && <span data-option-tag className={cn("text-[12px] leading-[18px] font-medium max-md:text-[14px]", kept ? "text-primary" : "text-muted-foreground")}>{kept ? "Went with this" : "Default"}</span>}
        </span>
        {does && <span className="block text-[13px] leading-[18px] text-muted-foreground text-pretty max-md:text-[15px] max-md:leading-[20px]" data-option-does>{effectText(does)}</span>}
      </span>
    </button>
  )
}

function OwnAnswer({ r }: { r: InboxItem }) {
  const [text, setText] = useState("")
  const said = text.trim()
  const send = () => { if (said) void decide(r, said) }
  return (
    <label data-decision-own className="flex min-h-9 cursor-text items-center gap-2.5 rounded-control border-[0.5px] border-dashed border-foreground/20 px-3 text-muted-foreground focus-within:border-solid focus-within:border-primary hover:border-foreground/35 max-md:min-h-12 max-md:py-2.5">
      <PencilLine className="ml-[2px] size-4 shrink-0 max-md:ml-1" strokeWidth={2} />
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Something else…" aria-label={`Your own answer to: ${r.question}`} enterKeyHint="send" autoComplete="off"
        onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); send() } if (e.key === "Escape") { e.stopPropagation(); setText(""); e.currentTarget.blur() } }}
        className="min-w-0 flex-1 bg-transparent py-1.5 text-[14px] leading-[20px] text-foreground outline-none placeholder:text-muted-foreground max-md:text-[17px] max-md:leading-[24px]" />
      {said && <Button look="primary" className="size-7 rounded-full p-0 md:size-6" aria-label="Send" onClick={send}><ArrowUp className="size-4" strokeWidth={2.5} /></Button>}
    </label>
  )
}

export function DecisionOptions({ r }: { r: InboxItem }) {
  const options = optionsIn(r)
  const pictures = options.map((_, i) => filesNamed([r.pictures?.[i] ?? ""].filter(Boolean), pathOf(r))[0])
  const shown = pictures.some(Boolean)
  return (
    <div data-no-drag className="flex flex-col gap-1.5">
      <div role="group" aria-label={r.question} className={cn("grid", shown ? "gap-2" : "gap-1.5", (shown || options.length === 2) && "@lg:grid-cols-2", shown && options.length === 3 && "@3xl:grid-cols-3")}>
        {options.map((o, i) => (shown ? (
          <div key={o} data-option-card className={cn("flex flex-col overflow-hidden rounded-control border-[0.5px]", took(r, o) ? "border-primary/40" : "border-border")}>
            {pictures[i] && <Picture path={pictures[i]} label={o} fill className="aspect-[16/10] w-full" />}
            <div className="flex flex-1 *:flex-1"><Option r={r} option={o} n={i + 1} framed /></div>
          </div>
        ) : <Option key={o} r={r} option={o} n={i + 1} />))}
      </div>
      <OwnAnswer r={r} />
    </div>
  )
}
