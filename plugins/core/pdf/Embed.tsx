import { lazy, Suspense, useEffect, useRef, useState } from "react"
import { Loading, type FormatCtx } from "@vaultite"

const Reader = lazy(() => import("./Reader"))
export function Page(ctx: FormatCtx) {
  return <Suspense fallback={<Loading />}><Reader key={ctx.url} {...ctx} /></Suspense>
}

const Excerpt = lazy(() => import("./Excerpt"))

export default function Embed(ctx: FormatCtx) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, show] = useState(false)
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => show(entry.isIntersecting), { rootMargin: "400px" })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  return <div ref={ref} data-pdf-embed={ctx.path} className="size-full">
    {shown && <Suspense fallback={<Loading />}><Excerpt {...ctx} /></Suspense>}
  </div>
}
