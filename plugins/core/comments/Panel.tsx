import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { Check, RotateCcw, X } from "lucide-react"
import { cn, fmtAgo, stem, ink, keyHint, Loading, Markdown, op, plural, Segmented, snippet, useFocusedFile, useKeptCount, type SidebarCtx } from "@vaultite"
import { accept, answer, type Comment, faces, getState, goTo, pick, reopen, review, subscribe, tintOf } from "./client"
import { cut, unsent } from "./kit"
import { inOrder } from "./showing"

type Filter = "open" | "resolved"

function usePast(path: string, open: Comment[]) {
  const [past, setPast] = useState<{ path: string; list: Comment[] } | null>(null)
  const key = open.map((c) => c.id).join()
  useEffect(() => {
    if (!path.endsWith(".md")) return setPast({ path, list: [] })
    let live = true
    op<{ past: Comment[] }>("comments.history", { path }).then((r) => live && setPast({ path, list: [...r.past].reverse() }), () => live && setPast({ path, list: [] }))
    return () => { live = false }
  }, [path, key])
  return past?.path === path ? past.list : null
}

export function CommentsPanel({ open, file, phone, bounded }: SidebarCtx) {
  const last = useFocusedFile()
  if (!open) return null
  return <Comments path={file || last.path} big={phone} box={!!bounded} />
}

export function CommentsView() {
  const { path } = useFocusedFile()
  return (
    <div className="pb-10" data-comments-view>
      <h1 className="mb-1 truncate text-[22px] leading-[28px] font-bold max-md:hidden">{path ? stem(path) : "Comments"}</h1>
      <p className="mb-4 text-[13px] text-muted-foreground max-md:text-[15px]">Its comments and suggestions. Follows the file you're on.</p>
      <Comments path={path} box={false} />
    </div>
  )
}

function Comments({ path, big, box }: { path: string; big?: boolean; box: boolean }) {
  const s = useSyncExternalStore(subscribe, getState)
  const [filter, setFilter] = useState<Filter>("open")
  const md = /\.md$/i.test(path)
  const mine = useMemo(() => (md ? inOrder(s.comments, path) : []), [s.comments, path, md])
  const past = usePast(path, mine)
  const resolved = useKeptCount(md ? `comments:resolved:${path}` : null, past?.length, 0)
  useEffect(() => { if (s.picked && mine.some((c) => c.id === s.picked)) setFilter("open") }, [s.picked, mine])
  const list = filter === "open" ? mine : past ?? []
  return (
    <div data-comments-panel className={cn("flex flex-col gap-1.5", box ? "min-h-0 flex-1 overflow-y-auto overscroll-contain" : "pb-1")}>
      <div className="flex min-h-7 items-center gap-2 pl-1">
        <div className="min-w-0 flex-1">{faces({ path, big })}</div>
        {md && <Segmented label="Show" value={filter} onChange={setFilter} small className="shrink-0"
          options={[{ value: "open", label: "Open", count: mine.length, attrs: { "data-filter": "open" } }, { value: "resolved", label: "Resolved", count: resolved, attrs: { "data-filter": "resolved" } }]} />}
      </div>
      {!md ? <p className="px-1.5 text-[13px] text-tertiary">Open a note to see its comments.</p>
        : filter === "resolved" && !past ? <Loading className="px-1.5 text-[13px] leading-[18px]" />
        : !list.length ? <p className="px-1.5 text-[13px] text-tertiary">{filter === "open" ? "No comments in this note." : "Nothing resolved yet."}</p>
        : list.map((c) => <Item key={c.id} n={c} picked={s.picked === c.id} resolved={filter === "resolved"} />)}
    </div>
  )
}

