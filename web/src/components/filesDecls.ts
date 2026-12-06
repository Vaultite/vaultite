import { SORTS } from "@/components/FileTree"
import type { SettingDecl } from "../../../core/blocks.ts"
import { LINK_FORMATS } from "../../../core/linkformat.ts"

export const sorts = SORTS.flat()
export const DECLS: Record<"fileSort" | "folderView" | "folderGroup" | "folderLimit" | "attachmentFolder" | "linkFormat" | "excluded" | "samples", SettingDecl> = {
  fileSort: { type: "enum", default: "name", label: "Sort order", values: sorts.map((s) => s.value),
    labels: Object.fromEntries(sorts.map((s) => [s.value, s.label])), description: "folders stay first, by name" },
  folderView: { type: "enum", default: "list", label: "Show folders as", values: ["grid", "list", "columns", "gallery"],
    labels: { grid: "Grid", list: "List", columns: "Columns", gallery: "Gallery" },
    description: "how a folder opened as a tab shows what it holds, every folder the same (on a phone, columns show as a list and a gallery as a grid)" },
  folderGroup: { type: "enum", default: "none", label: "Group folders by", values: ["none", "kind", "modified"], labels: { none: "None", kind: "Kind", modified: "Date modified" },
    description: "headings in a folder opened as a tab, as a list or a grid" },
  folderLimit: { type: "number", default: 0, min: 0, label: "Files per folder",
    description: "how many of a folder's files show before a Show more row (in the sort order; its folders always show); 0 shows them all" },
  attachmentFolder: { type: "string", default: "Attachments", label: "Attachment folder",
    description: "where pasted and dropped files go: a folder, / for the top, ./ beside the note, ./name in a folder beside it" },
  linkFormat: { type: "enum", default: "shortest", label: "New link format", values: LINK_FORMATS,
    labels: { shortest: "Shortest path when possible", relative: "Relative path to file", absolute: "Absolute path in vault" },
    description: "how a new link names its file: by name unless another file has it, from the note's folder (../Notes/Idea), or from the vault's top" },
  excluded: { type: "list", default: [], lines: true, label: "Excluded files",
    description: "paths they start with (Archive/) or /regular expressions/: out of search, the graph and unlinked mentions, last in the quick switcher" },
  samples: { type: "list", default: [], lines: true, label: "Sample folders",
    description: "folders of examples, not your data: out of tasks, Dataview and database views made outside them, and never people, books or logs" },
}

/** What the sheet has, for the Settings page's search (the plugin's `settingsSearch`). */
export const filesSettingsSearch = Object.entries(DECLS).map(([key, d]) => ({ key, label: d.label, description: d.description }))
