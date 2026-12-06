import { lazy, Suspense, useState } from "react"
import { Check, ChevronRight, Copy, Crosshair, Eraser, ExternalLink, Eye, FilePen, FileText, Highlighter, Info, MessageSquareText, Mic,
  MousePointerClick, Pencil, PenTool, SquareTerminal, CircleStop, Sparkles, X, type LucideIcon } from "lucide-react"
import { Arriving, copyText, fmtStamp, Markdown, menuFor, useMenuShowing, type MenuItem } from "@vaultite"
import { jumpTo, time } from "./menu"
import { SPOKE, type Exchange } from "../talkfold.ts"
import type { Act } from "../turns"
import { actsBetween } from "./acts"
import { Details } from "./Details"
import type { Item } from "./stream.ts"
import { Cards } from "./Sessions"
import { type ActKind, actLine, answeredHere, didLine, placeName, whereOf } from "./words"

const ICON: Record<ActKind, LucideIcon> = { edit: Pencil, point: Crosshair, comment: MessageSquareText, draw: PenTool, highlight: Highlighter, open: ExternalLink,
  hand: SquareTerminal, pass: Eye, follow: Eye, suggest: FilePen, act: MousePointerClick, clear: Eraser, stop: CircleStop, read: FileText, add: Check, other: Sparkles }
type Reacted = { icon: LucideIcon; word: string }
const REACTED = new Map<string, Reacted>([["edit", { icon: Pencil, word: "You edited" }], ["accept", { icon: Check, word: "You accepted its note" }],
  ["reject", { icon: X, word: "You turned down its note" }], ["dismiss", { icon: X, word: "You dismissed its note" }]])
const ANSWERING_MS = 120_000
const ActList = lazy(() => import("../Timeline").then((m) => ({ default: m.ActList })))
const Chips = lazy(() => import("../Drawn"))

