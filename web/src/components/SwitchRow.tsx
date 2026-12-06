import { switchName, useSwitches, type SwitchDef } from "@/core/switches"
import { t } from "@/core/i18n"
import { ResetButton, SettingRow } from "@/components/kit"
import { Switch } from "@/components/Switch"
import { switchPictures } from "@/components/SettingPictures"
import { brief } from "@/core/brief"

export function SwitchRow({ s }: { s: SwitchDef }) {
  useSwitches()
  const row = s.plugin ? undefined : s.id.replace(/^setting:/, "")
  const at = row ? { "data-settings-row": row } : { "data-setting": s.plugin!.key }
  const full = s.sub?.() ?? "", short = brief(full), name = switchName(s)
  return (
    <SettingRow label={name} sub={short && short !== full.replace(/\.$/, "") ? <span data-tip={full}>{short}</span> : short || undefined} preview={row ? switchPictures(row, s.get(), s.set) : undefined} {...at}>
      {s.reset && <ResetButton on={s.reset.shown()} onClick={s.reset.run} label={t("appearance.resetNamed", { name })} />}
      <Switch on={s.get()} onChange={(on) => void s.set(on)} label={name} />
    </SettingRow>
  )
}
