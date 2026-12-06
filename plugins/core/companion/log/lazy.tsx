import { lazy, Suspense } from "react"
import { Arriving, isDesktop, share, type SidebarCtx } from "@vaultite"

const Log = lazy(() => import("./Log"))

export function LogPanel({ open, bounded, phone }: SidebarCtx) {
  if (!open || share) return null
  return <Suspense fallback={<Arriving className="min-h-40" />}><Log fit={phone ? "phone" : "panel"} head="panel" own={!!bounded} /></Suspense>
}

export function LogPage() {
  const fit = isDesktop() ? "page" : "phone"
  return <Suspense fallback={<Arriving className="h-full" />}><Log fit={fit} head={fit} own /></Suspense>
}
