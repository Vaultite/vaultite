import type { ReactNode } from "react"
import { ArrowUpRight, Bot, Check, CircleCheck, Clock, FileText, GripVertical, MoreHorizontal, RotateCcw, SquareTerminal, X } from "lucide-react"
import { agentNamed, Button, cn, fmtAgo, menuBelow, menuFor, openFile, rowMenu, selectClick, selectedAttr, snippet, stem, SwipeRow, useAgents, useSelected, useStore, type BlockCtx, type MenuItem, type Store, type SwipeAction } from "@vaultite"
import { closeIt, decisionsIn, goTo, isOpen, keepDefault, reachable, reportIn, subject, undo, useWhere } from "./decide"
import { DecisionOptions } from "./DecisionOptions"
import { pathOf, resultKey, SELECT } from "./items"
import { dragFile, filesNamed, PictureStrip } from "./Pictures"
import { picturesAsked, picturesIn, whyIn } from "./embeds"
import { snoozed } from "./snooze"
import type { InboxItem } from "./types"

type Place = "inbox" | "report" | "own"

const menuOf = (r: InboxItem, store: Store | null | undefined, snooze?: (r: InboxItem) => MenuItem): MenuItem[] => {
  const rep = reportIn(store, r)
  return [
    { label: "Open", icon: FileText, run: () => openFile(pathOf(r)) },
    ...(rep ? [{ label: "Open its report", icon: FileText, run: () => openFile(pathOf(rep)) }] : []),
    ...(reachable(r) ? [{ label: "Open session", icon: SquareTerminal, run: () => goTo(r) }] : []),
    ...(r.default ? [{ label: `Accept the default (${r.default})`, icon: Check, sep: true, run: () => keepDefault(r) }] : []),
    ...(snooze ? [snooze(r)] : []),
    { label: "Close without answering", icon: X, sep: true, run: () => closeIt(r) },
  ]
}

function useAsker(r: InboxItem) {
  const agents = useAgents()
  const a = agents.find((x) => x.label === r.from) ?? agentNamed(r.agent || (r.from || "").toLowerCase(), agents)
  return { Icon: a?.icon ?? Bot, tint: a?.tint ?? "var(--muted-foreground)" }
}

function Asker({ r, where }: { r: InboxItem; where: string }) {
  const { Icon, tint } = useAsker(r)
  return (
    <span className="flex min-w-0 flex-1 basis-40 items-center gap-2 text-[13px] leading-[20px] max-md:text-[15px]">
      <Icon className="size-4 shrink-0 max-md:size-5" strokeWidth={2} style={{ color: tint }} />
      <span className="flex min-w-0 items-baseline gap-x-1.5">
        <span className="shrink-0 font-semibold text-foreground/90">{r.from || "An agent"}</span>
        {where && <span className="truncate text-muted-foreground" data-tip={where} data-tip-trunc data-decision-where={where}>{where}</span>}
        {snoozed(r.snoozed) && <span className="shrink-0 text-muted-foreground">· snoozed</span>}
      </span>
    </span>
  )
}

function OpenSession({ r, className }: { r: InboxItem; className: string }) {
  if (!reachable(r)) return null
  return (
    <Button size="small" data-decision-session data-no-drag className={className} onClick={(e) => { e.stopPropagation(); goTo(r) }}>
      <SquareTerminal className="size-3.5 max-md:size-4" strokeWidth={2.25} />Open session</Button>
  )
}

const Waits = () => (
  <span data-standing className="flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] leading-[16px] font-semibold max-md:text-[13px]"
    style={{ color: "var(--orange)", background: "color-mix(in srgb, var(--orange) 14%, transparent)" }}>
    <span aria-hidden className="size-1.5 rounded-full bg-current" />Waits on you</span>
)

function Head({ r, where, snooze, menu, session }: { r: InboxItem; where: string; session: boolean; snooze?: (r: InboxItem) => MenuItem; menu: () => MenuItem[] }) {
  const later = snooze && !snoozed(r.snoozed) ? snooze(r) : null
  const icon = "size-7 px-0 max-md:size-11"
  return (
    <div className="flex items-center gap-x-3 @max-md:items-start">
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">{r.blocking && <Waits />}<Asker r={r} where={where} /></span>
      <span className="flex shrink-0 items-center gap-0.5 max-md:-my-2.5 max-md:-mr-2.5" data-no-drag>
        {r.created && <span className="mr-2 text-[12px] text-muted-foreground tabular-nums max-md:mr-0 max-md:text-[14px]">{fmtAgo(r.created, { short: true })}</span>}
        {session && <OpenSession r={r} className="mr-1 px-2.5 max-md:hidden @max-lg:hidden" />}
        {later?.items && <Button look="quiet" size="small" className={cn(icon, "max-md:hidden")} aria-label="Snooze" data-tip="Snooze" data-snooze onClick={(e) => { e.stopPropagation(); menuBelow(e, later.items!) }}><Clock className="size-4" strokeWidth={2.25} /></Button>}
        <Button look="quiet" size="small" className={icon} aria-label="More" data-tip="More" onClick={(e) => { e.stopPropagation(); menuBelow(e, menu()) }}><MoreHorizontal className="size-4" strokeWidth={2.25} /></Button>
      </span>
    </div>
  )
}

