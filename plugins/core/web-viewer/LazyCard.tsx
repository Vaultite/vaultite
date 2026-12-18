import { lazy, Suspense } from "react"
import type { WebCardProps } from "@vaultite"

const WebCard = lazy(() => import("./WebCard"))

export const LazyCard = (props: WebCardProps) => <Suspense fallback={<div className="size-full">{props.children}</div>}><WebCard {...props} /></Suspense>
