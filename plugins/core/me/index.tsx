import { User } from "lucide-react"
import { definePlugin } from "@vaultite"
import "./types"

export default definePlugin({
  files: { types: ["me"], icon: User, tint: "var(--people)" },
  mock: () => ({ me: { id: "ME", location: "Denver, CO", lat: 39.74, lon: -104.99, body: "" } }),
})
