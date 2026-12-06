import { lazy, Suspense } from "react"
import { Arriving } from "@vaultite"

const View = lazy(() => import("./CloudPage").then((m) => ({ default: m.CloudView })))

export const LazyCloudView = () => <Suspense fallback={<Arriving />}><View /></Suspense>
