import { useCallback, useEffect, useId, useState } from "react"
import { BookOpen, Download, History, Search } from "lucide-react"
import { commandKeys, openView, useStore, webPages } from "@vaultite"
import { hostOf } from "./address"
import { showDownloads } from "./downloads"
import { hasHistory, topSites, useHistoryChanged, type Suggestion } from "./history"
import { SiteIcon } from "./icons"
import { openBookmarksNote } from "./Star"

function Horizon() {
  const sky = useId(), lake = useId()
  return (
    <svg aria-hidden viewBox="0 0 640 166" className="w-full text-primary [mask-image:linear-gradient(to_right,transparent,black_22%,black_78%,transparent)]">
      <defs>
        <radialGradient id={sky} cx=".5" cy=".75" r=".75">
          <stop stopColor="var(--orange)" stopOpacity=".19" />
          <stop offset="1" stopColor="var(--orange)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={lake} x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".19" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <ellipse cx="320" cy="64" rx="214" ry="70" fill={`url(#${sky})`} />
      <circle cx="320" cy="76" r="33" fill="var(--orange)" opacity=".75" />
      <path fill="none" stroke="var(--foreground)" strokeLinecap="round" opacity=".5" strokeWidth="1.5" d="M381 37q5 0 8 4q2-5 8-6m13 12q3 0 5 3q2-4 6-4m-55 6q3 0 5 3q1-3 5-4" />
      <path fill="currentColor" opacity=".14" d="M0 92L94 61L140 71L197 43L225 56L233 54L289 83L316 77L352 88L406 64L422 68L474 39L530 64L640 54V113H0Z" />
      <path fill="currentColor" opacity=".24" d="M0 64L78 43L120 59L138 55L165 70L198 67L272 96L335 89L390 98L431 82L453 81L499 58L528 65L584 45L640 80V113H0Z" />
      <path fill="currentColor" opacity=".39" d="M0 74Q87 56 174 90T315 113H0ZM340 113Q410 89 463 92T604 60L640 57V113Z" />
      <path fill={`url(#${lake})`} d="M0 113H640V166H0Z" />
      <path fill="currentColor" opacity=".65" d="M0 71Q42 66 101 94T215 117L0 128ZM640 77Q605 63 543 93T449 121L640 129Z" />
      <path stroke="var(--orange)" strokeLinecap="round" opacity=".55" strokeWidth="2" d="M286 117h68m-56 5h40m-21 5h28m-38 6h19m-8 6h9" />
      <path stroke="currentColor" opacity=".24" d="M63 132h183m-101-7h129m75 4h141m-96 8h153m-298 3h39m144 5h74" />
    </svg>
  )
}

function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setTimeout(() => setNow(new Date()), 60_000 - Date.now() % 60_000)
    return () => clearTimeout(timer)
  }, [now])
  return (
    <time dateTime={now.toISOString()} className="block text-center">
      <span className="block text-[clamp(42px,9cqw,64px)] leading-tight font-light tracking-tight tabular-nums">
        {now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
      </span>
      <span className="text-[14px] text-muted-foreground">{now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</span>
    </time>
  )
}

const action = "inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg px-3 text-[13px] text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"

export function Start({ onOpen, onSearch }: { onOpen: (url: string, newTab: boolean) => void; onSearch: () => void }) {
  const [sites, setSites] = useState<Suggestion[]>([])
  const read = useCallback(() => { if (hasHistory()) void topSites(8).then(setSites, () => setSites([])) }, [])
  useEffect(read, [read])
  useHistoryChanged(read)
  const marks = useStore().store?.bookmarksNote
  return (
    <div className="flex size-full flex-col overflow-y-auto px-5 py-12" data-web-start>
      <div className="mx-auto my-auto w-full max-w-[600px] pb-[6vh]">
        <Clock />
        <Horizon />
        {sites.length > 0 ? (
          <section className="mt-4" aria-label="Frequently visited">
            <h2 className="mb-2 px-2.5 text-[13px] font-medium text-muted-foreground">Frequently visited</h2>
            <div className="grid grid-cols-1 gap-1 @xs/site:grid-cols-2 @lg/site:grid-cols-4">
              {sites.map((s) => (
                <button key={s.url} type="button" data-web-top={s.url} data-tip={s.url}
                  className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg p-2.5 text-left text-[13px] hover:bg-foreground/[0.06]"
                  onClick={(e) => onOpen(s.url, e.metaKey || e.ctrlKey)}
                  onAuxClick={(e) => { if (e.button === 1) onOpen(s.url, true) }}>
                  <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-foreground/[0.05]">
                    <SiteIcon url={s.url} className="size-4 text-muted-foreground" />
                  </span>
                  <span className="truncate">{hostOf(s.url)}</span>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <div className="mt-4 flex justify-center">
            <button type="button" className={action} onClick={onSearch}>
              <Search className="size-4" />Search or type an address
              <kbd className="text-[12px]">{commandKeys("web:address")}</kbd>
            </button>
          </div>
        )}
        <div className="mt-5 flex flex-wrap justify-center gap-1 border-t border-border/60 pt-4">
          {marks && <button type="button" onClick={openBookmarksNote} className={action}><BookOpen className="size-4" />Bookmarks</button>}
          {hasHistory() && <button type="button" onClick={() => openView("web-history", { newTab: true })} data-web-start-history className={action}><History className="size-4" />History</button>}
          {webPages?.download && <button type="button" onClick={(e) => showDownloads(e.currentTarget)} aria-haspopup="menu" className={action}><Download className="size-4" />Downloads</button>}
        </div>
      </div>
    </div>
  )
}
