import type { Store } from "@/core/data"
import { brief } from "@/core/brief"
import { afterSheets } from "@/core/nav"
import { useShowSection } from "@/core/pluginSettings"
import { editPrompt, resetPrompt } from "@/core/prompts"
import { capitalize } from "@/lib/utils"
import { Button } from "@/components/Button"
import { Group, GroupNote, SettingRow } from "@/components/kit"

export function PromptsRow({ store }: { store: Store }) {
  const show = useShowSection(), list = store.prompts ?? [], edited = list.filter((p) => p.edited).length
  if (!list.length) return null
  return (
    <Group>
      <SettingRow label="Prompts" sub="How the app's AI features decide" value={edited ? `${edited} edited` : undefined} onClick={() => show("prompts")} data-settings-row="prompts" />
    </Group>
  )
}

export function PromptsPanel({ store }: { store: Store }) {
  const list = store.prompts ?? []
  if (!list.length) return <p className="text-[15px] text-muted-foreground">No AI feature that's on has a prompt.</p>
  return (
    <div>
      <Group>
        {list.map((p) => (
          <SettingRow key={p.id} label={p.name} sub={capitalize(p.problem ?? brief(p.about))} value={p.edited ? "Edited" : "Default"} data-settings-row={`prompt-${p.id}`}>
            {p.edited && <Button look="quiet" size="small" onClick={() => void resetPrompt(p.id)}>Reset</Button>}
            <Button size="small" onClick={() => afterSheets(() => void editPrompt(p.id))}>Edit</Button>
          </SettingRow>
        ))}
      </Group>
      <GroupNote>Each is a file of yours in .vaultite/prompts. What Claude is sent and the format of its answer stay fixed.</GroupNote>
    </div>
  )
}
