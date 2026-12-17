import { SORTS } from "@/components/FileTree"
import { t } from "@/core/i18n"
import type { SettingDecl } from "../../../core/blocks.ts"
import { LINK_FORMATS } from "../../../core/linkformat.ts"

export const sorts = SORTS.flat()
type Key = "fileSort" | "folderView" | "folderGroup" | "folderLimit" | "attachmentFolder" | "linkFormat" | "excluded" | "samples"
const KEYS: Key[] = ["fileSort", "folderView", "folderGroup", "folderLimit", "attachmentFolder", "linkFormat", "excluded", "samples"]
export const decls = (): Record<Key, SettingDecl> => ({
  fileSort: { type: "enum", default: "name", label: t("Sort order"), values: sorts.map((s) => s.value),
    labels: Object.fromEntries(sorts.map((s) => [s.value, s.label])), description: t("folders stay first, by name") },
  folderView: { type: "enum", default: "list", label: t("Show folders as"), values: ["grid", "list", "columns", "gallery"],
    labels: { grid: t("Grid"), list: t("List"), columns: t("Columns"), gallery: t("Gallery") },
    description: t("how a folder opened as a tab shows what it holds, every folder the same (on a phone, columns show as a list and a gallery as a grid)") },
  folderGroup: { type: "enum", default: "none", label: t("Group folders by"), values: ["none", "kind", "modified"],
    labels: { none: t("None"), kind: t("Kind"), modified: t("Date modified") },
    description: t("headings in a folder opened as a tab, as a list or a grid") },
  folderLimit: { type: "number", default: 0, min: 0, label: t("Files per folder"), description: t("how many of a folder's files show before a Show more row (in the sort order; its folders always show); 0 shows them all") },
  attachmentFolder: { type: "string", default: "Attachments", label: t("Attachment folder"), description: t("where pasted and dropped files go: a folder, / for the top, ./ beside the note, ./name in a folder beside it") },
  linkFormat: { type: "enum", default: "shortest", label: t("New link format"), values: LINK_FORMATS,
    labels: { shortest: t("Shortest path when possible"), relative: t("Relative path to file"), absolute: t("Absolute path in vault") },
    description: t("how a new link names its file: by name unless another file has it, from the note's folder (../Notes/Idea), or from the vault's top") },
  excluded: { type: "list", default: [], lines: true, label: t("Excluded files"), description: t("paths they start with (Archive/) or /regular expressions/: out of search, the graph and unlinked mentions, last in the quick switcher") },
  samples: { type: "list", default: [], lines: true, label: t("Sample folders"), description: t("folders of examples, not your data: out of tasks, Dataview and database views made outside them, and never people, books or logs") },
})

/** What the sheet has, for the Settings page's search (the plugin's `settingsSearch`). */
export const filesSettingsSearch = KEYS.map((key) => ({ key, get label() { return decls()[key].label }, get description() { return decls()[key].description } }))
