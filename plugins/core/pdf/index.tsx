import { FileType } from "lucide-react"
import { definePlugin } from "@vaultite"
import Embed, { Page } from "./Embed"

const reader = definePlugin({
  formats: { pdf: {
    exts: ["pdf"], icon: FileType, binary: true, layout: "pane",
    render: (ctx) => <Page {...ctx} />,
    embed: (ctx) => <Embed {...ctx} />,
  } },
})

export default reader
