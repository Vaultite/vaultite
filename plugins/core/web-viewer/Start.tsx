import { useCallback, useEffect, useState, type ReactNode } from "react"
import { BookOpen, Download, History } from "lucide-react"
import { openView, useStore, webPages } from "@vaultite"
import { hostOf } from "./address"
import { showDownloads } from "./downloads"
import { hasHistory, topSites, useHistoryChanged, type Suggestion } from "./history"
import { SiteIcon } from "./icons"
import { openBookmarksNote } from "./Star"

const action = "inline-flex h-8 cursor-pointer items-center gap-2 rounded-control px-3 text-[13px] text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"

export function Start({ onOpen, children }: { onOpen: (url: string, newTab: boolean) => void; children: ReactNode }) {
  const [sites, setSites] = useState<Suggestion[]>([])
  const read = useCallback(() => { if (hasHistory()) void topSites(8).then(setSites, () => setSites([])) }, [])
  useEffect(read, [read])
  useHistoryChanged(read)
  const marks = useStore().store?.bookmarksNote
  return (
    <div data-web-start className="size-full overflow-y-auto px-4 pb-6 [scrollbar-gutter:stable_both-edges]">
      <div className="mx-auto w-full max-w-[680px]">
        {children}
        <div data-web-shortcuts>
          {sites.length > 0 && (
            <section className="mt-4" aria-label="Frequently visited">
              <h2 className="mb-2 px-2.5 text-[13px] font-medium text-muted-foreground">Frequently visited</h2>
              <div className="grid grid-cols-1 gap-1 @xs/site:grid-cols-2 @lg/site:grid-cols-4">
                {sites.map((s) => (
                  <button key={s.url} type="button" data-web-top={s.url} data-tip={s.url}
                    className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-control p-2.5 text-left text-[13px] hover:bg-foreground/[0.06]"
                    onClick={(e) => onOpen(s.url, e.metaKey || e.ctrlKey)}
                    onAuxClick={(e) => { if (e.button === 1) onOpen(s.url, true) }}>
                    <span className="grid size-8 shrink-0 place-items-center rounded-control bg-foreground/[0.05]">
                      <SiteIcon url={s.url} className="size-4 text-muted-foreground" />
                    </span>
                    <span className="truncate">{hostOf(s.url)}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
          <div className="mt-4 flex flex-wrap justify-center gap-1">
            {marks && <button type="button" onClick={openBookmarksNote} className={action}><BookOpen className="size-4" />Bookmarks</button>}
            {hasHistory() && <button type="button" onClick={() => openView("web-history", { newTab: true })} data-web-start-history className={action}><History className="size-4" />History</button>}
            {webPages?.download && <button type="button" onClick={(e) => showDownloads(e.currentTarget)} aria-haspopup="menu" className={action}><Download className="size-4" />Downloads</button>}
          </div>
        </div>
      </div>
    </div>
  )
}
