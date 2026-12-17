import { Fragment, type MouseEvent, type ReactNode } from "react"
import { ArrowRight, Search, Star, X } from "lucide-react"
import { cn } from "@vaultite"
import { colorOf, containerById } from "./containers"
import { SiteIcon } from "./icons"

export type Row =
  | { kind: "url"; url: string; title: string; guessed?: boolean }
  | { kind: "search"; url: string; words: string; engine: string }
  | { kind: "tab"; url: string; title: string; arg: string; tab: string; container: string | null }
  | { kind: "bookmark"; url: string; title: string }
  | { kind: "history"; url: string; title: string }

const bare = (u: string) => u.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "")
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

export function Suggestion({ id, row: r, selected, words, onHover, onPick, onForget }: { id: string; row: Row; selected: boolean; words: string; onHover: () => void
  onPick: (e: MouseEvent) => void; onForget: () => void }) {
  const title = r.kind === "search" ? r.words : r.title
  const where = r.kind === "search" ? `Search with ${r.engine}` : bare(r.url)
  const box = r.kind === "tab" ? containerById(r.container) : null
  return (
    <div id={id} role="option" aria-selected={selected} data-suggestion={r.kind} data-url={r.url} data-container={r.kind === "tab" ? r.container ?? "" : undefined}
      onMouseMove={onHover} onClick={onPick}
      className={cn("group flex h-9 cursor-pointer items-center gap-2.5 rounded-[7px] px-2.5 text-[13px]", selected && "bg-foreground/[0.07]")}>
      {r.kind === "search"
        ? <Search className="size-4 shrink-0 text-muted-foreground" strokeWidth={2} />
        : <SiteIcon url={r.url} className="size-4 shrink-0 text-muted-foreground" />}
      <span className="flex min-w-0 flex-1 items-baseline gap-1.5 overflow-hidden whitespace-nowrap">
        {title && <span className="min-w-0 shrink truncate text-foreground/90"><Marked text={title} words={words} /></span>}
        {title && r.kind !== "search" && <span className="shrink-0 text-tertiary">–</span>}
        <span className={cn("min-w-0 truncate", title ? "shrink-[2] text-muted-foreground" : "text-foreground/90")}>
          {r.kind === "search" ? where : <Marked text={where} words={words} />}
        </span>
      </span>
      {r.kind === "tab" && (
        <span className="flex max-w-[48%] shrink-0 items-center gap-1.5 truncate text-[12px] text-muted-foreground">
          {box && <span className="size-2 rounded-full" style={{ background: colorOf(box) }} />}
          {box && <span className="truncate">{box.name}</span>}{box && <span className="text-tertiary">·</span>}Switch to tab<ArrowRight className="size-3.5" strokeWidth={2} />
        </span>
      )}
      {r.kind === "bookmark" && <Star className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={2} aria-label="Bookmark" />}
      {r.kind === "history" && (
        <button type="button" aria-label="Remove from history" data-tip="Remove from history"
          onClick={(e) => { e.stopPropagation(); onForget() }}
          className={cn("-mr-1 grid size-6 shrink-0 cursor-pointer place-items-center rounded-[5px] text-muted-foreground hover:bg-foreground/[0.08] hover:text-foreground",
            selected ? "visible" : "invisible group-hover:visible")}>
          <X className="size-3.5" strokeWidth={2.25} />
        </button>
      )}
    </div>
  )
}

function Marked({ text, words }: { text: string; words: string }): ReactNode {
  const ws = words.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!ws.length) return text
  const parts = text.split(new RegExp(`(${ws.map(escapeRe).join("|")})`, "ig"))
  return parts.map((p, i) => (i % 2 ? <b key={i} className="font-semibold text-foreground">{p}</b> : <Fragment key={i}>{p}</Fragment>))
}
