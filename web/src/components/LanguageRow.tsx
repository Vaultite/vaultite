import { Languages } from "lucide-react"
import { setPrefs, usePrefs } from "@/core/prefs"
import { t, useCurrentLanguage } from "@/core/i18n"
import { resolveLanguage } from "@/core/language"
import LANGUAGES from "@/locales/languages.json"
import { choose } from "@/components/Chooser"
import { SettingRow } from "@/components/kit"

type Language = { id: string; name: string; review?: string }
const LANGUAGES_LIST: Language[] = [{ id: "en", name: "English" }, ...LANGUAGES]
const SYSTEM = "system"
const nameOf = (id: string) => LANGUAGES_LIST.find((l) => l.id === id)?.name ?? id
const detail = (l: Language) => (l.review ? t("Machine translation, needs review") : undefined)

export function LanguageRow() {
  const { language } = usePrefs()
  useCurrentLanguage()
  const system = nameOf(resolveLanguage(""))
  const picked = LANGUAGES_LIST.find((l) => l.id === language)
  const pick = () => choose({
    title: t("Language"), placeholder: t("Find a language"), current: picked?.id ?? SYSTEM,
    items: [{ id: SYSTEM, label: t("System ({language})", { language: system }), icon: Languages },
      ...LANGUAGES_LIST.map((l) => ({ id: l.id, label: l.name, detail: detail(l) }))],
    onPick: (it) => void setPrefs({ language: it.id === SYSTEM ? "" : it.id }),
  })
  const shown = picked ?? LANGUAGES_LIST.find((l) => l.id === resolveLanguage(""))
  const sub = shown?.review ? t("Machine translation, needs review") : picked ? undefined : t("Follows your system unless you pick one")
  return <SettingRow label={t("Language")} sub={sub} onClick={pick} data-settings-row="language" value={shown?.name ?? system} />
}
