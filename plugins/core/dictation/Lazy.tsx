import { lazy, Suspense } from "react"
import { Arriving } from "@vaultite"

const View = lazy(() => import("./Dictations").then((m) => ({ default: m.DictationsView })))

export const LazyDictations = () => <Suspense fallback={<Arriving />}><View /></Suspense>
