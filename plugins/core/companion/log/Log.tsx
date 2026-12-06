import "./log.css"
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react"
import { Button, dateText, errorText, isMac, Loading, useTick } from "@vaultite"
import { type Agent, getState, subscribe } from "../live"
import { setMode } from "../session"
import type { Entry } from "../talkentry.ts"
import type { Exchange } from "../talkfold.ts"
import { localDay } from "../talkfold.ts"
import { LogFace } from "../vaulty/Face"
import { again, older, useLog } from "./data"
import { PageHead, PanelHead, PhoneHead } from "./Head"
import { useCompanion } from "./use"
import { useAnchored, useDayInView, useFill, useRing } from "./scroll"
import { Cards, Laters, NeedsCard } from "./Sessions"
import { type Item, type Show, streamOf } from "./stream.ts"
import { Composer } from "./Composer"
import { time } from "./menu"
import { Turn } from "./Turn"

export type Fit = "panel" | "page" | "phone"
type Sent = { t: number; text: string; path?: string }
const SENT_MS = 60_000, ANSWERING_MS = 120_000
const BUSY = new Set(["thinking", "reading", "writing", "starting"])

const dayLabel = (day: string) => {
  const today = localDay(Date.now()), yesterday = localDay(Date.now() - 86_400_000)
  return day === today ? "Today" : day === yesterday ? "Yesterday" : dateText(new Date(`${day}T12:00`), { weekday: "short", month: "short", day: "numeric" })
}
const asked = (s: Sent): Exchange => ({ t: s.t, seq: -1, kind: "ask", text: s.text, where: s.path ?? "", voice: false, summoned: false, channel: s.path ? "note" : "app", said: [], did: [],
  link: s.path ? { kind: "note", to: s.path } : undefined })

function useNow(entries: Entry[]) {
  const tick = useTick(30_000), [now, setNow] = useState(() => ({ at: Date.now(), tick, entries }))
  if (now.tick !== tick || now.entries !== entries) setNow({ at: Date.now(), tick, entries })
  return now.at
}

function usePending(items: Item[]) {
  const [sent, setSent] = useState<Sent[]>([])
  const now = Date.now()
  const pending = sent.filter((s) => now - s.t < SENT_MS && !items.some((it) => it.k === "turn" && it.x.t >= s.t - 5000 && it.x.text.trim() === s.text))
  return { pending, add: (text: string, path?: string) => setSent((s) => [...s.slice(-4), { t: Date.now(), text, path }]) }
}

export default function Log({ fit, head: kind, own }: { fit: Fit; head: Fit; own: boolean }) {
  const off = useSyncExternalStore(subscribe, () => getState().mode === "off")
  const [query, setQuery] = useState(""), [show, setShow] = useState<Show>("all"), [searching, setSearching] = useState(false)
  const find = { query, setQuery, show, setShow }, shown = useDeferredValue(query)
  const head = kind === "panel" ? <PanelHead /> : kind === "page" ? <PageHead f={find} /> : <PhoneHead f={find} searching={searching} setSearching={setSearching} />
  return (
    <div data-log data-fit={fit} data-own={own || undefined} data-own-find={own || undefined} data-panel-fill={!own || undefined} data-companion-panel className="isolate">
      {head}
      {off ? <Off /> : <Stream fit={fit} own={own} show={show} query={shown} />}
    </div>
  )
}

function Off() {
  return (
    <div className="lg-empty">
      <span className="lg-l2">The companion is off.</span>
      <Button size="small" onClick={() => void setMode("quiet")}>Turn it on</Button>
    </div>
  )
}

