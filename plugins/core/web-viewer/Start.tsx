import { useCallback, useEffect, useState, type ReactNode } from "react"
import { BookOpen, Download, History } from "lucide-react"
import { openView, useStore, webPages } from "@vaultite"
import { hostOf } from "./address"
import { showDownloads } from "./downloads"
import { hasHistory, topSites, useHistoryChanged, type Suggestion } from "./history"
import { SiteIcon } from "./icons"
import { openBookmarksNote } from "./Star"

const action = "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-control px-3 text-[12px] text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"

function siteLabel(site: Suggestion) {
  const host = hostOf(site.url)
  const title = site.title.trim()
  return title && title.toLowerCase() === host.split(".")[0]?.toLowerCase() ? title : host
}

export function Start({ onOpen, children }: { onOpen: (url: string, newTab: boolean) => void; children: ReactNode }) {
  const [sites, setSites] = useState<Suggestion[]>([])
  const read = useCallback(() => { if (hasHistory()) void topSites(6).then(setSites, () => setSites([])) }, [])
  useEffect(read, [read])
  useHistoryChanged(read)
  const marks = useStore().store?.bookmarksNote
  return (
    <div data-web-start className="size-full overflow-y-auto px-4 pb-6 [scrollbar-gutter:stable_both-edges]">
      <div className="mx-auto w-full">
        {children}
        <div data-web-shortcuts>
          {sites.length > 0 && (
            <section className="mt-6" aria-label="Frequently visited">
              <div className="mx-auto flex flex-wrap justify-center gap-y-3">
                {sites.map((s) => (
                  <button key={s.url} type="button" data-web-top={s.url} data-tip={s.url}
                    className="flex min-w-0 cursor-pointer flex-col items-center gap-2 rounded-control px-0.5 py-1.5 text-[12px] hover:bg-foreground/[0.06]"
                    onClick={(e) => onOpen(s.url, e.metaKey || e.ctrlKey)}
                    onAuxClick={(e) => { if (e.button === 1) onOpen(s.url, true) }}>
                    <span className="grid size-10 shrink-0 place-items-center rounded-card border-[0.5px] border-border bg-card shadow-sm">
                      <SiteIcon url={s.url} className="size-[21px] text-muted-foreground" />
                    </span>
                    <span className="max-w-full truncate">{siteLabel(s)}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
          <div className="mt-5 flex flex-wrap justify-center gap-1">
            {marks && <button type="button" onClick={openBookmarksNote} className={action}><BookOpen className="size-3.5" />Bookmarks</button>}
            {hasHistory() && <button type="button" onClick={() => openView("web-history", { newTab: true })} data-web-start-history className={action}><History className="size-3.5" />History</button>}
            {webPages?.download && <button type="button" onClick={(e) => showDownloads(e.currentTarget)} aria-haspopup="menu" className={action}><Download className="size-3.5" />Downloads</button>}
          </div>
        </div>
      </div>
    </div>
  )
}
