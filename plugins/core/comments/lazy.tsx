import { lazy } from "react"

export const Layer = lazy(() => import("./Margin").then((m) => ({ default: m.Layer })))
const panel = () => import("./Panel")
export const CommentsPanel = lazy(() => panel().then((m) => ({ default: m.CommentsPanel })))
export const CommentsView = lazy(() => panel().then((m) => ({ default: m.CommentsView })))
