import { useStore } from "@/core/data"
import { patch } from "@/core/http"
import { notifyError } from "@/core/notify"
import { setPrefs, usePrefs, type FolderGroup, type FolderView } from "@/core/prefs"
import { coreSwitch } from "@/core/switches"
import { SwitchRow } from "@/components/SwitchRow"
import { Group } from "@/components/kit"
import { SORTS } from "@/components/FileTree"
import { Field } from "@/components/SettingField"
import type { SettingDecl } from "../../../core/blocks.ts"
import { LINK_FORMATS } from "../../../core/linkformat.ts"
import { linkStyle } from "@/core/links"
import { setLinkFormat } from "@/core/linkstyle"
import { t } from "@/core/i18n"

const sorts = SORTS.flat()
const FOLDER_VIEWS: FolderView[] = ["grid", "list", "columns", "gallery"]
const FOLDER_GROUPS: FolderGroup[] = ["none", "kind", "modified"]
const switchOf = (row: string) => coreSwitch(`setting:${row}`)
type Key = "fileSort" | "folderView" | "folderGroup" | "folderLimit" | "attachmentFolder" | "linkFormat" | "excluded" | "samples"
const KEYS: Key[] = ["fileSort", "folderView", "folderGroup", "folderLimit", "attachmentFolder", "linkFormat", "excluded", "samples"]
const decls = (): Record<Key, SettingDecl> => ({
  fileSort: { type: "enum", default: "name", label: t("filesSettings.fileSort"), values: sorts.map((s) => s.value),
    labels: Object.fromEntries(sorts.map((s) => [s.value, s.label])), description: t("filesSettings.fileSortAbout") },
  folderView: { type: "enum", default: "list", label: t("filesSettings.folderView"), values: ["grid", "list", "columns", "gallery"],
    labels: { grid: t("filesSettings.folderViewGrid"), list: t("filesSettings.folderViewList"), columns: t("filesSettings.folderViewColumns"), gallery: t("filesSettings.folderViewGallery") },
    description: t("filesSettings.folderViewAbout") },
  folderGroup: { type: "enum", default: "none", label: t("filesSettings.folderGroup"), values: ["none", "kind", "modified"],
    labels: { none: t("filesSettings.folderGroupNone"), kind: t("filesSettings.folderGroupKind"), modified: t("filesSettings.folderGroupModified") },
    description: t("filesSettings.folderGroupAbout") },
  folderLimit: { type: "number", default: 0, min: 0, label: t("filesSettings.folderLimit"), description: t("filesSettings.folderLimitAbout") },
  attachmentFolder: { type: "string", default: "Attachments", label: t("filesSettings.attachmentFolder"), description: t("filesSettings.attachmentFolderAbout") },
  linkFormat: { type: "enum", default: "shortest", label: t("filesSettings.linkFormat"), values: LINK_FORMATS,
    labels: { shortest: t("filesSettings.linkFormatShortest"), relative: t("filesSettings.linkFormatRelative"), absolute: t("filesSettings.linkFormatAbsolute") },
    description: t("filesSettings.linkFormatAbout") },
  excluded: { type: "list", default: [], lines: true, label: t("filesSettings.excluded"), description: t("filesSettings.excludedAbout") },
  samples: { type: "list", default: [], lines: true, label: t("filesSettings.samples"), description: t("filesSettings.samplesAbout") },
})

/** What the sheet has, for the Settings page's search (the plugin's `settingsSearch`). */
export const filesSettingsSearch = KEYS.map((key) => ({ key, get label() { return decls()[key].label }, get description() { return decls()[key].description } }))

function saveFiles(key: string, v: unknown, seed: unknown) {
  const unset = v === null || v === undefined || v === ""
  const empty = unset && Array.isArray(seed) && seed.length > 0
  const same = unset || JSON.stringify(v) === JSON.stringify(seed)
  patch("config/files", { [key]: empty ? [] : same ? null : v }).catch((e) => notifyError(e, t("settings.couldntSave")))
}

export function FilesSettings() {
  const prefs = usePrefs()
  const { store } = useStore()
  const all = decls()
  const seeds = store?.settingDefaults?.files ?? {}, filing = store?.filing
  const at: SettingDecl = { ...all.attachmentFolder, default: seeds.attachmentFolder ?? all.attachmentFolder.default }
  const ex: SettingDecl = { ...all.excluded, default: seeds.excluded ?? [] }
  const own = (v: unknown, d: unknown) => (JSON.stringify(v) === JSON.stringify(d) ? undefined : v)
  return (
    <Group>
      <SwitchRow s={switchOf("show-hidden")} />
      <SwitchRow s={switchOf("show-archived")} />
      <Field k="fileSort" d={all.fileSort} value={prefs.fileSort} set={(v) => void setPrefs({ fileSort: sorts.find((s) => s.value === v)?.value ?? "name" })} />
      <Field k="folderView" d={all.folderView} value={prefs.folderView} set={(v) => void setPrefs({ folderView: FOLDER_VIEWS.find((x) => x === v) ?? "list" })} />
      <Field k="folderGroup" d={all.folderGroup} value={prefs.folderGroup} set={(v) => void setPrefs({ folderGroup: FOLDER_GROUPS.find((x) => x === v) ?? "none" })} />
      <Field k="folderLimit" d={all.folderLimit} value={prefs.folderLimit}
        set={(v) => void setPrefs({ folderLimit: typeof v === "number" && v >= 0 ? Math.floor(v) : 0 })} />
      <SwitchRow s={switchOf("auto-reveal")} />
      {filing && <Field k="attachmentFolder" d={at} value={own(filing.attachments, at.default)} set={(v) => saveFiles("attachmentFolder", v, seeds.attachmentFolder)} />}
      <SwitchRow s={switchOf("wikilinks")} />
      {filing && <Field k="linkFormat" d={all.linkFormat} value={linkStyle(store).format}
        set={(v) => setLinkFormat(LINK_FORMATS.find((f) => f === v) ?? "shortest")} />}
      {filing && <Field k="excluded" d={ex} value={filing.excluded} set={(v) => saveFiles("excluded", v, seeds.excluded)} />}
      {filing && <Field k="samples" d={all.samples} value={filing.samples ?? []} set={(v) => saveFiles("samples", v, undefined)} />}
    </Group>
  )
}
