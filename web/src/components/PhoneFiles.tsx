import { useEffect, useLayoutEffect, useState } from "react"
import { FileView } from "@/components/FileView"
import { useTabLabels } from "@/components/Tabs"
import { PaneContext } from "@/core/pane"
import { here, paneTab, useWorkspace } from "@/core/workspace"
import { besideOf, swipeSideways, useSwipe } from "@/core/phoneTabs"
import { useTabShot } from "@/core/tabShots"
import { allPanes, type Pane } from "../../../core/layout.ts"
import type { Store } from "@/core/data"
import { fileTarget, isFileTarget, tabPath } from "../../../core/target.ts"

const KEEP = 4

type Slot = { key: string; pane: string; path: string }
let reshown = false
export const keptShown = () => reshown

const contexts = new Map<string, { pane: string; tab: string; focused: boolean; hidden?: boolean }>()
function contextOf(pane: string, tab: string, shown: boolean) {
  const k = `${pane}\n${tab}\n${shown}`
  let c = contexts.get(k)
  if (!c) {
    if (contexts.size > 64) contexts.clear()
    c = shown ? { pane, tab, focused: true } : { pane, tab, focused: false, hidden: true }
    contexts.set(k, c)
  }
  return c
}

export function PhoneFiles({ store, pane, path }: { store: Store; pane: string; path: string | null }) {
  useWorkspace()
  const open = new Set(allPanes(here()).map((p) => p.id))
  const [state, setState] = useState<{ slots: Slot[]; recent: string[]; near: string }>({ slots: [], recent: [], near: "" })
  const key = path === null ? null : `${pane}\n${path}`
  const beside = besideOf(useSwipe()).map((b) => [b.pane, b.side] as const)
  const near = new Map(beside.flatMap(([p, k]) => { const f = tabPath(p.to), at: string = `${p.id}\n${f}`; return f === null ? [] : [[at, k] as const] }))
  let next = state
  const recent = [...(key ? [key] : []), ...state.recent.filter((k) => k !== key && open.has(k.split("\n")[0]))].slice(0, KEEP)
  const nearKey = [...near.keys()].join("\0")
  if (recent.join("\0") !== state.recent.join("\0") || nearKey !== state.near) {
    const keep = new Set([...recent, ...near.keys()])
    const slots = state.slots.filter((s) => keep.has(s.key))
    for (const [k, p] of [...(key && path !== null ? [[key, { id: pane, path }] as const] : []), ...[...near.keys()].map((k) => [k, { id: k.split("\n")[0], path: k.slice(k.indexOf("\n") + 1) }] as const)]) {
      if (!slots.some((s) => s.key === k)) slots.push({ key: k, pane: p.id, path: p.path })
    }
    next = { slots, recent, near: nearKey }
    reshown = !!key && state.slots.some((s) => s.key === key)
    setState(next)
  }
  useLayoutEffect(() => {
    const a = document.activeElement
    if (a instanceof HTMLElement && a.closest("[data-kept]")) a.blur()
  }, [key])
  useEffect(swipeSideways, [])
  return <>
    {next.slots.map((s) => {
      const shown = s.key === key, side = shown ? undefined : near.get(s.key)
      return (
        <PaneContext.Provider key={s.key} value={contextOf(s.pane, paneTab(s.pane)?.id ?? "", shown)}>
          <div data-ui={`pane:${s.pane}`} data-kept={shown ? undefined : ""} data-beside={side} data-to={side ? fileTarget(s.path) : undefined}
            aria-hidden={side ? true : undefined} style={shown || side ? undefined : { display: "none" }}>
            <div><FileView store={store} path={s.path} pane /></div>
          </div>
        </PaneContext.Provider>
      )
    })}
    {beside.filter(([p]) => !isFileTarget(p.to)).map(([p, side]) => <StandIn key={p.id} store={store} pane={p} side={side} />)}
  </>
}

function StandIn({ store, pane, side }: { store: Store; pane: Pane; side: -1 | 1 }) {
  const shot = useTabShot(pane.id, pane.to)
  const info = useTabLabels(store)(pane), Icon = info.icon
  return (
    <div data-kept="" data-beside={side} data-to="" aria-hidden inert>
      <div>
        {shot ? <img src={shot} alt="" decoding="async" draggable={false} className="-mx-4 block w-[calc(100%+2rem)] max-w-none" />
          : <div className="flex flex-col items-center gap-3 pt-[28vh] text-center">
            <Icon className={info.tint ? "size-12" : "size-12 text-muted-foreground"} strokeWidth={1.5} style={info.tint ? { color: info.tint } : undefined} />
            <span className="max-w-full truncate text-[17px] font-semibold">{info.label}</span>
          </div>}
      </div>
    </div>
  )
}