function Stream({ fit, own, show, query }: { fit: Fit; own: boolean; show: Show; query: string }) {
  const log = useLog(), { name, agent } = useCompanion()
  const now = useNow(log.entries)
  const items = useMemo(() => streamOf(log.entries, log.sessions, { show, query, now }), [log.entries, log.sessions, show, query, now])
  const { pending, add } = usePending(items)
  const root = useRef<HTMLDivElement>(null)
  const lastTurn = items.findLast((it) => it.k === "turn")?.key
  const more = useCallback(() => (query || show !== "all" ? false : older()), [query, show])
  const { away, latest, look } = useAnchored(root, `${items.length}:${items.at(-1)?.key}:${pending.length}:${lastTurn}`, items[0]?.key ?? "", more)
  useEffect(() => { if (log.ready) look() }, [log.ready, items, look])
  useEffect(() => { if (query && log.before && !log.loading) older() }, [query, log.before, log.loading])
  const day = useDayInView(root, fit === "page" ? 56 : 40)
  const { ringed, ring } = useRing(root)
  useFill(root, !own)
  const busy = BUSY.has(agent.state)
  const toComposer = (e: KeyboardEvent) => { if (e.key === "Escape") root.current?.querySelector<HTMLTextAreaElement>("[data-ask-line] textarea")?.focus() }
  const onLast = () => [...(root.current?.querySelectorAll<HTMLElement>("[data-keyrow]") ?? [])].at(-1)?.focus()
  const body = !log.ready ? <Loading className="px-2 py-4 text-[13px]" error={log.error ? errorText(log.error, "Couldn't read the companion's log") : undefined} retry={again} />
    : !items.length && !pending.length ? <Empty name={name} fit={fit} query={query} agent={agent} />
    : (
      <div className="lg-stream lg-column" data-keylist onKeyDown={toComposer}>
        {day && <div className="lg-pin" aria-hidden><span>{day}</span></div>}
        {log.loading && <div className="lg-more">Looking back…</div>}
        {items.map((it, i) => <StreamItem key={it.key} it={it} next={items.slice(i + 1).find((n) => n.k === "turn")?.t ?? now + 600_000} now={now} ringed={ringed} ring={ring}
          thinking={it.key === lastTurn && !pending.length && (busy || now - it.t < ANSWERING_MS)} />)}
        {pending.map((s) => <Turn key={`p${s.t}`} it={{ k: "turn", key: `p${s.t}`, t: s.t, x: asked(s), started: [] }} next={now + 600_000} now={now} live={false} thinking />)}
      </div>
    )
  return (
    <div ref={root} className="flex shrink-0 grow flex-col" data-companion-talk>
      {body}
      <Composer name={name} fit={fit} onSent={add} onLast={onLast} latest={away ? latest : undefined} />
    </div>
  )
}

function StreamItem({ it, next, now, thinking, ringed, ring }: { it: Item; next: number; now: number; thinking: boolean; ringed?: string; ring: (id: string) => void }) {
  const data = { "data-entry": it.key }
  switch (it.k) {
    case "day": return <div className="lg-day" data-day {...data}>{dayLabel(it.day)}</div>
    case "gap": return <div className="lg-day" data-gap {...data}>{time(it.t)}</div>
    case "turn": return <div {...data}><Turn it={it} next={next} now={now} live={false} thinking={thinking && !it.x.said.length && !it.x.did.length} ringed={ringed} /></div>
    case "cards": return <div {...data}><Cards list={it.list} asking={it.asking} ringed={ringed} now={now} /></div>
    case "laters": return <div {...data} className="lg-laters"><Laters list={it.list} back={ring} /></div>
    case "needs": return <div {...data}><NeedsCard s={it.s} now={now} /></div>
  }
}

function Empty({ name, fit, query, agent }: { name: string; fit: Fit; query: string; agent: Agent }) {
  if (query) return <div className="lg-empty"><span className="lg-l2">Nothing in the log says {`"${query}"`}.</span></div>
  return (
    <div className="lg-empty" data-log-empty>
      <LogFace a={agent} scale={fit === "panel" ? 2 : 3} />
      <span className="lg-l1">Ask {name} anything</span>
      <span className="lg-l2">{isMac ? <>Hold <kbd>⌃⌥</kbd> and talk, type below,<br />or write @{name} in a note.</> : <>Type below, or write @{name} in a note.</>}</span>
    </div>
  )
}
