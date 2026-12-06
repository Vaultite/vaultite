import { definePlugin } from "@vaultite"
import { GenUiFence } from "./GenUi"
import { ChartFence } from "./ChartFence"

export default definePlugin({
  fences: { genui: (ctx) => <GenUiFence {...ctx} />, chart: (ctx) => <ChartFence {...ctx} /> },
})