function Report({ rep, gist, pictures }: { rep: InboxItem | undefined; gist: string; pictures: string[] }) {
  const open = () => { if (rep) openFile(pathOf(rep)) }
  if (!rep) return gist ? <p className="mt-3 text-[13px] leading-[19px] text-muted-foreground text-pretty select-text max-md:text-[15px] max-md:leading-[21px]" data-no-drag data-decision-tldr>{gist}</p> : null
  return (
    <div className="mt-3 overflow-hidden rounded-control border-[0.5px] border-border bg-background transition-colors hover:border-foreground/30" onPointerDown={dragFile(pathOf(rep), rep.title)}>
      <button type="button" data-decision-report data-opens onClick={(e) => { e.stopPropagation(); open() }}
        className="group/rep flex w-full cursor-pointer items-start gap-2.5 px-3 py-2.5 text-left outline-none hover:bg-foreground/[0.03] focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-inset">
        <FileText className="mt-[2px] size-4 shrink-0 text-muted-foreground max-md:size-5" strokeWidth={2} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-3">
            <span className="line-clamp-1 min-w-0 flex-1 text-[13px] leading-[20px] font-medium text-foreground/90 max-md:line-clamp-2 max-md:text-[16px] max-md:leading-[22px]">{subject(rep.title)}</span>
            <span className="flex shrink-0 items-center gap-0.5 text-[13px] leading-[20px] font-medium text-primary group-hover/rep:underline max-md:text-[15px]">Open report<ArrowUpRight className="size-3.5" strokeWidth={2.25} /></span>
          </span>
          {gist && <span className="mt-0.5 line-clamp-2 text-[13px] leading-[18px] text-muted-foreground text-pretty max-md:line-clamp-3 max-md:text-[15px] max-md:leading-[21px]" data-decision-tldr>{gist}</span>}
        </span>
      </button>
      {pictures.length > 0 && <PictureStrip paths={pictures} all={open} className="px-3 pb-3" />}
    </div>
  )
}

function Question({ r, place }: { r: InboxItem; place: Place }) {
  const look = "text-[16px] leading-[22px] font-semibold text-foreground text-pretty max-md:text-[18px] max-md:leading-[24px]"
  const key = resultKey(r)
  if (place === "own") return stem(pathOf(r)) === (r.question ?? "").replace(/[?？]+$/, "") ? null : <div data-question className={cn("mt-2.5 select-text", look)}>{r.question}</div>
  return (
    <button type="button" data-question data-opens data-keyrow={place === "inbox" ? "" : undefined} onClick={(e) => { if (!selectClick(e, SELECT, key)) openFile(pathOf(r)) }}
      className={cn("mt-2.5 block w-full scroll-mt-16 scroll-mb-72 cursor-pointer text-left decoration-foreground/30 underline-offset-[3px] outline-none! hover:underline focus-visible:bg-transparent! max-md:mt-0 max-md:py-2.5", look)}>{r.question}</button>
  )
}

function useShown(r: InboxItem, place: Place, told?: ReadonlySet<string>) {
  const { store } = useStore()
  const rep = place === "report" ? undefined : reportIn(store, r)
  const asked = useWhere(r), where = [rep?.title, r.from].includes(asked) ? "" : subject(asked)
  const words = place === "own" ? "" : r.body ?? "", own = filesNamed(picturesIn(words), pathOf(r))
  const theirs = rep ? filesNamed(picturesAsked(rep.rounds, r.gist ?? ""), pathOf(rep)) : []
  return { store, rep, where, own, why: snippet(whyIn(words)), gist: place === "report" ? "" : r.gist || rep?.tldr || "", reports: theirs.filter((p) => !own.includes(p) && !told?.has(p)) }
}

