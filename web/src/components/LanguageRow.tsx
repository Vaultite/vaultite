import { Languages } from "lucide-react"
import { setPrefs, usePrefs } from "@/core/prefs"
import { LANGUAGES_LIST, resolveLanguage, t, useCurrentLanguage, type Language } from "@/core/i18n"
import { choose } from "@/components/Chooser"
import { SettingRow } from "@/components/kit"

const SYSTEM = "system"
const nameOf = (id: string) => LANGUAGES_LIST.find((l) => l.id === id)?.name ?? id
const detail = (l: Language) => (l.review ? t("appearance.languageNeedsReview") : undefined)

export function LanguageRow() {
  const { language } = usePrefs()
  useCurrentLanguage()
  const system = nameOf(resolveLanguage(""))
  const picked = LANGUAGES_LIST.find((l) => l.id === language)
  const pick = () => choose({
    title: t("appearance.language"), placeholder: t("appearance.languageFind"), current: picked?.id ?? SYSTEM,
    items: [{ id: SYSTEM, label: t("appearance.languageSystem", { language: system }), icon: Languages },
      ...LANGUAGES_LIST.map((l) => ({ id: l.id, label: l.name, detail: detail(l) }))],
    onPick: (it) => void setPrefs({ language: it.id === SYSTEM ? "" : it.id }),
  })
  const sub = picked?.review ? t("appearance.languageNeedsReview") : t("appearance.languageSub")
  return (
    <SettingRow label={t("appearance.language")} sub={sub} onClick={pick} data-settings-row="language"
      value={picked ? picked.name : t("appearance.languageSystem", { language: system })} />
  )
}
