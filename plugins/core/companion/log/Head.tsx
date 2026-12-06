import { useContext, useEffect, useRef, useState, type RefObject } from "react"
import { createPortal } from "react-dom"
import { ChevronDown, Ellipsis, Maximize2, Search, X } from "lucide-react"
import { cn, HeadingButton, menuBelow, PanelFold, SidebarHeading, useCommandKeys, usePortalHost } from "@vaultite"
import { LogFace } from "../vaulty/Face"
import { logMenu, openLog } from "./menu"
import { showItems, showLabel, useCompanion, useSearchAsked } from "./use"
import type { Show } from "./stream.ts"

export function PanelHead() {
  const { name, agent } = useCompanion(), fold = useContext(PanelFold)
  return (
    <SidebarHeading title={name} open icon={<LogFace a={agent} />}>
      <HeadingButton icon={Maximize2} label="Open the log in a tab" tip="Expand" onClick={openLog} data-log-expand />
      {!fold && <HeadingButton icon={Ellipsis} label={`More for ${name}`} tip="More" onClick={(e) => menuBelow(e, logMenu())} data-log-more />}
    </SidebarHeading>
  )
}

type Find = { query: string; setQuery: (q: string) => void; show: Show; setShow: (s: Show) => void }

function SearchField({ f, field, wide }: { f: Find; field: RefObject<HTMLInputElement | null>; wide?: boolean }) {
  useSearchAsked(field)
  const keys = useCommandKeys("companion:search-log")
  return (
    <label className="lg-search" data-log-search>
      <Search className="size-3.5 shrink-0" strokeWidth={2.25} />
      <input ref={field} value={f.query} onChange={(e) => f.setQuery(e.target.value)} placeholder="Search the log" aria-label="Search the log" enterKeyHint="search"
        onKeyDown={(e) => { if (e.key === "Escape" && f.query) { e.preventDefault(); e.stopPropagation(); f.setQuery("") } }} />
      {f.query ? <button type="button" aria-label="Clear the search" onClick={() => f.setQuery("")} className="grid size-5 cursor-pointer place-items-center"><X className="size-3.5" /></button>
        : !wide && <span className="shrink-0 text-[12px] text-tertiary" data-log-search-keys>{keys}</span>}
    </label>
  )
}

export function PageHead({ f }: { f: Find }) {
  const { name, agent } = useCompanion(), field = useRef<HTMLInputElement>(null), [choosing, setChoosing] = useState(false)
  return (
    <div className="lg-pagehead" data-log-head>
      <div className="lg-column">
        <LogFace a={agent} />
        <span className="lg-name">{name}</span>
        <SearchField f={f} field={field} />
        <button type="button" className={cn("flex h-7 cursor-pointer items-center gap-1 rounded-control px-2 text-[13px] text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground",
          choosing && "bg-foreground/[0.06] text-foreground")} aria-expanded={choosing}
          onClick={(e) => { setChoosing(true); menuBelow(e, showItems(f.show, f.setShow), { end: true, closed: () => setChoosing(false) }) }} data-log-show={f.show} aria-haspopup="menu">
          {showLabel(f.show)}<ChevronDown className="size-3.5" strokeWidth={2.25} />
        </button>
        <HeadingButton icon={Ellipsis} label={`More for ${name}`} tip="More" onClick={(e) => menuBelow(e, logMenu())} data-log-more />
      </div>
    </div>
  )
}

export function PhoneHead({ f, searching, setSearching }: { f: Find; searching: boolean; setSearching: (on: boolean) => void }) {
  const host = usePortalHost("phone-actions"), field = useRef<HTMLInputElement>(null)
  useEffect(() => { if (searching) field.current?.focus() }, [searching])
  const button = host && createPortal(
    <button type="button" aria-label="Search the log" onClick={() => setSearching(!searching)} className="grid size-11 cursor-pointer place-items-center" data-log-phone-search>
      <Search className="size-[22px]" strokeWidth={1.9} />
    </button>, host)
  return <>{button}{searching && <div className="lg-pagehead lg-phonesearch"><SearchField f={f} field={field} wide /></div>}</>
}
