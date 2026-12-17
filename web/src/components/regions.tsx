import { Fragment, type ReactNode } from "react"
import type { Region, RegionCtx } from "@/core/define"
import { regionItems, regionWrappers, usePluginsVersion } from "@/core/plugins"
import { usePrefs } from "@/core/prefs"
import { ADDED_SORT, inOrder } from "@/core/regions"
import { Added, Wrap } from "@/components/RegionParts"

type OwnPart = { key: string; sort: number; node: ReactNode }
type DrawRegion = (at: Region, ctx: RegionCtx, own?: OwnPart[], on?: boolean) => ReactNode

export function useRegions(): DrawRegion {
  const { disabled } = usePrefs()
  usePluginsVersion()
  return (at, ctx, own = [], on = true) => {
    const added = on ? regionItems(disabled, at) : []
    const parts = inOrder(own, added.map(({ key, item }) => ({ key, sort: item.sort ?? ADDED_SORT, node: <Added key={key} item={item} ctx={ctx} /> })))
    const drawn: ReactNode = parts.map((p) => <Fragment key={p.key}>{p.node}</Fragment>)
    const wrapped = (on ? regionWrappers(disabled, at) : []).reduceRight<ReactNode>((inner, w) =>
      <Wrap key={w.key} name={`${w.key}'s wrapper of ${at}`} wrapper={w.item} ctx={ctx} reset={ctx.path}>{inner}</Wrap>, drawn)
    return <div data-region={at} className="contents">{wrapped}</div>
  }
}
