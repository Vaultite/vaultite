import { useStore } from "@/core/data"
import { patch } from "@/core/http"
import { notifyError } from "@/core/notify"
import { setPrefs, usePrefs, type FolderGroup, type FolderView } from "@/core/prefs"
import { coreSwitch } from "@/core/switches"
import { SwitchRow } from "@/components/SwitchRow"
import { Group } from "@/components/kit"
import { decls, sorts } from "@/components/filesDecls"
import { Field } from "@/components/SettingField"
import type { SettingDecl } from "../../../core/blocks.ts"
import { LINK_FORMATS } from "../../../core/linkformat.ts"
import { linkStyle } from "@/core/links"
import { setLinkFormat } from "@/core/linkstyle"
import { t } from "@/core/i18n"

const FOLDER_VIEWS: FolderView[] = ["grid", "list", "columns", "gallery"]
const FOLDER_GROUPS: FolderGroup[] = ["none", "kind", "modified"]
const switchOf = (row: string) => coreSwitch(`setting:${row}`)

function saveFiles(key: string, v: unknown, seed: unknown) {
  const unset = v === null || v === undefined || v === ""
  const empty = unset && Array.isArray(seed) && seed.length > 0
  const same = unset || JSON.stringify(v) === JSON.stringify(seed)
  patch("config/files", { [key]: empty ? [] : same ? null : v }).catch((e) => notifyError(e, t("Couldn't save it")))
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
