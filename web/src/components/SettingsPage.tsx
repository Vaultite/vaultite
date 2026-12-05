import { useContext } from "react"
import type { Store } from "@/core/data"
import { openDetail } from "@/core/nav"
import { openPluginSettings, ShowSection, type SettingsPage } from "@/core/pluginSettings"
import { Catch } from "@/components/Guard"

const inSheets: ShowSection = (section) => (section.startsWith("plugin:") ? openPluginSettings(section.slice(7)) : openDetail(`settings-section/${encodeURIComponent(section)}`))

export function PluginPage({ store, page }: { store: Store; page: SettingsPage }) {
  const show = useContext(ShowSection) ?? inSheets
  const open = (key?: string) => show(key ? `${page.plugin.id}:${key}` : `plugin:${page.plugin.id}`, undefined, page.in ?? page.id)
  return (
    <div data-settings-page={page.id}>
      <Catch fallback={() => <p className="text-[13px] text-muted-foreground">This part couldn't be drawn.</p>}>{page.render({ store, open })}</Catch>
    </div>
  )
}