function Item({ n, picked, resolved }: { n: Comment; picked: boolean; resolved: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState("")
  const tint = tintOf(n.agent)
  useEffect(() => { if (picked) ref.current?.scrollIntoView({ block: "nearest" }) }, [picked])
  const go = () => { pick(n.id); goTo(n) }
  const send = () => { const t = draft.trim(); if (t && !answer(n.id, "reply", t)) return unsent(); setDraft("") }
  const suggestion = n.kind === "suggestion", proposal = n.kind === "proposal"
  const ready = (n.changes ?? []).filter((c) => !c.intent && !c.stale).length
  const btn = "grid size-6 shrink-0 cursor-pointer place-items-center rounded-control text-muted-foreground hover:bg-foreground/[0.07] hover:text-foreground max-sm:size-9"
  const verb = suggestion ? "suggests" : proposal ? (ready ? `proposes ${plural(ready, "change", "changes")}` : "is writing") : ""
  const where = resolved && n.dismissed ? fmtAgo(new Date(n.dismissed).toISOString()) : n.line ? `line ${n.line}${n.orphaned ? ", its text was removed" : ""}` : ""
  const primary = "flex h-7 cursor-pointer items-center gap-1 rounded-control px-2.5 text-[12.5px] font-semibold text-white max-sm:h-9"
  return (
    <div ref={ref} data-comment-card={n.id} data-picked={picked || undefined} tabIndex={0} aria-label={`${n.agent}'s ${n.kind}${n.line ? `, line ${n.line}` : ""}`}
      onClick={(e) => { if (!(e.target instanceof Element && e.target.closest("button, input, a"))) go() }}
      onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) go() }}
      className={cn("flex cursor-pointer flex-col gap-1.5 rounded-card border bg-card px-2.5 pt-2 pb-2.5 text-[13px] leading-snug outline-none transition-[border-color,box-shadow]",
        picked ? "border-transparent" : "border-border/50 hover:border-border focus-visible:border-border", resolved && "opacity-70")}
      style={picked ? { boxShadow: `0 0 0 1.5px color-mix(in srgb, ${tint} 65%, transparent), 0 4px 14px rgb(0 0 0 / .08)` } : undefined}>
      <div className="flex min-h-6 items-center gap-2">
        <Initial name={n.agent} tint={tint} />
        <span className="min-w-0 flex-1 truncate text-[12.5px]">
          <span className="font-semibold">{n.agent}</span>{verb && <span className="text-muted-foreground"> {verb}</span>}
          {where && <span className="text-tertiary"> · {where}</span>}
        </span>
        {resolved ? <button type="button" aria-label="Reopen" data-tip="Reopen" className={btn} onClick={() => { reopen(n.id); pick(n.id) }}><RotateCcw className="size-3.5" /></button>
          : <button type="button" aria-label={suggestion ? "Reject" : proposal ? "Reject all" : "Resolve"} data-tip={suggestion ? "Reject" : proposal ? "Reject all" : "Resolve"} className={btn}
            onClick={() => (proposal ? review(n.id, "reject") : answer(n.id, suggestion ? "reject" : "dismiss"))}>
            {suggestion || proposal ? <X className="size-3.5" /> : <Check className="size-3.5" />}
          </button>}
      </div>
      {n.find && (
        <div className="marked line-clamp-2 py-1 pr-2 text-[12px] leading-[17px] text-muted-foreground [--mark-tint:6%]" style={{ "--mark": tint }}>
          {suggestion ? <><span className="line-through">{cut(snippet(n.find), 120)}</span> <span className="font-medium" style={{ color: ink(tint) }}>{cut(snippet(n.replace ?? ""), 120)}</span></> : cut(snippet(n.find), 160)}
        </div>
      )}
      {n.text && <Markdown text={n.text} className="comments-md px-0.5" />}
      {n.replies?.map((r, i) => (
        <div key={i} className="flex gap-2 border-t border-border/50 pt-1.5">
          <Initial name={r.by === "user" ? "You" : n.agent} tint={r.by === "user" ? "var(--muted-foreground)" : tint} />
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-semibold">{r.by === "user" ? "You" : n.agent}</div>
            <Markdown text={r.text} className="comments-md" />
          </div>
        </div>
      ))}
      {!resolved && suggestion && (
        <div className="flex gap-1.5 pt-0.5">
          <button type="button" className={primary} style={{ background: tint }} onClick={() => void accept(n)}>
            <Check className="size-3.5" strokeWidth={2.5} />Accept<span className="opacity-70 [@media(pointer:coarse)]:hidden">{keyHint("Tab")}</span>
          </button>
        </div>
      )}
      {!resolved && proposal && ready > 0 && (
        <div className="flex gap-1.5 pt-0.5">
          <button type="button" className={primary} style={{ background: tint }} onClick={() => review(n.id, "accept")}>
            <Check className="size-3.5" strokeWidth={2.5} />Accept all
          </button>
        </div>
      )}
      {!resolved && !suggestion && !proposal && picked && (
        <input autoFocus={!big()} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Reply" enterKeyHint="send" aria-label="Reply"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); send() } else if (e.key === "Escape") { e.preventDefault(); pick(null) } }}
          className="h-7 rounded-control border border-border bg-background px-2 text-[13px] outline-none focus:border-foreground/30 max-sm:h-11 max-sm:text-[17px]" />
      )}
    </div>
  )
}

const Initial = ({ name, tint }: { name: string; tint: string }) => (
  <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full text-[10.5px] font-bold text-white" style={{ background: tint }}>{name.charAt(0).toUpperCase()}</span>
)

const big = () => matchMedia("(pointer: coarse)").matches
