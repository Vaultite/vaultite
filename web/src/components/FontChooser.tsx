import { pickFont } from "@/components/FontPicker"
import { DEFAULT_FONTS, previewLook } from "@/core/appearance"
import { getPrefs, setPrefs } from "@/core/prefs"
import { openDetail } from "@/core/nav"
import { t } from "@/core/i18n"

export const fontInfo = () => ({
  interfaceFont: { label: t("Interface font"), sub: t("Sidebars, menus and the app's pages"), fallback: { name: t("System font"), css: DEFAULT_FONTS.ui } },
  textFont: { label: t("Text font"), sub: t("Notes' text"), fallback: { name: t("Interface font"), css: "var(--font-sans)" } },
  monoFont: { label: t("Monospace font"), sub: t("Code and terminals"), fallback: { name: t("System monospace"), css: DEFAULT_FONTS.code }, mono: true },
})
export type FontKey = keyof ReturnType<typeof fontInfo>

export const fontPicker = (k: FontKey, value: string) => {
  const f = fontInfo()[k]
  return { value, onChange: (v: string) => void setPrefs({ [k]: v }), label: f.label, heading: f.sub, fallback: f.fallback, mono: "mono" in f,
    preview: (v: string | null) => previewLook(v === null ? null : { [k]: v }) }
}

const fontOf = (k: FontKey) => { const raw = getPrefs()[k]; return typeof raw === "string" ? raw.trim() : "" }
export const fontSetting = (k: FontKey) => ({ value: () => fontOf(k) || fontInfo()[k].fallback.name, place: { get name() { return t("Appearance") }, open: () => openDetail("fonts") } })

export function chooseFont(k: FontKey) {
  void pickFont(fontPicker(k, fontOf(k)))
}
