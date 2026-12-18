import { useCallback, useEffect, useState, type ReactNode } from "react"
import { BookOpen, Download, History } from "lucide-react"
import { choose, webPages } from "@vaultite"
import type { Go } from "./AddressBar"
import { hostOf } from "./address"
import type { Collection } from "./QuickList"
import { hasHistory, topSites, useHistoryChanged, type Suggestion } from "./history"
import { SiteIcon } from "./icons"

const action = "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-control px-3 text-[12px] text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"

function siteLabel(site: Suggestion) {
  const host = hostOf(site.url)
  const title = site.title.trim()
  return title && title.toLowerCase() === host.split(".")[0]?.toLowerCase() ? title : host
}

export function Start({ onOpen, children }: { onOpen: Go; children: ReactNode }) {
  const [sites, setSites] = useState<Suggestion[]>([])
  const read = useCallback(() => { if (hasHistory()) void topSites(6).then(setSites, () => setSites([])) }, [])
  useEffect(read, [read])
  useHistoryChanged(read)
  const show = (which: Collection) => void import("./QuickList").then(({ QuickList }) =>
    choose({ draw: (key, close) => <QuickList key={key} which={which} close={close} open={onOpen} /> }))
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
                    onClick={(e) => onOpen(s.url, "typed", e.metaKey || e.ctrlKey ? "back" : "here")}
                    onAuxClick={(e) => { if (e.button === 1) onOpen(s.url, "typed", "back") }}>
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
            <button type="button" aria-haspopup="dialog" onClick={() => show("Bookmarks")} className={action}><BookOpen className="size-3.5" />Bookmarks</button>
            {hasHistory() && <button type="button" aria-haspopup="dialog" onClick={() => show("History")} data-web-start-history className={action}><History className="size-3.5" />History</button>}
            {webPages?.download && <button type="button" aria-haspopup="dialog" onClick={() => show("Downloads")} className={action}><Download className="size-3.5" />Downloads</button>}
          </div>
        </div>
      </div>
    </div>
  )
}
