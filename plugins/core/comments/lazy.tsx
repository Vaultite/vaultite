import { lazy, Suspense } from "react"
import { Arriving } from "@vaultite"
import { useInMargin } from "./showing"

const Layer = lazy(() => import("./Margin").then((m) => ({ default: m.Layer })))
const panel = () => import("./Panel")
export const CommentsPanel = lazy(() => panel().then((m) => ({ default: m.CommentsPanel })))
export const CommentsView = lazy(() => panel().then((m) => ({ default: m.CommentsView })))

export function Background() {
  const margin = useInMargin()
  return <Suspense fallback={<Arriving />}><Layer margin={margin} /></Suspense>
}
