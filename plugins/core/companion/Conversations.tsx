import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react"
import { Brain, Maximize2 } from "lucide-react"
import { cn, errorText, HeadingButton, Loading, notifyError, op, plural, today, type SidebarCtx } from "@vaultite"
import { AskLine } from "./AskLine"
import type { Exchange } from "./talkfold.ts"
import { getState, subscribe } from "./live"
import { JobRow, talkOf, Turn } from "./Page"
import { useDay } from "./talkday"
import { EarlierDays } from "./Earlier"
import { showContext } from "./session"

export function ConversationsPanel({ open, bounded }: SidebarCtx) {
  if (!open) return null
  return <Conversations fit={bounded ? "box" : "stack"} />
}

export function ConversationsView() {
  return (
    <div className="flex h-full min-h-0 flex-col bg-background" data-conversations-view>
      <Conversations fit="page" />
    </div>
  )
}

type Fit = "page" | "box" | "stack"

function Conversations({ fit }: { fit: Fit }) {
  const page = fit === "page"
  const off = useSyncExternalStore(subscribe, () => getState().mode === "off")
  if (off) return <p className="px-1.5 py-1 text-[13px] text-tertiary">The companion is off.</p>
  return (
    <div data-companion-panel className={cn("flex flex-col gap-1.5", fit === "stack" ? "pb-1" : "min-h-0 flex-1")}>
      {page && <div className="mx-auto flex w-full max-w-[44rem] items-center gap-2 px-4 pt-3 max-md:px-3"><PageButtons /></div>}
      <Talk fit={fit} />
    </div>
  )
}

const RECENT = 6

function Talk({ fit }: { fit: Fit }) {
  const day = today()
  const { data, error, again } = useDay(day)
  const name = useSyncExternalStore(subscribe, () => getState().name)
  const shown = data?.day === day ? data : null
  const items = talkOf(shown, day)
  const [sent, setSent] = useState<{ t: number; text: string }[]>([])
  const pending = sent.filter((x) => Date.now() - x.t < 60_000 && !shown?.exchanges.some((e) => e.t >= x.t - 5000 && e.text.trim() === x.text))
  const box = useRef<HTMLDivElement>(null)
  useAtEnd(box, `${items.length}:${items.at(-1)?.e?.said.length ?? 0}:${pending.length}`, fit === "stack")
  const earlier = fit === "stack" ? Math.max(0, items.length - RECENT) : 0
  const asked = (text: string): Exchange => ({ t: Date.now(), seq: -1, kind: "ask", text, where: "", voice: false, summoned: false, said: [], did: [] })
  const talk = !shown ? <Loading className="px-0.5 text-[13px] leading-[18px]" error={error ? errorText(error, "Couldn't read the companion's talk") : undefined} retry={again} />
    : !items.length && !pending.length ? <p className="px-0.5 text-[13px] text-tertiary">Nothing yet today.</p>
    : items.slice(earlier).map((x) => (x.e ? <Turn key={`e${x.e.seq}-${x.e.t}`} e={x.e} compact /> : <JobRow key={`j${x.j.id}`} j={x.j} />))
  const few = !!shown && items.length < RECENT
  const sentNow = (text: string) => { setSent((s) => [...s.slice(-4), { t: Date.now(), text }]); again() }
  if (fit === "page") return (
    <div data-companion-talk className="flex min-h-0 flex-1 flex-col">
      <div ref={box} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex w-full max-w-[44rem] flex-col gap-6 px-5 pt-4 pb-8 max-md:px-4">
          <EarlierDays before={day} auto={few} />
          <div className="text-center text-[11.5px] font-medium text-muted-foreground">Today</div>
          {talk}
          {pending.map((x) => <Turn key={`p${x.t}`} e={{ ...asked(x.text), t: x.t }} compact />)}
        </div>
      </div>
      <AskLine name={name} onSent={sentNow} className="relative mx-auto w-full max-w-[44rem] max-md:px-3
        before:pointer-events-none before:absolute before:inset-x-0 before:-top-6 before:h-6 before:bg-gradient-to-t before:from-background before:to-transparent" />
    </div>
  )
  return (
    <div data-companion-talk className={cn("flex flex-col gap-1.5", fit === "box" && "min-h-0 flex-1")}>
      <div className="flex min-h-6 items-center gap-1 pr-0.5 pl-1.5">
        <span className="flex-1 text-[12px] font-semibold text-muted-foreground">Today</span>
        <InContext />
        <OpenPage />
      </div>
      <div ref={box} className={cn("flex flex-col gap-4 px-1 pt-1 pb-4", fit === "box" && "min-h-0 flex-1 overflow-y-auto overscroll-contain")}>
        {earlier > 0 && <button type="button" data-companion-earlier className="cursor-pointer self-center rounded-[6px] px-2 py-0.5 text-[12px] text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={openPage}>{plural(earlier, "earlier turn")}</button>}
        {talk}
        {pending.map((x) => <Turn key={`p${x.t}`} e={{ ...asked(x.text), t: x.t }} compact />)}
      </div>
      <AskLine name={name} compact className="px-0.5" onSent={sentNow} />
    </div>
  )
}

const PageButtons = () => <><span className="flex-1" /><InContext /><OpenPage /></>
const InContext = () => (
  <HeadingButton icon={Brain} label="What it has in context now" className="max-sm:size-8" data-companion-context onClick={() => void showContext()} />
)
const openPage = () => void op("companion.page").catch((e) => notifyError(e, "Couldn't open its page"))
const OpenPage = () => (
  <HeadingButton icon={Maximize2} label="Open the Companion page" className="max-sm:size-8" data-companion-open-page onClick={openPage} />
)

function useAtEnd(ref: RefObject<HTMLDivElement | null>, key: string, outer = false) {
  const end = useRef(true)
  const scroller = () => { const el = ref.current; return el && outer ? scrollerOf(el) : el }
  const below = (sc: HTMLElement, el: HTMLElement) => outer ? (el.closest("[data-companion-talk]") ?? el).getBoundingClientRect().bottom - sc.getBoundingClientRect().bottom
    : sc.scrollHeight - sc.scrollTop - sc.clientHeight
  useEffect(() => {
    const sc = scroller(), el = ref.current
    if (!sc || !el) return
    const on = () => { end.current = below(sc, el) < 48 }
    sc.addEventListener("scroll", on, { passive: true })
    const ro = new ResizeObserver(() => { if (end.current) sc.scrollTop += Math.max(0, below(sc, el)) })
    ro.observe(sc)
    return () => { sc.removeEventListener("scroll", on); ro.disconnect() }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- it subscribes again only when outer changes
  }, [outer])
  useLayoutEffect(() => {
    const sc = scroller(), el = ref.current
    if (sc && el && end.current) sc.scrollTop += Math.max(0, below(sc, el))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- it scrolls only when key changes
  }, [key])
}

function scrollerOf(el: HTMLElement) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY
    if (y === "auto" || y === "scroll") return p
  }
  return null
}