const asked = (x: Exchange) => x.text || (x.kind === "point" ? "Look at this" : "")
const heldFor = (x: Exchange) => {
  const up = x.voice ? x.press?.steps.find((st) => st.ev === "up") : undefined
  if (!up?.ms) return ""
  const s = Math.max(1, Math.round(up.ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

const notePlace = (x: Exchange) => (x.link?.kind === "note" || x.link?.kind === "thread" ? placeName(x.where).split(", ")[0] : "")
type TurnItem = Extract<Item, { k: "turn" }>
export function Turn({ it, next, live, thinking, ringed, now }: { it: TurnItem; next: number; live: boolean; thinking: boolean; ringed?: string; now: number }) {
  const x = it.x, [details, setDetails] = useState(false), [held, setHeld] = useState(false)
  const menuOpen = useMenuShowing()
  const w = whereOf(x)
  const items = (): MenuItem[] => [
    { label: "Copy", icon: Copy, run: () => copyText([asked(x), ...x.said].filter(Boolean).join("\n\n")) },
    { label: details ? "Hide details" : "Details", icon: Info, run: () => setDetails((d) => !d) },
    ...(w?.note ? [{ label: "Open where it was said", icon: FileText, run: () => jumpTo(w.note!.path, w.note!.line) }] : []),
  ]
  const menu = menuFor(() => { setHeld(true); return items() })
  return (
    <div className="lg-turn" data-log-turn={x.id ?? x.t} data-kind={x.kind} data-held={(held && menuOpen) || undefined} onContextMenu={menu}>
      {x.kind !== SPOKE && (REACTED.has(x.kind) ? <Reaction x={x} r={REACTED.get(x.kind)!} /> : <Ask x={x} live={live} />)}
      <Did x={x} next={next} thinking={thinking} />
      <Reply x={x} quiet={!thinking && x.kind !== SPOKE && answeredHere(x.channel) && now - x.t > ANSWERING_MS} />
      {x.drawings && <Suspense fallback={<Arriving />}><Chips e={x} compact /></Suspense>}
      {it.started.length > 0 && <Cards list={it.started} asking={it.asking} ringed={ringed} now={now} />}
      {details && <Details x={x} />}
    </div>
  )
}

function Ask({ x, live }: { x: Exchange; live: boolean }) {
  const w = whereOf(x), text = asked(x)
  const held = heldFor(x)
  const meta = <>{x.voice && <Mic strokeWidth={2.25} aria-label="Said" />}{held && <span>{held} ·</span>}{x.channel === "phone" && <span>iPhone ·</span>}<span>{time(x.t)}</span></>
  return (
    <div className="lg-ask">
      {w && (
        <div className="lg-where text-tertiary" data-where>
          {w.note ? <button type="button" onClick={() => jumpTo(w.note!.path, w.note!.line)} data-where-note><FileText strokeWidth={2} /><span className="truncate">{w.text}</span></button>
            : <span className="truncate">{w.text}</span>}
          <span className="lg-time shrink-0">· {time(x.t)}</span>
        </div>
      )}
      <div className="lg-bubble select-text" data-live={live || undefined} data-empty={!text || undefined} data-own data-keyrow tabIndex={-1}>{text || "No words"}</div>
      {!w && <div className="lg-meta text-tertiary" data-turn-meta data-tip={fmtStamp(x.t)}>{meta}</div>}
    </div>
  )
}

function Reaction({ x, r }: { x: Exchange; r: Reacted }) {
  const Icon = r.icon, [open, setOpen] = useState(false)
  const note = placeName(x.where).split(", ")[0]
  const counts = x.edit && (x.edit.added || x.edit.removed) ? [x.edit.added ? `+${x.edit.added}` : "", x.edit.removed ? `−${x.edit.removed}` : ""].filter(Boolean).join(" ") : ""
  const text = x.kind === "edit" ? `${r.word} ${note || "a note"}` : r.word
  return (
    <>
      <button type="button" className="lg-did lg-reaction" aria-expanded={open} onClick={() => setOpen((o) => !o)} disabled={!x.text} data-reaction={x.kind}>
        <Icon strokeWidth={2.25} /><span className="lg-t">{text}{counts && ` ${counts}`}</span>{x.text && <ChevronRight className="lg-chev" strokeWidth={2.5} />}
      </button>
      {open && x.text && <div className="lg-acts ml-auto max-w-[85%] font-mono text-[12px] leading-[17px] whitespace-pre-wrap text-muted-foreground select-text">{x.text}</div>}
    </>
  )
}

const keptLines = (x: Exchange) => {
  const lines = [...new Set(x.did.map((a) => actLine(a, notePlace(x))))]
  return lines.length > 1 ? lines : ["Nothing more was kept about this turn."]
}

function Did({ x, next, thinking }: { x: Exchange; next: number; thinking: boolean }) {
  const [open, setOpen] = useState(false), [acts, setActs] = useState<Act[] | null>(null)
  const d = didLine(x)
  if (thinking && !d) return <div className="lg-did" data-thinking><span className="lg-t shimmer">Thinking…</span></div>
  if (!d) return null
  const Icon = ICON[d.kind]
  const toggle = () => {
    setOpen((o) => !o)
    if (!acts) actsBetween(x.t, next).then(setActs, () => setActs([]))
  }
  return (
    <>
      <button type="button" className="lg-did" aria-expanded={open} onClick={toggle} data-did data-keyrow>
        <Icon strokeWidth={2.25} /><span className="lg-t" data-tip={d.text}>{d.text}</span><ChevronRight className="lg-chev" strokeWidth={2.5} />
      </button>
      {open && (
        <div className="lg-acts" data-acts-of={x.id}>
          {!acts ? <Arriving className="h-5" /> : acts.length ? <Suspense fallback={<Arriving className="h-5" />}><ActList acts={acts} /></Suspense>
            : keptLines(x).map((line) => <div key={line} className="flex min-h-7 items-center text-[13px] text-muted-foreground" data-kept>{line}</div>)}
        </div>
      )}
    </>
  )
}

function Reply({ x, quiet }: { x: Exchange; quiet: boolean }) {
  if (x.said.length) return <div className="lg-reply select-text" data-reply data-own><Markdown text={x.said.join("\n\n")} /></div>
  if (!quiet || x.did.length) return null
  return <div className="lg-reply" data-quiet data-reply>Silence</div>
}