export function DecisionCard({ r, snooze, swipe, place = "inbox", told }: { r: InboxItem; snooze?: (r: InboxItem) => MenuItem; swipe?: SwipeAction[]; place?: Place; told?: ReadonlySet<string> }) {
  const { store, rep, where, own, why, gist, reports } = useShown(r, place, told)
  const key = resultKey(r), picked = useSelected(SELECT, key)
  const items = () => menuOf(r, store, snooze)
  const card = (
    <div data-decision={r.id} data-blocking={r.blocking || undefined} {...(place === "inbox" ? { "data-select-key": key, ...selectedAttr(picked) } : {})}
      onContextMenu={menuFor(place === "inbox" ? rowMenu(SELECT, key, items) : items)} onPointerDown={dragFile(pathOf(r), r.question ?? r.title)}
      className={cn("group/dec @container relative rounded-card border-[0.5px] border-border bg-foreground/[0.025] px-4 pt-3 pb-4 max-md:p-3.5 has-[[data-keyrow]:focus-visible]:ring-2 has-[[data-keyrow]:focus-visible]:ring-primary/50 data-[selected]:bg-primary/10",
        r.blocking && "border-[color-mix(in_srgb,var(--orange)_35%,var(--border))]")}>
      <GripVertical aria-hidden data-decision-grip className="absolute top-[15px] left-0.5 size-3.5 text-tertiary opacity-0 transition-opacity group-hover/dec:opacity-100 max-md:hidden" strokeWidth={2} />
      <Head r={r} where={where} snooze={snooze} menu={items} session={place !== "own"} />
      <Question r={r} place={place} />
      {why && <p className="mt-1.5 max-w-[46rem] max-md:mt-0 text-[14px] leading-[21px] text-foreground/75 text-pretty select-text max-md:text-[17px] max-md:leading-[24px]" data-no-drag data-decision-why>{why}</p>}
      {own.length > 0 && <PictureStrip paths={own} className="mt-3" />}
      {place !== "report" && <Report rep={rep} gist={gist} pictures={reports} />}
      <div className="mt-3"><DecisionOptions r={r} /></div>
      {place !== "own" && <OpenSession r={r} className="mt-2 w-full max-md:h-11 @lg:md:hidden" />}
    </div>
  )
  return swipe ? <SwipeRow actions={() => swipe} className="rounded-card">{card}</SwipeRow> : card
}

const closedText = (r: InboxItem) => (r.closed && r.closed !== "Closed by you" ? `: ${snippet(r.closed)}` : "")
export const answeredText = (r: InboxItem): ReactNode => (r.answer
  ? <>You chose <span className="font-medium text-foreground/80">{r.answer}</span>{r.answer === r.default && !r.blocking ? " (its default)" : ""}</>
  : <>Closed{closedText(r)}</>)

function DecidedRow({ r }: { r: InboxItem }) {
  return (
    <div data-decision={r.id} data-decided onPointerDown={dragFile(pathOf(r), r.question ?? r.title)} className="flex items-start gap-2.5 rounded-card border-[0.5px] border-border px-4 py-3 max-md:px-3.5">
      <CircleCheck className="mt-[1px] size-[18px] shrink-0" strokeWidth={2} style={{ color: r.answer ? "var(--green)" : "var(--muted-foreground)" }} />
      <div className="min-w-0 flex-1">
        <div className="text-[14px] leading-[20px] text-muted-foreground max-md:text-[17px] max-md:leading-[23px]">{r.question}</div>
        <div className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground max-md:text-[15px]">{answeredText(r)}{r.answered && <> · {fmtAgo(r.answered, { short: true })}</>}</div>
      </div>
      <Button look="quiet" size="small" data-decision-undo data-no-drag className="px-2 max-md:h-11" onClick={() => void undo(pathOf(r))}><RotateCcw className="size-3.5" strokeWidth={2.25} />Undo</Button>
    </div>
  )
}

export function DecisionCards({ rows, card }: { rows: InboxItem[]; card: (r: InboxItem, told: ReadonlySet<string>) => ReactNode }) {
  const { store } = useStore()
  const shown = new Set<string>()
  const list = rows.map((r) => {
    const told = new Set(shown), rep = reportIn(store, r)
    if (rep) for (const p of filesNamed(picturesAsked(rep.rounds, r.gist ?? ""), pathOf(rep))) shown.add(p)
    return card(r, told)
  })
  return <div className="flex flex-col gap-3">{list}</div>
}

export function DecisionsBlock({ store, path }: BlockCtx) {
  const own = (store?.inbox ?? []).some((r) => r.question && pathOf(r) === path)
  const rank = (r: InboxItem) => (!isOpen(r) ? 2 : r.blocking ? 0 : 1)
  const ds = decisionsIn(store, path).sort((a, b) => rank(a) - rank(b))
  if (!ds.length) return <p className="text-[15px] text-muted-foreground md:text-[13px]">The decisions a report asks you, each with its options: none here.</p>
  const open = ds.filter(isOpen)
  return (
    <div data-decisions-block className="not-prose flex flex-col gap-3">
      {ds.length > 1 && <div className="text-[13px] font-semibold text-muted-foreground max-md:text-[15px]">{open.length ? `${open.length} of ${ds.length} to decide` : `${ds.length} decided`}</div>}
      {ds.map((r) => (isOpen(r) ? <DecisionCard key={r.id} r={r} place={own ? "own" : "report"} /> : <DecidedRow key={r.id} r={r} />))}
    </div>
  )
}
