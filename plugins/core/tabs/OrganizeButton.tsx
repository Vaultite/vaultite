import { LoaderCircle, WandSparkles } from "lucide-react"
import { commandItems, HeadingButton, menuFor } from "@vaultite"
import { canOrganize, organizeTabs, stopOrganizing, useOrganizing } from "./organizing"

const promptItems = () => commandItems("tabs:organize", "tabs:organize-prompt", "tabs:organize-prompt-reset")

export function OrganizeButton({ shown }: { shown: "hover" | "busy" }) {
  const on = useOrganizing()
  if (!canOrganize() || (shown === "busy") !== on) return null
  return on
    ? <HeadingButton icon={LoaderCircle} label="Stop organizing" data-organize-tabs="busy" className="[&>svg]:animate-spin" onClick={(e) => { e.stopPropagation(); stopOrganizing() }} />
    : <HeadingButton icon={WandSparkles} label="Organize tabs with Claude" data-organize-tabs onContextMenu={menuFor(promptItems)} onClick={(e) => { e.stopPropagation(); organizeTabs() }} />
}
