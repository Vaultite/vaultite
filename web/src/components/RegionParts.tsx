import { memo, useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import type { RegionCtx, RegionItem, RegionWrapper } from "@/core/define"
import { placedOnce, useWrappedByPlugin, WrappedByPlugin } from "@/core/regions"
import { Catch, Drawn, Guard } from "@/components/Guard"

function Placed({ count, children }: { count: (by: number) => void; children: ReactNode }) {
  useLayoutEffect(() => { count(1); return () => count(-1) }, [count])
  return <>{children}</>
}

export function Wrap({ wrapper, ctx, reset, children }: { wrapper: RegionWrapper; ctx: RegionCtx; reset: string; children: ReactNode }) {
  const outer = useWrappedByPlugin()
  const times = useRef(0)
  const count = useCallback((by: number) => { times.current += by }, [])
  const [plainFor, setPlainFor] = useState<string | null>(null)
  const plain = plainFor === reset
  useLayoutEffect(() => { if (!plain && !placedOnce(times.current)) setPlainFor(reset) })
  if (plain) return <>{children}</>
  return (
    <Catch reset={reset} fallback={() => <>{children}</>}>
      <Drawn draw={() => {
        const placed = <Placed count={count}>{children}</Placed>, drawn = wrapper.render({ ...ctx, children: placed })
        return <WrappedByPlugin.Provider value={outer || drawn !== placed}>{drawn}</WrappedByPlugin.Provider>
      }} />
    </Catch>
  )
}

export const Added = memo(function Added({ item, ctx }: { item: RegionItem; ctx: RegionCtx }) {
  return <Guard what="This part" reset={ctx.path}><Drawn draw={() => item.render(ctx)} /></Guard>
})
