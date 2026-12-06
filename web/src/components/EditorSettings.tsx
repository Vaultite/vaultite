import type { Store } from "@/core/data"
import { EDITING_MODES, editorSet, NOTE_VIEWS, PROPERTIES_SHOWN, setEditor, useEditorSettings, type EditingMode, type NoteView, type PropertiesShown } from "@/core/editorPrefs"
import { useDesktop } from "@/core/platform"
import { coreSwitch } from "@/core/switches"
import { indentOf, INDENTS, type Indent } from "@/core/choices"
import { Group, ResetButton, Section, Segmented, SettingRow } from "@/components/kit"
import { SwitchRow } from "@/components/SwitchRow"
import { t } from "@/core/i18n"
import { PluginSwitches } from "@/components/PluginSwitches"
import { propertiesPreview } from "@/components/SettingPictures"

const FlagRow = ({ row }: { row: string }) => <SwitchRow s={coreSwitch(`setting:${row}`)} />

export function EditorPanel({ store }: { store: Store }) {
  const e = useEditorSettings(store)
  const desktop = useDesktop()
  return (
    <div className="flex flex-col gap-6">
      <Section title={t("editor.views")}>
        <Group>
          <SettingRow stack label={t("choices.defaultView")} data-settings-row="default-view">
            <div className="flex w-full min-w-0 items-center gap-1 sm:w-auto sm:shrink-0">
              <ResetButton on={editorSet("defaultView")} onClick={() => setEditor({ defaultView: null })} label={t("editor.resetDefaultView")} />
              <Segmented<NoteView> label={t("choices.defaultView")} value={e.defaultView ?? (desktop ? "editing" : "reading")} onChange={(v) => setEditor({ defaultView: v })}
                className="min-w-0 flex-1 sm:w-[240px] sm:flex-none" options={NOTE_VIEWS} />
            </div>
          </SettingRow>
          <SettingRow stack label={t("choices.editingMode")} data-settings-row="editing-mode">
            <div className="flex w-full min-w-0 items-center gap-1 sm:w-auto sm:shrink-0">
              <ResetButton on={editorSet("editingMode")} onClick={() => setEditor({ editingMode: null })} label={t("editor.resetEditingMode")} />
              <Segmented<EditingMode> label={t("choices.editingMode")} value={e.editingMode} onChange={(v) => setEditor({ editingMode: v })}
                className="min-w-0 flex-1 sm:w-[240px] sm:flex-none" options={EDITING_MODES} />
            </div>
          </SettingRow>
        </Group>
      </Section>
      <Section title={t("editor.page")}>
        <Group>
          <FlagRow row="readable-line-length" />
          <FlagRow row="show-inline-title" />
          <SettingRow stack label={t("choices.propertiesInDocument")} data-settings-row="properties-in-document"
            preview={propertiesPreview(e.propertiesInDocument)}>
            <div className="flex w-full min-w-0 items-center gap-1 sm:w-auto sm:shrink-0">
              <ResetButton on={editorSet("propertiesInDocument")} onClick={() => setEditor({ propertiesInDocument: null })} label={t("editor.resetPropertiesInDocument")} />
              <Segmented<PropertiesShown> label={t("choices.propertiesInDocument")} value={e.propertiesInDocument} onChange={(v) => setEditor({ propertiesInDocument: v })}
                className="min-w-0 flex-1 sm:w-[240px] sm:flex-none"
                options={PROPERTIES_SHOWN} />
            </div>
          </SettingRow>
        </Group>
      </Section>
      <Section title={t("editor.typing")}>
        <Group>
          <FlagRow row="spellcheck" />
          <SettingRow stack label={t("choices.indent")} data-settings-row="indent">
            <div className="flex w-full min-w-0 items-center gap-1 sm:w-auto sm:shrink-0">
              <ResetButton on={editorSet("useTab") || editorSet("tabSize")} label={t("editor.resetIndent")}
                onClick={() => setEditor({ useTab: null, tabSize: null })} />
              <Segmented<Indent> label={t("choices.indent")} value={indentOf(e)} className="min-w-0 flex-1 sm:w-[240px] sm:flex-none"
                onChange={(v) => setEditor(v === "tab" ? { useTab: true } : { useTab: false, tabSize: Number(v) })}
                options={INDENTS()} />
            </div>
          </SettingRow>
          <FlagRow row="auto-pair-brackets" />
          <FlagRow row="auto-pair-markdown" />
          <PluginSwitches section="editor" />
        </Group>
      </Section>
    </div>
  )
}
