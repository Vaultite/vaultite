import "./log.css"
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react"
import { Button, errorText, isMac, Loading, useTick, useVirtual } from "@vaultite"
import { type Agent, getState, subscribe } from "../live"
import { setMode } from "../session"
import type { Exchange } from "../talkfold.ts"
import { localDay } from "../talkfold.ts"
import { LogFace } from "../vaulty/Face"
import { again, older, olderFound, useFound, useLog } from "./data"
import { PageHead, PanelHead, PhoneHead } from "./Head"
import { Drawn, ItemBody } from "./Rows"
import { useAnchored, useDayInView, useHighlight, useRing } from "./scroll"
import { dayLabel, gapOf, nextTurns } from "./spacing.ts"
import { type Item, type Show, streamOf } from "./stream.ts"
import { Composer } from "./Composer"
import { useCompanion } from "./use"
import { answeredHere } from "./words"

export type Fit = "panel" | "page" | "phone"
type Sent = { t: number; text: string; path?: string }
const SENT_MS = 60_000, ANSWERING_MS = 120_000, FAR_MS = 600_000
const BUSY = new Set(["thinking", "reading", "writing", "starting"])
const PIN_TOP: Record<Fit, number> = { panel: 40, page: 56, phone: 8 }

const asked = (s: Sent): Exchange => ({ t: s.t, seq: -1, kind: "ask", text: s.text, where: s.path ?? "", voice: false, summoned: false, channel: s.path ? "note" : "app", said: [], did: [],
  link: s.path ? { kind: "note", to: s.path } : undefined })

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
      {off ? <Off /> : <Stream fit={fit} show={show} query={shown.trim()} />}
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

function useRows(items: Item[], pending: Sent[], busy: boolean, now: number) {
  return useMemo(() => {
    const all: Item[] = [...items, ...pending.map((s): Item => ({ k: "turn", key: `p${s.t}`, t: s.t, x: asked(s), started: [] }))]
    const last = all.findLast((it) => it.k === "turn")
    const waits = last?.k === "turn" && answeredHere(last.x.channel) && !last.x.said.length && !last.x.did.length && (busy || now - last.t < ANSWERING_MS)
    return { all, keys: all.map((it) => it.key), next: nextTurns(all, now + FAR_MS), thinkingKey: waits ? last.key : "" }
  }, [items, pending, busy, now])
}

const ringKeyOf = (all: Item[], id?: string) =>
  id ? all.find((it) => (it.k === "turn" && it.started.some((s) => s.id === id)) || (it.k === "cards" && it.list.some((s) => s.id === id)))?.key : undefined

function Stream({ fit, show, query }: { fit: Fit; show: Show; query: string }) {
  const main = useLog(), found = useFound(show, query), src = found ?? main, { name, agent } = useCompanion()
  useTick(30_000)
  const now = Date.now()
  const items = useMemo(() => streamOf(src.entries, src.sessions, { show, query }), [src.entries, src.sessions, show, query])
  const { pending, add } = usePending(items)
  const rows = useRows(items, pending, BUSY.has(agent.state), now)
  const root = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null)
  const searching = found !== null, shown = src.ready && rows.all.length > 0
  const more = useCallback(() => (searching ? olderFound() : older()), [searching])
  const { ringed, ring } = useRing(root)
  const v = useVirtual(list, rows.keys, { estimate: 90, keep: [rows.keys.at(-1), ringKeyOf(rows.all, ringed)] })
  const { away, latest, leave, look } = useAnchored(root, list, `${rows.keys.length}:${rows.keys.at(-1)}`, `${show}\n${query}`, more, shown)
  useEffect(() => { if (src.ready) look() }, [src.ready, items, look])
  const day = useDayInView(root, PIN_TOP[fit])
  useHighlight(list, query, v.slots)
  const toComposer = (e: KeyboardEvent) => { if (e.key === "Escape") root.current?.querySelector<HTMLTextAreaElement>("[data-ask-line] textarea")?.focus() }
  const onLast = () => [...(root.current?.querySelectorAll<HTMLElement>("[data-keyrow]") ?? [])].at(-1)?.focus()
  const sent = (text: string, path?: string) => { add(text, path); latest() }
  const above = !src.ready ? <Loading className="px-2 py-4 text-[13px]" error={src.error ? errorText(src.error, "Couldn't read the companion's log") : undefined} retry={again} />
    : !shown ? <Empty name={name} query={query} agent={agent} />
    : (
      <>
        <div className="lg-topfade" aria-hidden />
        {day && <div className="lg-pin" aria-hidden><span>{day}</span></div>}
        {src.loading && <div className="lg-more">Looking back…</div>}
      </>
    )
  return (
    <div ref={root} className="flex shrink-0 grow flex-col" data-companion-talk>
      {above}
      <div ref={list} className="lg-stream lg-column" data-keylist hidden={!shown} onKeyDown={toComposer}>
        <Drawn v={v} row={(i) => {
          const it = rows.all[i]
          return (
            <div key={it.key} data-vi={i} data-entry={it.key} data-gap={gapOf(rows.all, i)} data-day-of={dayLabel(localDay(it.t))} data-day-row={it.k === "day" || undefined}>
              <ItemBody it={it} next={rows.next[i]} now={now} thinking={it.key === rows.thinkingKey} ringed={ringed} ring={(id) => { leave(); ring(id) }} />
            </div>
          )
        }} />
      </div>
      <Composer name={name} fit={fit} onSent={sent} onLast={onLast} latest={away ? latest : undefined} />
    </div>
  )
}

function Empty({ name, query, agent }: { name: string; query: string; agent: Agent }) {
  if (query) return <div className="lg-empty"><span className="lg-l2">Nothing in the log says {`"${query}"`}.</span></div>
  return (
    <div className="lg-empty" data-log-empty>
      <LogFace a={agent} scale={3} />
      <span className="lg-l1">Ask {name} anything</span>
      <span className="lg-l2">{isMac ? <>Hold <kbd>⌃⌥</kbd> and talk, type below,<br />or write @{name} in a note.</> : <>Type below, or write @{name} in a note.</>}</span>
    </div>
  )
}
