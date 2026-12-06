import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { ArrowUp, ArrowUpRight, Check, CircleAlert, CircleCheck, CircleDashed, CirclePause, CircleStop, Clock, type LucideIcon } from "lucide-react"
import { Button, Markdown, notify, notifyError, SwipeRow, useBusy, useTick } from "@vaultite"
import type { SessionState } from "../talkentry.ts"
import { type Answered, type Ask, answer, askOf, canOpen, openSession, reply, sessionMenu } from "./answer"
import { hereNow } from "./data"
import type { Later, Session } from "./stream.ts"
import { cardLine, FOLD_AT, foldedText, laterText, placeOf, sessionTime } from "./words"

const STATES: Record<SessionState, { icon: LucideIcon; tint: string; word: string }> = {
  waiting: { icon: Clock, tint: "var(--muted-foreground)", word: "Waiting for its machine" },
  starting: { icon: CircleDashed, tint: "var(--muted-foreground)", word: "Starting" },
  working: { icon: CircleDashed, tint: "var(--blue)", word: "Working" },
  "needs you": { icon: CirclePause, tint: "var(--orange)", word: "Needs you" },
  "ready for review": { icon: CircleCheck, tint: "var(--purple)", word: "Ready for review" },
  done: { icon: CircleCheck, tint: "var(--green)", word: "Done" },
  failed: { icon: CircleAlert, tint: "var(--red)", word: "Failed" },
  stopped: { icon: CircleStop, tint: "var(--muted-foreground)", word: "Stopped" },
}

function StateIcon({ state }: { state: SessionState }) {
  if (state === "working") return <span className="lg-spin" role="img" aria-label="Working" />
  const st = STATES[state], Icon = st.icon
  return <Icon className="lg-st" style={{ color: st.tint }} strokeWidth={2.25} role="img" aria-label={st.word} />
}

const swipe = (s: Session, stop?: () => void) => () => [
  ...(canOpen(s) ? [{ label: "Open", icon: ArrowUpRight, run: () => openSession(s) }] : []),
  ...(stop ? [{ label: "Stop", icon: CircleStop, run: stop, danger: true }] : []),
]

function Opens({ s, className, ringed, children }: { s: Session; className: string; ringed?: boolean; children: ReactNode }) {
  const opens = canOpen(s), data = { "data-session": s.id, "data-state": s.state, "data-ringed": ringed || undefined }
  const body = opens
    ? <button type="button" className={className} data-opens data-keyrow onClick={() => openSession(s)} onContextMenu={sessionMenu(s)} {...data}>{children}</button>
    : <div className={className} {...data}>{children}</div>
  return <SwipeRow actions={opens ? swipe(s) : undefined}>{body}</SwipeRow>
}

export function Card({ s, asking, ringed, now }: { s: Session; asking?: boolean; ringed?: boolean; now: number }) {
  if (asking) return <NeedsCard s={s} now={now} />
  return (
    <Opens s={s} className="lg-card" ringed={ringed}>
      <span className="lg-r1"><StateIcon state={s.state} /><span className="lg-title">{s.title}</span>
        <span className="lg-el text-tertiary">{sessionTime(s, now)}<ArrowUpRight strokeWidth={2.25} /></span></span>
      <span className="lg-r2">{cardLine(s, hereNow())}</span>
    </Opens>
  )
}

export function Cards({ list, asking, ringed, now }: { list: Session[]; asking?: string; ringed?: string; now: number }) {
  useTick(30_000)
  const rows = list.filter((s) => s.id !== asking), asks = list.find((s) => s.id === asking)
  if (rows.length <= 1) return (
    <div className="lg-sessions" data-sessions>
      {rows[0] && <Card s={rows[0]} ringed={ringed === rows[0].id} now={now} />}
      {asks && <NeedsCard s={asks} now={now} />}
    </div>
  )
  return (
    <div className="lg-sessions" data-sessions>
      <div className="lg-card lg-group" data-ringed={rows.some((s) => s.id === ringed) || undefined}>
        {rows.map((s) => (
          <Opens key={s.id} s={s} className="lg-row">
            <StateIcon state={s.state} /><span className="lg-title">{s.title}</span><span className="lg-in text-tertiary">{placeOf(s, hereNow())}</span>
            <span className="lg-sp" /><span className="lg-el text-tertiary">{sessionTime(s, now)}<ArrowUpRight strokeWidth={2.25} /></span>
          </Opens>
        ))}
      </div>
      {asks && <NeedsCard s={asks} now={now} />}
    </div>
  )
}

const LOOK_AGAIN_MS = 5000
function useAsk(s: Session) {
  const [ask, setAsk] = useState<Ask | null | undefined>(undefined), latest = useRef(s)
  useLayoutEffect(() => { latest.current = s })
  useEffect(() => {
    let on = true
    const look = () => { if (document.visibilityState === "visible") askOf(latest.current).then((a) => on && setAsk(a), () => on && setAsk(null)) }
    look()
    const t = setInterval(look, LOOK_AGAIN_MS)
    return () => { on = false; clearInterval(t) }
  }, [s.id, s.question, s.state])
  return [ask, setAsk] as const
}

