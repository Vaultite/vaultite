import { lazy, Suspense, type ComponentProps } from "react"
import { Arriving } from "@vaultite"

const Panel = lazy(() => import("./Sites").then((m) => ({ default: m.SitesPanel })))
const View = lazy(() => import("./Sites").then((m) => ({ default: m.SitesView })))
const Settings = lazy(() => import("./Sites").then((m) => ({ default: m.SitesSettings })))

export const LazySitesPanel = (props: ComponentProps<typeof Panel>) => <Suspense fallback={<Arriving />}><Panel {...props} /></Suspense>
export const LazySitesView = (props: ComponentProps<typeof View>) => <Suspense fallback={<Arriving />}><View {...props} /></Suspense>
export const LazySitesSettings = () => <Suspense fallback={<Arriving />}><Settings /></Suspense>
