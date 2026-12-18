import { useState, type RefObject } from "react"
import { ArrowLeft, ArrowRight, ArrowUpRight, RotateCw, Volume2, VolumeX, X, type LucideIcon } from "lucide-react"
import { cn, type WebPages, type WebPageState } from "@vaultite"
import { AddressBar, type Go } from "./AddressBar"
import { hostOf } from "./address"
import { ContainerButton } from "./ContainerButton"
import { destination } from "./containers"
import { useDraft } from "./drafts"
import { SiteIcon } from "./icons"
import { LoginButton } from "./LoginFill"
import { manageContainers } from "./sitespanel"
import { titleOf } from "./state"
import "./cardbar.css"

type BarProps = {
  web: WebPages; card: string; id: number; state: WebPageState; url: string; container: string | null; active: boolean
  address: RefObject<HTMLInputElement | null>
  onGo: Go; onContainer: (id: string | null) => void; onTab: () => void
}

export function CardBar(p: BarProps) {
  const at = p.id ? p.state.url || p.url : p.url
  return (
    <div data-web-card-bar={p.active ? "active" : ""} className="@container/bar flex h-8 shrink-0 items-center gap-0.5 border-b-[0.5px] border-border bg-card px-1.5">
      {p.active ? <Controls {...p} at={at} /> : <>
        <SiteIcon url={at} className="mx-1.5 size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{p.state.title || titleOf(at) || hostOf(at)}</span>
        <div className="pointer-events-none flex shrink-0"><Chip {...p} at={at} /></div>
      </>}
    </div>
  )
}

const Chip = ({ container, at, onContainer, why = "" }: Pick<BarProps, "container" | "onContainer"> & { at: string; why?: string }) =>
  <ContainerButton container={container} url={at} why={why} pick={onContainer} manage={manageContainers} />

function Controls({ web, card, id, state, container, address, onGo, onContainer, onTab, at }: BarProps & { at: string }) {
  const [draft, setDraft] = useDraft(card)
  const [target, setTarget] = useState<string | null>(null)
  const goes = draft ? destination(target ?? at, { from: container, fresh: false, chosen: draft.chosen }) : { container, why: "" }
  const go = (action: "back" | "forward" | "reload" | "stop" | "mute" | "unmute") => () => void web.go(id, action)
  return (
    <div data-no-drag className="flex min-w-0 flex-1 items-center gap-0.5">
      <AddressBar url={at} tab={card} blank={false} toolbar={null} draft={draft} setDraft={setDraft} inputRef={address} onGo={onGo} onTurn={() => {}} onTarget={setTarget}
        onLeave={() => void web.go(id, "focus")}
        lead={<>
          <CardButton icon={ArrowLeft} label="Back" disabled={!id || !state.back} onClick={go("back")} />
          <CardButton icon={ArrowRight} label="Forward" disabled={!id || !state.forward} onClick={go("forward")} className="@max-xs/bar:hidden" />
          <CardButton icon={state.loading ? X : RotateCw} label={state.loading ? "Stop" : "Reload"} disabled={!id} onClick={go(state.loading ? "stop" : "reload")} />
        </>}
        container={<Chip container={goes.container} why={goes.why} at={target ?? at} onContainer={(c) => (draft ? setDraft({ ...draft, chosen: c }) : onContainer(c))} />} />
      <div className="flex min-w-max flex-1 items-center justify-end gap-0.5">
        {id > 0 && <LoginButton id={id} url={at} container={container} shown />}
        {(state.playing || state.muted) && <CardButton icon={state.muted ? VolumeX : Volume2} label={state.muted ? "Unmute page" : "Mute page"} onClick={go(state.muted ? "unmute" : "mute")} />}
        <CardButton icon={ArrowUpRight} label="Open as tab" onClick={onTab} />
      </div>
    </div>
  )
}

function CardButton({ icon: Icon, label, onClick, disabled, className }: { icon: LucideIcon; label: string; onClick: () => void; disabled?: boolean; className?: string }) {
  return (
    <button type="button" disabled={disabled} aria-label={label} data-tip={label} onClick={onClick}
      className={cn("grid size-7 shrink-0 cursor-pointer place-items-center rounded-[6px] text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent", className)}>
      <Icon className="size-4" strokeWidth={2} />
    </button>
  )
}