export function NeedsCard({ s, now }: { s: Session; now: number }) {
  const [ask, setAsk] = useAsk(s)
  const [replying, setReplying] = useState(false), [done, setDone] = useState("")
  const [busy, run] = useBusy()
  const finish = (word: string) => setDone(word)
  const went = (r: Answered, word: string) => {
    if ("done" in r) return finish(word)
    setAsk(r.moved)
    notify(`${s.title} asks something else now`)
  }
  const choose = (a: Ask, c: string) => run(() => answer(s, a, c).then((r) => went(r, c === "Approve" ? "You approved" : c === "Decline" ? "You declined" : `You answered ${c}`),
    (e) => notifyError(e, `Couldn't answer ${s.title}`)))
  const said = (text: string) => run(() => reply(s, ask ?? null, text).then((r) => { setReplying(false); went(r, "You replied") },
    (e) => notifyError(e, `Couldn't reply to ${s.title}`)))
  const question = ask?.question || (ask?.choices.length ? "" : s.question)
  if (done) return <AnsweredLine s={s} word={done} />
  return (
    <div className="lg-card" data-needs data-session={s.id} data-state={s.state} data-keyrow tabIndex={-1} onContextMenu={canOpen(s) ? sessionMenu(s) : undefined}>
      <span className="lg-r1"><StateIcon state="needs you" /><span className="lg-title">{s.title}</span><span className="lg-el text-tertiary">{sessionTime(s, now)}</span></span>
      <span className="lg-r2">{[placeOf(s, hereNow()), s.by === "user" ? "started by you" : ""].filter(Boolean).join(" · ")}</span>
      {question && <div className="lg-q select-text" data-question><Markdown text={question} inline /></div>}
      <div className="lg-answer" data-answer>
        {replying ? <ReplyField onSend={said} onCancel={() => setReplying(false)} busy={busy} />
          : <>
            {ask && ask.choices.map((c, i) => <Button key={c} size="small" look={i === 0 ? "primary" : "secondary"} busy={busy} onClick={() => choose(ask, c)} data-choice={c}>{c}</Button>)}
            {ask === null && canOpen(s) && <Button size="small" look="primary" onClick={() => openSession(s)}>Open</Button>}
            {ask?.canReply && <Button size="small" look="quiet" onClick={() => setReplying(true)} data-reply>Reply</Button>}
          </>}
      </div>
    </div>
  )
}

function AnsweredLine({ s, word }: { s: Session; word: string }) {
  const opens = canOpen(s)
  return (
    <div className="lg-laters">
      <div className="lg-later" role={opens ? "button" : undefined} tabIndex={opens ? 0 : undefined} data-keyrow={opens || undefined} data-answered={s.id}
        onClick={opens ? () => openSession(s) : undefined} onContextMenu={opens ? sessionMenu(s) : undefined}>
        <Check className="lg-st text-muted-foreground" strokeWidth={2.25} /><span className="lg-title">{s.title}</span><span className="lg-w">{word.charAt(0).toLowerCase() + word.slice(1)}</span>
      </div>
    </div>
  )
}

function ReplyField({ onSend, onCancel, busy }: { onSend: (text: string) => void; onCancel: () => void; busy: boolean }) {
  const [text, setText] = useState("")
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => field.current?.focus(), [])
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onCancel() }
    else if (e.key === "Enter" && !e.nativeEvent.isComposing && text.trim()) { e.preventDefault(); onSend(text.trim()) }
  }
  return <input ref={field} value={text} disabled={busy} onChange={(e) => setText(e.target.value)} onKeyDown={key} placeholder="Reply" aria-label="Reply" enterKeyHint="send" />
}

export function Laters({ list, back }: { list: Later[]; back: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  if (list.length >= FOLD_AT && !open) {
    return (
      <div className="lg-laters">
        <button type="button" className="lg-later" data-keyrow aria-expanded={false} onClick={() => setOpen(true)} data-laters-folded>
          <StateIcon state={list.every((l) => l.state === "done") ? "done" : list.at(-1)!.state} /><span className="lg-w">{foldedText(list)}</span>
        </button>
      </div>
    )
  }
  return <div className="lg-laters">{list.map((l) => <LaterLine key={l.key} l={l} back={back} />)}</div>
}

function LaterLine({ l, back }: { l: Later; back: (id: string) => void }) {
  const opens = canOpen(l.s)
  return (
    <div className="lg-later" role={opens ? "button" : undefined} tabIndex={opens ? 0 : undefined} data-keyrow={opens || undefined} data-later={l.s.id} data-state={l.state}
      onClick={opens ? () => openSession(l.s) : undefined} onContextMenu={opens ? sessionMenu(l.s) : undefined}
      onKeyDown={opens ? (e) => { if (e.key === "Enter") openSession(l.s) } : undefined}>
      <StateIcon state={l.state} /><span className="lg-title">{l.s.title}</span><span className="lg-w">{laterText(l)}</span><span className="lg-sp" />
      <button type="button" className="lg-up" onClick={(e) => { e.stopPropagation(); back(l.s.id) }} data-where-started>
        <ArrowUp strokeWidth={2.25} />Where it started
      </button>
    </div>
  )
}
