import type { ComponentType, MouseEvent as ReactMouseEvent, ReactNode } from "react"
import type { Extension } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"
import type { LucideIcon } from "lucide-react"
import type { IconType } from "@/core/icons"
import type { Store, VaultMeta } from "@/core/data"
import type { ConfirmOptions } from "@/components/ConfirmDialog"
import type { Dot } from "@/components/kit"
import type { MenuItem } from "@/components/ContextMenu"
import type { LinkClick } from "@/core/links"
import type { Side, Sidebars } from "../../../core/sidebars.ts"
import type { BlockDecls, SettingDecls } from "../../../core/blocks.ts"
import { withEarlierNames } from "@/core/regions"
import type { Color } from "../../../core/colors.ts"
import type { Tab } from "../../../core/layout.ts"
import type { TextSizeKind } from "@/core/textsize"
import type { GridCard, GridEdit } from "@/editor/livePreview"
import type { EditorSettings } from "@/core/editorPrefs"
import type { Disclosures } from "../../../core/pluginmeta.ts"
import type { OwnHistory } from "@/core/workspace"
import type { WebCardProps } from "@/core/webcard"

/** One of the choices a setting offers: what's saved, and what the form shows for it. */
export type SettingChoice = { value: string; label: string }
export type Manifest = {
  id: string; name: string; description: string
  /** Its icon, wherever it's listed (and in the directory before it's installed): a Lucide name ("heart-pulse"), one a
   *  plugin adds ("claude": `icons`), or an SVG file in its folder ("icon.svg", a mark in one colour: drawn in the text's). */
  icon?: string
  /** Can't work without these plugins: off while any of them is off. It may import the modules they export. */
  requires?: string[]
  /** Modules plugins that require it may import, by path in its folder without extension (["types"]): theirs as
   *  `@plugins/<id>/types`, in index.tsx and plugin.ts alike, the same instance as its own. */
  exports?: string[]
  /** Uses these when they're on (optional). */
  enhances?: string[]
  /** Reads files or runs programs on the server's machine (an agent's, a CLI); it shows on every device through it. */
  runsOnServer?: boolean
  /** Works only in the desktop app on a Mac (other apps' windows, the Dock): elsewhere it's listed and does nothing, and
   *  the web demo keeps it off. */
  desktopApp?: boolean
  /** A share's guests may load it, once the owner turns it on for them (`vau docs share`): it only draws and needs nothing
   *  a guest can't do, as its code runs in their browser with only their access (`vau docs vault-plugins`). */
  guestSafe?: boolean
  /** It's for AI (a coding agent, the companion, AI usage): off while Use AI is off (plugins.json `ai: false`), whatever
   *  its own switch says, which comes back as it was. Ops, MCP and the CLI aren't AI's: those stay with it off. */
  ai?: boolean
  /** Its colour, a named one ("orange", "teal": --orange...): the app makes --<id> of it (--today), which its pages,
   *  files and cards use (`tint: today` in a dashboard) and a colour scheme may set to something else. */
  tint?: string
  /** Its category on the Plugins page and in Settings ("life"; "ai-apps" for an outside AI it reads, "agents" for AI tools:
   *  core/categories.ts); none or unknown: Other. */
  category?: string
  /** Every block it draws (`blocks` in its definition), what it shows and its options (core/blocks.ts). The core
   *  checks a block's options against it (a quiet note while editing), fills in its defaults, and lists it for AIs. */
  blocks?: BlockDecls
  /** Blocks another plugin declares that it draws too, picked by their `by` option (`block-agent-usage` with `agent:
   *  codex`): it draws each in its definition and as text, like its own. */
  draws?: string[]
  /** Its settings (.vaultite/plugins/<id>/data.json), typed like a block's options plus a label each (core/blocks.ts
   *  SettingDecl): its settings sheet draws them as a form, and its docs list them (`vau docs <id>`). */
  settings?: SettingDecls
  /** Off until the user turns it on (plugins.json `enabled`), for a plugin that changes how everything behaves (Vim),
   *  and every built-in that isn't `essential` or `alwaysOn` (bundles turn them on). The server keeps its backend off too (Vault.switchedOff). */
  offByDefault?: boolean
  /** One of the app's own (built-in only), on from the start. The other built-ins are off until turned on (`offByDefault`,
   *  or by a bundle). Either way the Plugins page lists it by its category. */
  essential?: boolean
  /** Part of the app itself (built-in only): always on, no switch, not on the Plugins page; its settings are in
   *  Settings. Neither `essential` nor `offByDefault`. */
  alwaysOn?: boolean
  /** Listed on the Plugins page in one row with the rest of its group ("coding-agents": core/categories.ts GROUPS),
   *  which says which are on and opens a sheet of their switches; each keeps its own. */
  group?: string
  /** Its switch is a row in a Settings section instead of on the Plugins page ({"section": "editor", "label": "Vim
   *  keys"}: core/categories.ts SWITCH_SECTIONS), its settings a gear away (built-in only). */
  switchIn?: { section: string; label: string }
  /** The Settings section its settings are in (`alwaysOn`), where its category's isn't the one: "terminal", "files". */
  settingsIn?: string
  /** Its settings, in its Settings section (`alwaysOn`), fold under that page's Advanced: what few people change. */
  settingsAdvanced?: boolean
  /** Other apps' plugins it stands in for, by app ({"obsidian": ["dataview"]}; "*": it runs any of them). Two opt-in
   *  plugins standing in for the same one are alternatives: turning one on turns the other off. */
  replaces?: Record<string, string[]>
  /** Frontmatter keys that type a file without `type:` ({"kanban-plugin": "kanban"}: core/fileprops.ts setMarks). */
  marks?: Record<string, string>
}

export type DetailDef = {
  /** args = the path after the kind, decoded ("person/People%2FAlice%20Park" -> ["People/Alice Park"]). */
  render: (store: Store, args: string[]) => ReactNode
  title: (store: Store, args: string[]) => string
  /** This detail is a file (a person is People/<name>.md): open the file instead (see `files`). */
  file?: (store: Store, args: string[]) => string | null
  /** A page rather than a form (a glance): on a computer the sheet takes most of the window, its title in a bar. */
  wide?: boolean
}
/** What a file view gets: the file's path, its frontmatter (parsed) and body as they are in the editor right now. */
export type FileCtx = { store: Store; path: string; fm: Record<string, unknown>; body: string
  /** Change one frontmatter key (undefined removes it), as typing it would; absent when the file can't be changed. */
  setProperty?: (key: string, value: unknown) => void
  /** Drawn inside an embed (`![[Note]]`): the note embedding it, the nearest one (a query's `this`). */
  host?: string }
/** How a plugin shows its files: the icon in the tree and tabs. Everything else it draws in a file is a block the
 *  file asks for (see `blocks`), so what you see is in the file. */
export type FileView = {
  /** Which files: by their type ("person": its kind's, or its frontmatter's). `folders`: its usual folders' names
   *  ("People"), only so a plain note isn't made in one (kindFolder): a file there without a type isn't its. */
  types?: string[]; folders?: string[]
  icon?: LucideIcon; tint?: string
  /** It draws these files as pages (see PageView): Dashboards' `type: dashboard`. */
  page?: PageView
}
/** A Markdown file drawn as a page while read (Dashboards); editing it edits its text in live preview, laid out as
 *  read with `editGrid`. The file is still the only state: the page comes from its frontmatter and blocks. */
export type PageView = {
  /** The page, under the file's title (the same title as every file's). */
  render: (ctx: PageCtx) => ReactNode
  /** True when the page is only text (a dashboard without blocks): it reads at a note's width, centred like one,
   *  instead of a page of cards'. */
  narrow?: (ctx: PageCtx) => boolean
  /** Edited as it's read: each run of blocks (with only blank lines between) drawn by this in the editor, its text
   *  edited in place around them. */
  editGrid?: (cards: GridCard[], edit: GridEdit, ctx: PageCtx) => ReactNode
  /** One of a dated run (a day's recap): a page when opened, but not offered among the pages to pin (one a day). */
  series?: boolean
}
/** What a page view gets: the file as it is in the editor, the page's name, where it's drawn, and which plugins are
 *  off. */
export type PageCtx = FileCtx & { title: string; place: "page" | "sheet"; disabled: string[] }
/** What a block gets: the file as in the editor now, its text and that text as YAML options with declared defaults.
 *  The core draws the rest alike for every block: plugin off, errors (each block isolated), loading, option notes. */
export type BlockCtx = FileCtx & { text: string; options: Record<string, unknown>
  /** Its text between the fences replaced (a live answer keeping its values); absent when the file can't be changed. */
  setText?: (text: string) => void }
/** A non-Markdown kind of file it draws by extension (.excalidraw). Its text is the only state: the drawing reports
 *  changes with `onChange`, the core saves and merges them. With its plugin off, the file is plain text. */
export type FileFormat = {
  /** Extensions, lower case, without the dot; a double one works ("excalidraw.md": Excalidraw's drawings in notes). */
  exts: string[]
  icon: LucideIcon; tint?: string
  /** Its text is JSON: saved only while it parses, and its source is highlighted as JSON. */
  json?: boolean
  /** Its source is code rather than Markdown: highlighted as HTML, or plain text. */
  code?: "html" | "text"
  /** Reads as a document (an Org file): the note's column and text size. */
  prose?: boolean
  /** Named and listed like a note (an artifact): shown without its extension, pinnable. Its backend says so to the
   *  server with the service `looks:<ext>`. */
  page?: boolean
  /** Editing it is its source ("source": a table, a page that runs): it has reading and source only, and opens in
   *  reading. Otherwise reading and editing (live preview) are its drawing, and it opens editing on desktop. */
  edit?: "source"
  /** How it sits in the file's view: "box" (default) a bordered box, "inline" as tall as it draws, "full" the whole page
   *  read in a tab, "pane" edge to edge in a tab (a canvas). Embedded, box and pane are fixed-height. */
  layout?: "box" | "inline" | "full" | "pane"
  /** A "pane" that stays drawn while its tab is hidden, as a note does (what it shows would end with it: a canvas's pages). */
  staysDrawn?: boolean
  /** What the status bar says instead of words and characters ("12 rows"); null: nothing. */
  status?: (text: string) => string | null
  /** Drawn only from the vault (an artifact runs from the server's copy): a file from outside it is its text. */
  vaultOnly?: boolean
  /** Not text (a workbook): drawn read-only from its
   *  bytes (`ctx.url`), no source or editing. Its backend's `text:<ext>` gets the bytes, for /api/render and search. */
  binary?: boolean
  /** The file drawn, filling the box it's given (as tall as what's left of the pane, or the embed's height). */
  render: (ctx: FormatCtx) => ReactNode
  /** How it looks embedded in another file (a picture of it); `render` with `editable: false` if absent. */
  embed?: (ctx: FormatCtx) => ReactNode
  /** A "box" in its tab, but embedded as tall as it draws (a base's table), not a fixed height (a canvas: 360px);
   *  `|400` still sets one. */
  autoHeight?: boolean
  /** The extension its source is highlighted as ("yaml" for a .base), when it isn't JSON. */
  source?: string
}
export type FormatCtx = { store: Store; path: string
  /** The file's whole text as it is now, frontmatter included (the user's edits, and changes made on disk merged in).
   *  "" for a `binary` format. */
  text: string
  /** A `binary` format's file: the address of its bytes (fetch it; a new one when the file changes). */
  url?: string
  /** Editing (live preview) rather than reading, and the file can be written. */
  editable: boolean
  /** The drawing changed: its new text (the core saves it a moment later). */
  onChange: (text: string) => void
  /** Where it is: its own tab ("page"), the phone's sheet, or embedded in another file. */
  place: "page" | "sheet" | "embed"
  /** Embedded with a height (`![[Spending.html|400]]`): for a format that isn't a "box", which sizes itself otherwise. */
  height?: number
  /** Embedded: what follows its name in the embed (`![[Books.base#Reading]]`: "Reading"), and the file it's in. */
  subpath?: string; host?: string }
/** A coding agent somewhere, as the Agents panel lists every plugin's together (a plugin's `agentRuns`). */
export type AgentRun = {
  /** Unique among every plugin's ("chat:<id>", "terminal:<id>"). */
  id: string
  /** How it runs: in a terminal (typed in, it outlives the app), a chat (the app runs it headless, talked to through its
   *  chat tab), or in the cloud (claude.ai: cloud and Remote Control sessions). */
  kind: "terminal" | "chat" | "cloud"
  /** What it's doing: its title, else what it is ("Claude Code"). */
  title: string
  /** Where it stands in its own words, when it says (what it asks, its last step). */
  step?: string
  /** needs: waiting on the user (a permission, a question, an answer unread); working; waiting: its turn over, on its
   *  own background work (a command, a monitor, a job) that wakes it, said in `step`; done: at rest. */
  state: "needs" | "working" | "waiting" | "done"
  /** At rest after a failure. */
  failed?: boolean
  /** An answer the user hasn't read. */
  unread?: boolean
  /** The machine it runs on, by id ("" or none: the one serving the app), and its name when the plugin knows it; `where`
   *  alone for what isn't a machine ("Cloud"). */
  machine?: string
  where?: string
  /** Its agent ("Claude Code") and the agent's colour; `shell`: a terminal with no agent in it, listed only when asked. */
  agent?: string; tint?: string; shell?: boolean
  /** The account it runs in, by name ("Personal"), when its agent has several; the repository or folder it works in
   *  ("vaultite"). The panel groups by them. */
  account?: string; project?: string
  /** Its agent's own session id: the same session listed twice (a chat a terminal took over) shows once, the terminal. */
  session?: string
  /** When it last changed (ms), else when it started (`started`): the ones at rest, newest first. */
  at: number; started?: boolean
  /** When it came to rest (ms), when that isn't `at` (a terminal's `at` is its start): when it folds (agentorder.ts). */
  since?: number
  /** The tab it opens ("view:terminal/<id>"): its own tab if one shows it, else a new one. */
  to?: string
  /** Or what a click does (a cloud session's page); `newTab` with ⌘ or a middle-click. */
  open?: (newTab: boolean) => void
  /** Its right-click menu, its plugin's (End session, Archive). */
  menu?: () => MenuItem[]
}
/** A kind of entry in a timeline (a `## Timeline` section a file's kind draws: a person's): how its rows look. */
export type TimelineKind = { label: string; icon: LucideIcon; tint?: string }
export type SearchDoc = {
  id: string; title: string; meta: string; kind: string; icon: IconType; tint: string
  /** Where it goes: a detail sheet ("note/…"). */
  detail?: string
  /** Or a file it opens ("Notes/Idea.md"). */
  file?: string
  /** Or a tab it goes to ("view:terminal/k3j2"): the one showing it, else a new one. */
  to?: string
  /** Or what picking it does (a machine: a terminal there); `newTab` when picked with ⌘. */
  run?: (newTab: boolean) => void
  /** What else it's found by (not shown): a note's body, a person's context. A word found here, and not in its title,
   *  shows the part of it around the word instead of `meta`. */
  text: string; recent: number
  /** Ranking boost (pages 12, people 10, notes 8, books 4, logs 0). */
  weight?: number
  /** Where it goes, at the row's end (the container a web page opens in): `label` after a dot of `color`. */
  tag?: { label: string; color: string; icon?: string }
  /** Archived (the core sets it from its `file`): ranked after everything else. */
  archived?: boolean
  /** In the excluded files (the core sets it from its `file`): ranked after the rest, never suggested. */
  excluded?: boolean
  /** The text typed names it outright (a path that's there, a full address): listed first, above what matches. */
  lead?: boolean
}
/** Something a [[wikilink]] can point to: `names` match exactly (any case), after files' names and paths. An archived
 *  one loses every tie. */
export type LinkTarget = { kind: string; id: string; title: string; detail: string; names: string[]; archived?: boolean
  /** The file it is, when it's one (filled in by the core from `id`, a vault path). Links to it open the file. */
  file?: string }

/** A coding agent it brings (Claude Code, Codex), run by the Terminal plugin in a tab (`view:terminal/<name>-<id>`;
 *  resume-<name>-<session> resumes). How to start it is its backend's service "agent:<name>". */
export type AgentDef = { label: string; icon: LucideIcon; tint?: string
  /** What it's called as the one answering ("Claude" for Claude Code: "Asked Claude: …"), else its label. */
  speaker?: string
  /** Its program's names, when it runs in a plain terminal ("codex"): that terminal shows as the agent too. */
  process?: string[]
  /** Its accounts, when it has several: a route answering [{id, label}], the one its bare name runs first. The terminal
   *  id then names the account (`<name>_<account>-<id>`), passed to "agent:<name>" as AgentStart.profile. */
  accounts?: string
  /** The view that shows one of its sessions, `view:<session>/<session id>` ("claude-session"): where a click on
   *  something about a session goes when no terminal of the app runs it (the Inbox's events). */
  session?: string }

/** A view's tab's mark (ViewDef `tabMark`): an icon a click on runs `run`, named by `label`, in `tint` (a CSS colour). */
export type TabMark = { icon: LucideIcon; label: string; run: () => void; tint?: string }

/** A button on a tab while the pointer is over it (the tab bar's and the Tabs panel's), before its Close: what's done
 *  with what it shows (an inbox item's Settle). `run` gets the click, for a menu under it. */
export type TabButton = { icon: LucideIcon; label: string; run: (e: ReactMouseEvent) => void }

/** A kind of tab it opens that isn't a file (a terminal), desktop only. The tab's target is `view:<name>` or
 *  `view:<name>/<arg>` (arg: which one, e.g. a terminal session id); open one with openView (the plugin API). */
export type ViewDef = {
  /** Its tab's icon. */
  icon: LucideIcon
  /** Picks its tab's icon per tab (a Claude Code terminal), else `icon`. Its own field, as an icon can be a plain
   *  function too (a brand's mark). `tab`: its pane's id, where it's drawn for one (not a pin). */
  iconFor?: (arg: string, tab?: string) => LucideIcon
  /** A small icon at its tab's end, a button of its own (a page playing sound: its speaker, a click mutes it), its
   *  `label` the tooltip; beside the tab's icon, not in its place, so the tab stays recognisable. null: none. */
  tabMark?: (arg: string, tab: string) => TabMark | null
  /** Its tab's picture where tabs are drawn small (the tab switcher, a tab's hover card): a terminal's last lines, filling
   *  its box (`absolute inset-0`), current while drawn, a few requests at most however many are. Unset or null: its icon. */
  tabPicture?: (arg: string, tab: string) => ReactNode
  /** The tab's label. It may read live data the plugin keeps (a terminal's session name): call `viewsChanged()` (the
   *  plugin API) when that changes, and every tab is drawn again. */
  title: (arg: string) => string
  /** It has a name of its own that Rename tab… changes (a terminal's session): its `name`, the `auto` one and `set` ("":
   *  back to auto); null: not now (not listed yet). Unset: the tab keeps the name. */
  rename?: (arg: string) => { name: string; auto: string; set: (name: string) => Promise<void> } | null
  /** Classes for its tab's icon, after its own (a status: a colour, a pulse), like a sidebar row's `iconClassName`. */
  iconClass?: (arg: string) => string | undefined
  /** Its tab's icon colour (a CSS colour, like a file's tint: a coding agent's own). */
  iconTint?: (arg: string) => string | undefined
  /** A dot on its tab's icon (Badged's kinds): a coding agent at work, waiting for an answer, with one to read. */
  iconBadge?: (arg: string) => Dot
  /** What its tab's dot means, said in its tooltip (a coding agent's "Waiting on the build, since 9:58 PM"). */
  iconTip?: (arg: string) => string | undefined
  /** What it shows is on screen in another form (a browser tab's live view: the tab itself): news about it isn't
   *  toasted. */
  onScreen?: (arg: string) => boolean
  /** The colour its tab is marked with, active or not (a web page's container): a line along the tab's top in the tab
   *  bar. */
  tabColor?: (arg: string) => string | undefined
  /** A name for a new tab group of its tabs, when they all give the same one (a web page's site: "Github"); null: none. */
  groupName?: (arg: string) => string | null
  /** The arg is the view's own state (a search's query), changed with `ctx.setArg`: the view isn't drawn afresh when it
   *  changes, and the tab keeps it (it's in the workspace's layout, so it survives a reload and shows on other devices). */
  argState?: boolean
  /** The arg is a vault path (a folder's page): its tabs, and their history, follow it when it's moved or renamed. */
  pathArg?: boolean
  render: (ctx: ViewCtx) => ReactNode
  /** What its tab's bar (desktop) shows instead of its title (a folder's path, as crumbs), and its buttons at the right. */
  bar?: (ctx: ViewCtx) => { title?: ReactNode; right?: ReactNode }
  /** Draw edge to edge, filling the pane below the tab bar (no path bar, no page margins): a terminal. */
  full?: boolean
  /** Lay out at the pane's whole width, not a reading column (a board of columns); its path bar and margins stay. */
  wide?: boolean
  /** It can be what a new tab opens (newtab.json `opens`: `view:<name>`), named so where that's chosen ("Web page");
   *  `here` false where it can't show (a blank tab opens instead). */
  asNewTab?: { label: string; here?: () => boolean; arg?: () => string | undefined }
  /** The tab a new tab of it opens beside, in that tab's pane and tab group, when one shows it (`file:Notes/Idea.md`: a
   *  session started on that note), as a browser opens a tab beside the one it came from; null: beside the current one. */
  opensBeside?: (arg: string) => string | null
  /** A history of its own (a web page's), walked before the pane's, in pane `tab` (null: none now): whether it can go
   *  `dir`, and going, false when it couldn't (then the tab's history, or its opener). */
  history?: (arg: string, tab: string, dir: -1 | 1) => OwnHistory | null
  /** Its tab is its own (a terminal): opening anything else from it (a link, the sidebar, Graph view) opens beside it,
   *  never in its place, so it's never navigated away from by accident. */
  keepsTab?: boolean
  /** Whether its tab, unpinned, archives itself once unseen a while (Tabs' setting); a function says per tab (a page
   *  playing sound doesn't). Unset: yes, unless closing it ends something (keepsTab, onClose, confirmClose). */
  archives?: boolean | ((arg: string, tab: string) => boolean)
  /** How its pane shows (the Browser's Hide page bar): at the end of its pane's top's menu (the tab bar's empty space;
   *  with the tab bar off, the pane's title or strip), with the tab bar's and the pane tab bars' rows. */
  paneMenu?: (arg: string, tab: string) => FileMenuItem[]
  /** Items for its tab's right-click menu, after Close and the splits (a terminal's End session); `tab`: its pane's id. */
  tabMenu?: (arg: string, tab: string) => (FileMenuItem & { danger?: boolean })[]
  /** The arg its pin keeps (Pinned; null: this one can't be): unset, its arg as is (none: `view:<name>`, in Pinned's
   *  menu). Else a lasting one (a terminal's conversation), `(a) => a || null` (it needs one), `() => null` (never). */
  pinAs?: (arg: string) => string | null
  /** A pin's name, for its arg as pinned, once it knows it (a page's title, loaded; an app's name): a pinned one is
   *  renamed as it changes. Else a pin is named by its tab's `title` when pinned. */
  pinLabel?: (arg: string) => string | undefined
  /** Opened with this arg: the arg to show instead (a conversation's resume, while a terminal already runs it: that
   *  terminal), or null for this one. */
  resolve?: (arg: string) => string | null
  /** The last tab showing it was closed (not moved, not navigated away from: it's still in that tab's history then;
   *  not while another tab has it, here or in another workspace). */
  onClose?: (arg: string) => void
  /** A pane showing it left this window: closed (each one, before `onClose`), or taken out to another window (`moved`,
   *  its id kept there). What the pane had of its own ends, or goes with it (its web page); `tab`: `usePane().pane`. */
  onTabClose?: (arg: string, tab: string, moved: boolean) => void
  /** Before its last tabs close: what to ask, or null to close without asking. Only for what closing would lose (a
   *  terminal doesn't ask: its process keeps running); closing from its own ctx never asks. */
  confirmClose?: (args: string[]) => Promise<ConfirmOptions | null> | ConfirmOptions | null
}
export type ViewCtx = { store: Store; arg: string
  /** Its pane is the focused one (keyboard focus goes there). */
  focused: boolean
  /** Close its pane (its tab, if it's the tab's only one; as if the user did: onClose runs). */
  close: () => void
  /** Change its tab's arg in place (no history entry): `view:search/<query>` as the query is typed (see `argState`). */
  setArg: (arg: string) => void }
export type NewTabCtx = { store: Store; phone: boolean }
/** A section of a blank tab's page, among the app's (Buttons 10, Recently opened here 20, Recently changed 30), in
 *  newtab.json's order, else by `sort`. Drawn at sidebar sizes (SidebarRow); the page draws them all a size up. */
export type NewTabSection = {
  /** Its name where the page is changed (the blank tab's right-click menu, `vau newtab`): "Terminals". */
  title: string
  render: (ctx: NewTabCtx) => ReactNode
  /** Its place in the default page (newtab.json unset). */
  sort?: number
  /** Out of the default page until the user shows it. */
  hidden?: boolean
  /** The heading drawn over it: `title` unless set; `false`: none (it draws its own, or needs none: tiles). */
  heading?: string | false
  /** Drawn only on phones, or only on computers. */
  only?: "phone" | "desktop"
}

/** A task for Do it: a line of a note (`path`, its 1-based `line`) or, with no path, only its words. */
export type DoTask = { text: string; path?: string; line?: number }

/** A panel in the desktop sidebar (search, pinned pages, the file tree). The sidebar is only the panels of plugins that
 *  are on: turn a plugin off and its panel goes. */
export type SidebarPanel = {
  /** Its name in the sidebar's right-click menu, where it's shown or hidden ("Terminals"). */
  title: string
  render: (ctx: SidebarCtx) => ReactNode
  /** Its place, top to bottom, in the default setup (a vault without .vaultite/sidebars.json: Search 0, Pinned 10,
   *  Terminals 30, Files 35) and in the sidebar's Panels menu. */
  sort?: number
  /** Not in the sidebar until the user shows it (the sidebar's right-click menu, Panels): left out of the default
   *  setup, and not added when its plugin is turned on (Links, Local graph). */
  hidden?: boolean
  /** The sidebar it starts in (default setup, its plugin turned on): the left one unless "right". */
  side?: Side
  /** In the icon rail it's this one icon, opening the panel beside the rail until a click outside, Escape
   *  or the focused tab changing. Without it, the panel draws its own rail icons with `open: false`, or nothing. */
  flyout?: { icon: ComponentType<{ className?: string; strokeWidth?: number }>; width?: number }
  /** Draws more than a flyout fits or has no height of its own (the file tree, a graph): a fixed height in a flyout, the
   *  room other panels leave in the sidebar, cut at a row's end unless what it draws says `data-panel-fill` (all of it). */
  tall?: boolean
  /** The heading the sidebar draws over it, its name and the handle to drag it by: `title` unless set ("Pinned").
   *  `false`: it has none (the search field) or draws its own, with buttons (`SidebarHeading`: Files, Terminals). */
  heading?: string | false
  /** What it shows doesn't say what it is (Inbox, Links): its heading stays shown while headings are quiet (appearance
   *  `panelHeadings`). Quiet, a panel whose root says `data-panel-empty` (an empty Inbox) takes no room. */
  needsHeading?: true
  /** Buttons on the heading the sidebar draws, shown on hover (Pinned's: pin the current file). */
  actions?: (ctx: SidebarCtx) => ReactNode
  /** Its own items at the top of its right-click menu, above Open in a tab and Panels ▸ (the File explorer's: show
   *  hidden files). Asked each time the menu opens, so a toggle names what it does now. */
  menu?: () => MenuItem[]
  /** Draws an icons-only form with `dock` (Buttons): a phone can draw it in its drawer's dock, at the thumb, instead. */
  dockable?: true
  /** For AI (the Inbox's, where agents ask and report): not drawn, nor in the Panels menu, while Use AI is off; its place
   *  in the sidebar is kept. */
  ai?: boolean
  /** It lists the open tabs (Tabs): Show tabs in the sidebar puts it at the top of the left sidebar, the tab bar off;
   *  its menu has Show tabs on top with Move to the other sidebar. */
  tabList?: true
  /** A double-click on its empty room: in its box under what it draws, or under it as the sidebar's last panel (Tabs: a
   *  new tab, as under a browser's vertical tabs). */
  emptyDoubleClick?: () => void
  /** Other names people call it by ("file tree", "explorer"), for `vau panels`; core/appsource.ts reads them from the
   *  source, so keep them a plain list of strings. */
  names?: string[]
  /** The view that shows this panel in a tab, so its heading drags onto a pane and its menu has "Open in a tab". Give
   *  every panel one: without it, it reads as a panel that can't be dragged (`npm run check` says so). */
  view?: string
  /** What its menu's "Open … in a tab" opens when that isn't its view (Daily note: the day's note itself), asked as the
   *  menu opens: the name the row says and how it opens; false: no such row (its heading has its own way). */
  tab?: () => { name: string; open: () => void } | false
}
export type SidebarCtx = { store: Store
  /** The sidebar is open; false: it's the icon rail (44px), where a panel shows icons in line with the others, or nothing. */
  open: boolean
  /** Drawn in a flyout beside the rail (a panel with `flyout`), with `open` true. */
  flyout?: boolean
  /** In a box of its own height (a
   *  `tall` panel in a flyout): it scrolls in it. Otherwise it's as tall as what it draws, and the sidebar scrolls. */
  bounded?: boolean
  /** Alone in the left sidebar, its mode (core/sidebarmode.ts), with `open` and `bounded`: it fills the sidebar's
   *  height, so a list can show more and scroll under its heading. */
  mode?: boolean
  /** The file in the focused tab ("" when it isn't a file). */
  file: string
  /** The focused tab's target ("file:Notes/Idea.md", "view:terminal/abc", "plugins"). */
  tab: string
  /** This panel's key ("pages:pages"). A row's right-click menu has only the row's items: the panel's (Panels ▸, Move to the
   *  other sidebar, Hide) is its heading's and its empty space's. */
  panel?: string
  /** Drawn on a phone: a header item at the top of the phone's tab list (iOS sizes, 44px targets), or a panel in the
   *  phone's drawer (the desktop sidebar's panels, drawn a size up, without dragging: components/PhoneDrawer.tsx). */
  phone?: boolean
  /** In a phone drawer's dock (a `dockable` panel, `open` false): 44px icons in a row that wraps, a held one its menu. */
  dock?: boolean }

/** A button in the left sidebar's header or bottom bar (`open: false` in the rail, `phone: true` atop the tab list). In a
 *  sidebar it's its plugin's panel of that name, else drawn with `panel` set: a full row with `data-panel-handle`. */
export type HeaderItem = {
  render: (ctx: SidebarCtx) => ReactNode
  /** Its name in menus, the drag and as a panel: the plugin's name unless set. */
  title?: string
  /** The view it opens dropped on a pane, as a panel's `view`. */
  view?: string
  /** Its place, left to right, when several plugins have one. */
  sort?: number
  /** On phones, drawn at the left of the tab list's bottom bar (where the thumb is) rather than its top row. */
  phoneBar?: boolean
}

/** The file a file bar item is drawn for, as in its editor now: `fm` (a change redraws, typing doesn't), `type`, and
 *  `setProperty` to change one key as a small edit (absent when the file can't be changed here). */
export type FileHead = { path: string; fm: Record<string, unknown>; type: string | null; setProperty?: (key: string, value: unknown) => void }
/** The file a status item is drawn for: its head, and its whole text, frontmatter included ("" for a file that isn't
 *  text: an image), as typed (each change redraws it, a moment after the keystroke). */
export type OpenFile = FileHead & { text: string }

/** Drawn in the desktop status bar for the focused file: before its view and counts (its properties), or `after` them
 *  (Token count). The user can hide or move it (appearance `statusBar`). Nothing when render answers null. */
export type StatusItem = {
  /** Its name in the bar's menu and the palette ("Token count"): the plugin's name unless set. A plugin's status and
   *  ambient items share their names' keys, so they differ. */
  title?: string
  render: (file: OpenFile) => ReactNode
  /** Its place, left to right, when several plugins have one. */
  sort?: number
  /** After the file's counts, not before its view button. */
  after?: boolean
}

/** Drawn in the desktop status bar whatever is open (routines done today, agents at work, the inbox): small, a click
 *  away from its page. The user picks which (appearance `statusBar`). Nothing when render answers null. */
export type AmbientItem = {
  /** Its name in the bar's menu ("Routines today"). */
  title: string
  render: () => ReactNode
  sort?: number
  /** Off until the user turns it on. */
  hidden?: boolean
  /** In the bar's left corner until the user moves it: what's about the user rather than the file (Vim's mode). */
  left?: boolean
  /** For AI (agents at work): not there while Use AI is off, as a plugin whose manifest says `ai`. */
  ai?: boolean
}

/** Drawn in a file's header: on desktop in the tab's top bar (`place: "bar"`), in a sheet and on phones above the title
 *  (`"line"`); docked in a sidebar by the user, there for the focused file. Nothing when render answers null. */
export type FileBarItem = {
  /** `menu`: the bar's rows for it (moving it), for one with a right-click menu of its own to end with. */
  render: (file: FileHead & { place: "bar" | "line"; menu?: () => MenuItem[] }) => ReactNode
  /** Its name where it's moved (its sidebar section's heading, menus): the plugin's name unless set. */
  title?: string
  /** Its place, left to right, when several plugins have one. */
  sort?: number
}

/** A part of a page plugins `add` to and `wrap`. A note: `note.top` (the title at sort 10, notices 15, properties 20,
 *  holding `note.title` and `note.properties`), `note.body` (its text), `note.end` (under it); not in source mode. */
export type Region = "note.top" | "note.title" | "note.properties" | "note.body" | "note.end"

/** What a region's items and wrappers are given: the note, and where it's drawn (a tab, a sheet, or "print"). */
export type RegionCtx = FileHead & { place: "page" | "sheet" | "print" }

/** Drawn in a region among its own parts by `sort` (100 unless set: after the core's): a banner at sort 0 in `note.top`
 *  goes above the title. Nothing when render answers null. */
export type RegionItem = {
  render: (ctx: RegionCtx) => ReactNode
  sort?: number
  /** In `note.end`: a printed note has it too (Export to PDF), under its text: a note's references. */
  print?: true
}

/** Draws a region inside its own markup: place `children` (the core's region) exactly once. Several nest by `sort`, the
 *  lowest outermost; one that throws or doesn't place `children` once is left out. */
export type RegionWrapper = {
  render: (ctx: RegionCtx & { children: ReactNode }) => ReactNode
  sort?: number
}

/** A plugin that keeps the sidebars' setup itself (Workspaces), in sidebars.json's
 *  shape: `get` null means sidebars.json applies; call `sidebarsChanged()` when `get`'s answer changes. */
export type SidebarSetup = { get: () => Sidebars | null; set: (next: Sidebars) => void }

/** A workspace as other plugins see it: its number, its name (or "Workspace 2") and the places its tabs show (tab
 *  targets: "view:terminal/abc", "file:Notes/Idea.md"). */
export type WorkspaceInfo = { n: number; label: string; places: string[]
  /** Its icon (a Lucide name, emoji or vault image) and tint (a named colour), as its number shows; the container its web pages
   *  open in (one of `containers`), when it has one. */
  icon?: string; tint?: Color; container?: string }
/** Named logins web pages open in (the Browser's containers), for what picks one elsewhere: a workspace's. `agentsOnly`: agents' own, not to offer the user. */
export type WebContainer = { id: string; name: string; color: Color; icon?: string; agentsOnly?: boolean }
/** A plugin that keeps workspaces. The rest of the app reads them through web/src/core/scope.ts, never from the plugin;
 *  call `workspaceChanged()` when any answer changes. */
export type WorkspaceHost = {
  /** The current workspace, 1 to WORKSPACES: there always is one. */
  current: () => number
  /** The workspace this device picked (0: none yet), the plugin off too: where the window goes when it's turned on. */
  picked: () => number
  /** The workspaces in use, and the current one, in order. */
  list: () => WorkspaceInfo[]
  /** Go to workspace n (an unused one starts blank). */
  switchTo: (n: number) => void
  /** The workspaces to go to, a new one, then the current one's actions (the phone's tab list). */
  menu: () => MenuItem[]
  /** A value kept in the current workspace (its `state`, by key: "files:open"), shared by every device on it. */
  get: (key: string) => unknown
  /** Keep a value in the current workspace (undefined or null: remove it). */
  set: (key: string, value: unknown) => void
  /** Workspace n's tabs (the current one's as on screen), its pop-out windows' after its own. */
  tabs: (n: number) => Tab[]
  /** Go to workspace n and show its tab `id`. */
  show: (n: number, id: string) => void
  /** The current workspace's pinned pages (vault paths, in order), or null while it has no list of its own: it then
   *  shows the vault's (.vaultite/pages.json, the default new workspaces start with). */
  pinned: () => string[] | null
  /** Pin a page in the current workspace (at the end, or before `before`) or unpin it there. A workspace without a list
   *  of its own starts from `base` (the vault's list as the app has it) and keeps its own from then on. */
  pin: (path: string, on: boolean, before: string | null | undefined, base: string[]) => Promise<unknown>
}

/** An entry in the editor's slash menu: `text` replaces the "/query" ("$|" marks the cursor), or `run` does something
 *  else with the function that types text there. */
export type SlashItem = { id: string; title: string
  /** Its group in the menu ("Blocks", "Templates"). */
  section?: string
  /** Other words it's found by ("h1 title"). */
  keywords?: string
  /** A short hint drawn at the right. */
  detail?: string
  /** Its icon at the left. */
  icon?: IconType
  /** What it makes, in a sentence: under its preview. */
  description?: string
  /** What it makes, as a note's Markdown, drawn (blocks too, on the mock store) as its preview. Left out: `text`. */
  sample?: string
  /** Its preview drawn by the plugin instead (on the mock store `sample`); null: none. */
  preview?: (sample: Store) => ReactNode
  /** It starts a line of its own (a heading, a block): typed after a line break when the "/" isn't at the start. */
  line?: boolean
  text?: string
  run?: (insert: (text: string) => void) => void | Promise<void> }

/** How the vault wants new files placed, when it says so itself (another app's settings in it);
 *  undefined leaves it to the app. The first plugin that's on and answers wins. */
export type Conventions = {
  /** The folder a new note goes in ("" = the top). `from`: the file the user is on ("" for none). */
  newNoteFolder?: (store: Store, from: string) => string | undefined
  /** The editor's settings the vault sets (spellcheck, indent...), under the app's own editor.json. */
  editor?: (store: Store) => Partial<EditorSettings> | undefined
  /** A [[link]] to nothing made the plugin's way, when its name is one of its notes' (a date: that day's daily note, in
   *  their folder, from their template): the note's path, or null when the name isn't one. */
  linkedNote?: (store: Store, name: string, from: string) => Promise<string | null>
}
/** Which editor a plugin's editor extensions go into: a note (Markdown, live preview or source), a code file, or other
 *  text (JSON, an artifact's HTML, a CSV's source); `path`: its file, when it's one. */
export type EditorCtx = { kind: "markdown" | "code" | "text"
  /** The file, only in its own view: a canvas card, an embed or a field has none. Its editor holds the file's whole
   *  text, frontmatter too, so positions are the file's (outside source mode the frontmatter is hidden). */
  path?: string
  /** Source mode: the frontmatter shown as text, not as Properties. */
  source?: boolean }
/** CodeMirror extensions it adds to the editor (Vim), before the editor's own keymaps so its keys win. A promise lets
 *  it load only when on; open editors take them in and drop them as it's switched. */
export type EditorExtension = (ctx: EditorCtx) => Extension | Promise<Extension>

/** A note's block as reading offers it to a plugin (`reading`): the note, the block's Markdown, what it is, its lines in
 *  the file (0-based, frontmatter counted, as the editor's positions are; where it is now) and the file's text. */
export type ReadingBlock = { path: string; text: string
  /** "paragraph", "heading", "list", "quote", "code", "rule", or "frontmatter" (drawn as nothing: Properties shows it). */
  kind: string
  readonly lineStart: number; readonly lineEnd: number; readonly doc: string
  /** The note's element the block shows in (the editor's), before it's drawn there too. */
  container: HTMLElement }
/** What a plugin made of a block: shown instead of the editor's drawing until the block or the note goes (`destroy`). */
export type ReadingDrawn = { destroy?: () => void }
/** How a note's blocks draw while it's read (another app's post-processors): each text block, drawn as HTML into `el`,
 *  goes to `draw` once per text; what it answers it made shows instead of the editor's drawing, null leaves it be. */
export type ReadingBlocks = {
  /** It has something to do now (cheap, asked often): while no plugin has, reading draws as if none were on. */
  active: () => boolean
  /** Call `changed` when `active` or what it would make changes: every block is offered again. Returns how to stop. */
  subscribe: (changed: () => void) => () => void
  draw: (el: HTMLElement, block: ReadingBlock) => ReadingDrawn | null | Promise<ReadingDrawn | null>
}

/** An item in a file's menu. `section`: "actions" (default: what its kind is for), "navigate", "share" (in sight in a tab's
 *  short menu too), "more" (More ▸, where most belong), "away" (with Delete: Archive), or a group of its own. */
export type FileMenuItem = { label: string; icon?: IconType; run: () => void; disabled?: boolean; section?: string
  /** Do it to several files at once (core/select.ts: files selected together), saying so once. Offered for a selection
   *  only when every file's menu has this item (same label) with `many`. */
  many?: (paths: string[]) => void
  /** A submenu, as a menu item's (`split`: clicking the row still runs `run`, the rest in its submenu). */
  items?: FileMenuItem[]; split?: boolean; hint?: string
  /** A switch: a check shows while it's on. */
  checked?: boolean }

/** What a plugin adds to a web page's bar in the Browser, also in its tab's menu: `kind: "save"` (Save video) goes in
 *  the bar's Save menu, under Save page to vault; any other in its … menu (Open in another app). */
export type WebPageAction = { label: string; icon: LucideIcon; run: () => void; kind?: "save" }

/** An icon a plugin gives a file or folder: `icon` a name (Lucide's, a plugin's, or an emoji), `tint` a colour token
 *  (`green`); `image` a vault image file's path drawn in its place (a portrait), `icon` where only an icon goes. */
export type FileIcon = { icon: string; tint?: string; image?: { path: string; round?: boolean } }

/** A short mark after a file's name in the file tree (Token count's size over its limit), with its tooltip. */
export type FileMark = { text: string; tip: string; tone?: "red" | "orange" }

/** Classes, attributes and a style for a part of a file tree row. */
export type FileRowPart = { className?: string; attrs?: Record<string, string>; style?: string }
/** What a plugin draws into a file tree row itself (`fileRows`): on the row and its name, and elements before the
 *  name (in place of the row's icon) or after it. Elements are copied into each tree showing the row. */
export type FileRow = { row?: FileRowPart; name?: FileRowPart; before?: Node[]; after?: Node[] }

/** A kind of file it makes, in the New submenu: `make` writes one in `folder` ("" the top) and answers its path, which
 *  opens with its name ready to type. */
export type NewFile = { label: string; icon: LucideIcon; make: (folder: string) => Promise<string> }

/** Something it can do from the command palette (⌘P); `keys` also bind it ("Mod+Shift+T"). */
export type PluginCommand = { id: string; name: string; keys?: string[]; when?: () => boolean; run: () => void
  /** Its keys act only while this holds too: where the keyboard is (`keysInEditor`: a note's keys only in that note). */
  keysWhen?: () => boolean
  /** Only on computers (a split, the sidebar: phones have neither). */
  desktop?: boolean
  /** On a phone, what a key does on a computer (⌘F's Find): its name at the top of the More menu, while this gives one. */
  phoneMenu?: () => string | null
  /** It only opens or shows something: a link runs it without asking (core/commands.ts runCommandLink). */
  fromLink?: boolean
  /** Other words the palette finds it by ("new" for Open terminal, as its button says New terminal). */
  words?: string
  /** Its icon (a component, or a Lucide name: `mic`; its plugin's when left out) and a shorter name where it's a button
   *  (a blank tab's: core/newtab.ts). After `run` in the source. */
  icon?: ComponentType<{ className?: string; strokeWidth?: number }> | string; label?: string
  /** It switches something, saying what it does now: `name` while off ("Start recording audio"), `nameWhenOn` while
   *  `on()`. (A setting is a boolean in the manifest's `settings`: its switch command comes on its own.) */
  on?: () => boolean; nameWhenOn?: string }

/** A row of its settings panel, for the Settings page's search: what it says, and `key`, the row's `data-setting`, to
 *  go to it. */
/** A page a plugin adds to Settings: in its list (an alwaysOn or essential one's after AI), unless `in` or `under`. */
export type SettingsPageDef = {
  label: string
  icon: LucideIcon
  sub?: string
  /** A part of Settings' AI section instead (Connections' apps), under its label and `sub`, drawn only while AI is on. */
  in?: "ai"
  /** A page behind that page of its own (by key) instead, out of the list, with a way back to it. */
  under?: string
  /** Declared settings it draws its own way, each in a row saying `data-setting="<key>"`: left out of the plugin's form
   *  while the page shows, and found here by search, the palette and agents. */
  draws?: string[]
  /** `open("<key>")` shows a page that's `under` this one, `open()` the plugin's settings. */
  render: (ctx: { store: Store; open: (page?: string) => void }) => ReactNode
}

export type SettingsSearchEntry = { label: string; description?: string; key?: string }

/** What a `player` gets: the file, how it's shown ("page": its own tab, "embed": in a note, "fill": its parent's box),
 *  an embed's height, and what to tell the core: its length, or that it can't be played (the core shows a card). */
export type PlayerProps = { path: string; video: boolean; place: "page" | "embed" | "fill"; height?: number; v?: number
  onDuration?: (s: number) => void; onFail?: () => void }

export type PluginDef = {
  /** Icons it adds by name: a file's `icon:` can name them (a dashboard's `icon: claude`), and other plugins draw them
   *  with iconNamed("claude") (the plugin API) without importing it. */
  icons?: Record<string, LucideIcon>
  details?: Record<string, DetailDef>
  /** What the quick switcher and the search tab find by name: its things, from the store. */
  search?: (store: Store) => SearchDoc[]
  /** Things it finds that aren't in the store (running terminals): `docs` is asked whenever search looks, and
   *  `subscribe` says when they change while search is open. */
  searchLive?: { docs: () => SearchDoc[]; subscribe: (changed: () => void) => () => void }
  /** Its coding agents for the Agents panel, a hook called while it shows (null runs: not known yet; `unreachable`: "the
   *  terminals", its runs the last known). Keep the object while nothing changed (useMemo): a new one redraws the panel. */
  agentRuns?: () => { runs: AgentRun[] | null; unreachable?: string; retry?: () => void }
  /** What the quick switcher finds by the query itself, too many to index (the browsing history). */
  searchQuery?: {
    /** Things matching it, asked a moment after typing stops (the last answer wins), listed under `section`. */
    find?: (q: string) => Promise<SearchDoc[]>; section?: string
    /** What the text names outright (a file's full path), asked as it's typed, whatever it is (file:///… reads as a
     *  query too): listed first. */
    opens?: (q: string) => Promise<SearchDoc[]>
    /** Rows for the text itself, at once (open it as an address, search the web for it): after the matches. `complete`:
     *  what a new tab's switcher completed it to inline; `turn`: how far ⌥↓ (less ⌥↑) moved its rows' `tag`. */
    typed?: (q: string, o: { complete: string | null; turn: number }) => SearchDoc[]
    /** What a new tab's switcher completes the text to inline, asked as it's typed ("github.com" for "gith"); null: none. */
    complete?: (q: string) => Promise<string | null>
    /** What ⌥↑/⌥↓ change in its typed rows' `tag` ("container"), said along the bottom. */
    turns?: string
    /** The text is one of its own (an address): ⇧Enter opens it, rather than making a note of that name. */
    owns?: (q: string) => boolean
    /** What a new tab's switcher (newtab.json `opens`) says while it lists `typed` first ("Search or enter address…");
     *  null: not here (no web tabs in this app). */
    launcher?: () => string | null
  }
  links?: (store: Store) => LinkTarget[]
  /** Buttons on a tab showing `to` ("file:Inbox/A.md", a view) while the pointer is over it; null: none. */
  tabButtons?: (to: string) => TabButton[] | null
  /** Web links clicked in the app: true when it opened one itself (the Browser), false to leave it to the system browser.
   *  The first plugin that's on and takes it wins. `how`: plain, a new tab (behind, or `front`), `out` (⌥⌘), `container`. */
  webLink?: (url: string, how: LinkClick) => boolean
  /** The container a web link clicked plainly opens in (`container` as in webLink's `how`): its id, null for none;
   *  undefined when it wouldn't take the link. The link's menu checks it. */
  webLinkOpensIn?: (url: string, container?: string | null) => string | null | undefined
  /** Links of another app's scheme clicked in the app (`<app>://open?file=…`, `zotero://…`): true when it took one.
   *  The first plugin that's on and takes it wins; none: the link does nothing. */
  schemeLink?: (url: string, how: { mod: boolean }) => boolean
  /** What the Plugins sheet shows, with made-up data: a render, or the id of the plugin whose dashboards (pages/*.md)
   *  to show (a plugin whose blocks are on Projects previews "projects"). Defaults to its own dashboards. */
  preview?: ((mock: Store) => ReactNode) | string
  /** Made-up data for previews: its keys of the store (what its plugin.ts puts in /api/state), made from the real
   *  store where that's configuration, not personal data (the logs' areas). */
  mock?: (real: Store) => Partial<Store>
  /** Made-up answers for its live routes in previews, by path ("calendar": {events: [...]}). */
  mockLive?: () => Record<string, unknown>
  /** How its files look when opened (see FileView). */
  files?: FileView
  /** Kinds of files it draws, by extension (see FileFormat). */
  formats?: Record<string, FileFormat>
  /** A format for one Markdown file, decided by the file as it opens (a hosted plugin taking a note's leaf:
   *  Kanban's boards); null leaves it to the app. Wins over `formats`; its source view is still the file's text. */
  fileFormat?: (path: string) => FileFormat | null
  /** What it draws where a file has a ```block-<name> fence (YAML options inside). Each is declared in its manifest and
   *  has a text side in plugin.ts, for /api/render: `npm run check` holds the app's plugins to both. */
  blocks?: Record<string, (ctx: BlockCtx) => ReactNode>
  /** Code fences it draws by language (```base). Its backend reads one as text
   *  with the service `fence:<lang>`. */
  fences?: Record<string, (ctx: BlockCtx) => ReactNode>
  /** It answers a question about a file (an AI chat): a live answer's follow-up buttons ask it (`askAbout`). */
  ask?: (question: string, file?: string) => void
  /** Kinds of timeline entries it knows ("call": a phone icon), for the `## Timeline` sections kinds draw (a person's). */
  timeline?: Record<string, TimelineKind>
  /** Tabs it can open that aren't files (see ViewDef), by name: `view:<name>`. */
  views?: Record<string, ViewDef>
  /** Coding agents it brings, by name (see AgentDef): the Terminal plugin runs them. */
  agents?: Record<string, AgentDef>
  /** The welcome turned coding agents on: the first one's name, for a plugin that runs one to start with it. */
  firstAgent?: (agent: string) => Promise<void>
  /** Its commands, listed in the command palette while it's on. One that switches something says what it does now
   *  (`on`, `nameWhenOn`), never "Toggle"; its manifest's boolean and enum `settings` get their commands on their own. */
  commands?: PluginCommand[]
  /** What it adds to every editor (see EditorExtension). */
  editor?: EditorExtension
  /** How a note's blocks draw while it's read (see ReadingBlocks). */
  reading?: ReadingBlocks
  /** Its entries in the editor's slash menu (see SlashItem). Every plugin's blocks are offered there already. */
  slash?: (store: Store) => SlashItem[]
  /** Its panels in the desktop sidebar, by name (see SidebarPanel). */
  sidebar?: Record<string, SidebarPanel>
  /** Panels named by an argument: a sidebar naming "<plugin>:<name>/<arg>" draws this one's panel for that arg (Pinned's
   *  "file": any file). They exist only while a sidebar names them. */
  sidebarFor?: Record<string, (arg: string) => SidebarPanel>
  /** Hands a task to a worker, whether it went: tasks get a Do it (<DoIt/>) while a plugin that's on has this. */
  doTask?: (task: DoTask) => Promise<boolean>
  /** What it draws in the desktop sidebar's header, by name (see HeaderItem). */
  header?: Record<string, HeaderItem>
  /** What it draws in the status bar, by name (see StatusItem). */
  status?: Record<string, StatusItem>
  /** What it draws in the status bar whatever is open, by name (see AmbientItem). */
  ambient?: Record<string, AmbientItem>
  /** What it draws in a file's header, by name (see FileBarItem). */
  fileBar?: Record<string, FileBarItem>
  /** What it adds to a page's regions, by region and name (see Region, RegionItem). */
  add?: { [R in Region]?: Record<string, RegionItem> }
  /** What it draws a page's regions inside of, by region and name (see RegionWrapper). */
  wrap?: { [R in Region]?: Record<string, RegionWrapper> }
  /** The earlier name of `add["note.top"]`, still read: its items go after the properties, `sort` counted from them. */
  noteTop?: Record<string, RegionItem>
  /** The earlier name of `add["note.end"]`, still read. */
  noteEnd?: Record<string, RegionItem>
  /** Content with a text size of its own apart from the interface size (core/textsize.ts), by id: ⌘+ ⌘- ⌘0 and ⌘+scroll
   *  over it (`useTextSizeWheel`), commands and a Settings row step it; the view reads `useTextSize(id)`. */
  textSizes?: Record<string, TextSizeKind>
  /** Names for the first steps of its commands' key sequences, which the keys hint shows while one is under way
   *  (`{"Space F": "Files"}`; steps spelled as in `keys`). */
  keyGroups?: Record<string, string>
  /** Keeps the sidebars' setup itself, instead of sidebars.json (see SidebarSetup). */
  sidebarSetup?: SidebarSetup
  /** Where new files go, as the vault says (see Conventions). */
  conventions?: Conventions
  /** The places open in tabs it keeps off screen (other workspaces' tabs), so closing a tab here doesn't end what it
   *  shows (a terminal's shell) while one of those still has it. */
  openElsewhere?: () => string[]
  /** Keeps workspaces (see WorkspaceHost): one plugin at a time, the first that's on. */
  workspace?: WorkspaceHost
  /** Items it adds to a vault file's menu, wherever it shows (the tree, a tab, the file's view, an embed, a canvas card), for
   *  that file's path; [] for none. */
  fileMenu?: (path: string) => FileMenuItem[]
  /** Items it adds to a view's menus (its tab's, a terminal's row), for its tab's target ("view:terminal/abc"); [] for
   *  none. */
  viewMenu?: (target: string) => FileMenuItem[]
  /** Items it adds to a text editor's right-click menu (desktop), for that editor (`path`: its file); [] for none. */
  editorMenu?: (ctx: { view: EditorView; path?: string }) => MenuItem[]
  /** Items it adds to a folder's menu in the file tree, for that folder's path; [] for none. */
  folderMenu?: (path: string) => FileMenuItem[]
  /** Items it adds to the menu of files and folders selected together, for their paths (the topmost); [] for none. */
  filesMenu?: (paths: string[]) => FileMenuItem[]
  /** The containers its web pages open in (see WebContainer). */
  containers?: () => WebContainer[]
  /** Items it adds to a web page's bar in the Browser (see WebPageAction), for the page shown; [] for none. */
  webPageActions?: (page: { url: string; title: string }) => WebPageAction[]
  /** Marks on files in the file tree, by path, from the store (keep it to the few files that need one). */
  fileMarks?: (store: Store) => Record<string, FileMark>
  /** Icons it gives files and folders, by path, from the store, wherever the app draws a file's icon (the tree, tabs,
   *  lists); a file's own `icon:` wins. The first plugin's wins. */
  fileIcons?: (store: Store) => Record<string, FileIcon>
  /** Rows of the file tree it draws into itself, by path (see FileRow); call `fileRowsChanged()` when they change.
   *  Keep a row's object the same while it says the same: only rows whose object changed are drawn again. */
  fileRows?: () => Record<string, FileRow>
  /** Where a device's first tab goes and where a phone with nowhere to be goes: a tab target, or null. The first plugin
   *  that's on and answers wins; with none, a new tab. */
  home?: (store: Store) => string | null
  /** Sections it adds to a blank tab's page, by name ("<plugin id>:<name>", arranged in newtab.json). */
  newTab?: Record<string, NewTabSection>
  /** Its pages in Settings (see SettingsPageDef). */
  settingsPages?: Record<string, SettingsPageDef>
  /** Its settings, for what a form from its manifest's `settings` can't say: `SettingRow`s in `Group`s, no `Panel`s.
   *  Drawn after its declared settings (a short option above a list that grows), unless `settingsPanelFirst`. */
  settingsPanel?: (ctx: { store: Store }) => ReactNode
  /** Its settingsPanel above its declared settings: when the panel is what the sheet is for (Import, Connect). */
  settingsPanelFirst?: boolean
  /** Declared settings its settingsPanel draws its own way (Editing's keys over the keyboard, as they'll show), left out
   *  of the form; still found by search, the palette and agents as declared. */
  settingsPanelDraws?: string[]
  /** Choices for declared text settings that only the app can list (this Mac's microphones), by key: a hook answering
   *  them, live, or null where it can't (a browser, a phone): the form then offers the manifest's `values` and Custom. */
  settingChoices?: Record<string, () => SettingChoice[] | null>
  /** What its settingsPanel has, for the Settings page's search (its manifest's `settings` are found by themselves). */
  settingsSearch?: SettingsSearchEntry[]
  /** Kinds of files it makes, in the New submenu after New note in the file tree's menus (see NewFile). */
  newFiles?: NewFile[]
  /** Plays audio and video wherever the app shows them (a file's tab, an embed), instead of the browser's bare player:
   *  the first plugin that's on wins. */
  player?: ComponentType<PlayerProps>
  /** Draws a web page live in a card of another plugin's (a canvas), in the desktop app: the first plugin that's on wins. */
  webCard?: (props: WebCardProps) => ReactNode
  /** A file or folder was renamed or moved (to `to`) or trashed (null), here or elsewhere (another device, an AI): what
   *  it keeps by path in the app follows. Its server side has plugin.onMove. It may hear one move twice. */
  onMove?: (from: string, to: string | null) => void
  /** What its ops ask the user's window (`ctx.ui({action: "<plugin id>:<name>"})`), by name: the result goes back as
   *  the op's, a thrown error's message as its error. `ended` aborts when the op stops waiting. */
  answers?: Record<string, (message: Record<string, unknown>, ended: AbortSignal) => unknown>
  /** Runs while it's on, drawn nowhere, in every open window and device: listen and draw there (Workspaces keeps tabs in
   *  step), never write on a timer. What must happen once is the server's: plugin.every. Return null. */
  background?: (ctx: { store: Store }) => ReactNode
}

export type Plugin = Omit<Manifest, "blocks" | "settings" | "icon"> & PluginDef & {
  /** Its manifest's icon (Puzzle for none). */
  icon: LucideIcon
  /** Its manifest's `blocks`: what each of its blocks shows and its options (core/blocks.ts). */
  blockDecls: BlockDecls
  /** Its manifest's `settings`: its data.json's keys, typed, which its settings sheet draws as a form. */
  settingsDecls: SettingDecls
  /** core: built-in, shipped with the app (plugins/core/); vault: the vault's own (.vaultite/plugins/<id>/); hosted:
   *  brought at runtime by another plugin, its `host` (hostPlugins). */
  tier: "core" | "vault" | "hosted"
  /** A hosted plugin's host: the plugin that runs it and answers its switch. */
  host?: string
  /** A vault plugin's folder in the vault. */
  folder?: string
  /** What's wrong with a vault plugin (rules it breaks, why it couldn't load or build): it's off then. */
  problems?: string[]
  /** What a vault plugin should fix but runs anyway: a block without its declaration or its text side. */
  warnings?: string[]
  /** A vault plugin's version (its bundle's): a block drawn by an older one starts afresh. */
  version?: string
  /** A vault plugin's dashboards as it ships them (pages/*.md). */
  pages?: { name: string; text: string }[]
  /** A vault plugin's version, author, repo and disclosures, where it came from, and whether this machine lets it run. */
  meta?: VaultMeta
}

export const definePlugin = (def: PluginDef): PluginDef => withEarlierNames(def)

/** A plugin another runs (one written for another app): listed by category with its host as byline, drawn like
 *  any, while its host answers its switch, approval and removal (PluginHost). */
export type HostedPlugin = PluginDef & { id: string; name: string; icon: LucideIcon; description?: string; category?: string; tint?: string
  version?: string; author?: string
  /** Its home page (the author's or its repository's), shown in its sheet. */
  url?: string
  /** On in its host (its own switch). */
  on: boolean
  /** On, but waiting for this machine's owner to allow its code (Allow in its sheet asks the host): "changed" when
   *  its code changed since it was allowed. */
  waiting?: boolean | "new" | "changed"
  replaces?: Record<string, string[]>
  /** Why it couldn't load: it's off then. */
  problems?: string[]
  /** What it can do beyond the vault, as a vault plugin's manifest says it (shown before it's allowed). */
  disclosures?: Disclosures }
/** What hosts plugins (hostPlugins): its plugins' byline on the Plugins page and the answers to its plugins' buttons. */
export type PluginHost = { title: string
  /** A plugin of it, lower case: in its sheet's kicker and in sentences ("plugin from another app"). */
  kind: string
  /** What its plugins are, a line: the tooltip of their byline on the Plugins page. */
  intro?: string
  setOn: (id: string, on: boolean) => unknown
  allow?: (id: string) => unknown
  uninstall?: (id: string) => unknown
  /** Where to find more of its plugins: a source in Get plugins (the Plugins page). */
  browse?: BrowseSource
  /** What its plugins can do once allowed, said before one first runs ("It runs with the app's full access…"). */
  trust?: string }
/** A source of plugins to install in Get plugins (the Plugins page; a host's: another app's plugins). */
export type BrowseSource = { title: string
  /** Its sort orders (the first is the default). */
  sorts?: { value: string; label: string }[]
  search: (query: string, sort: string) => Promise<{ available: boolean; entries: BrowseEntry[]; total?: number }>
  install: (id: string) => Promise<unknown>
  /** A line under the list. */
  note?: string }
export type BrowseEntry = { id: string; name: string; author?: string; description?: string; url?: string
  /** A short figure after its name ("1.2M downloads"). */
  stat?: string
  badges?: { text: string; tone?: "green" | "orange" | "red"; tip?: string }[]
  installed: boolean
  /** Its id once installed (a hosted plugin's), to show it among the installed ones. */
  plugin?: string
  /** A plugin here that does its job (Vaultite's Excalidraw for another app's), offered before the original: `use`
   *  installs it if needed and turns it on; `id` shows it among the installed ones. */
  standIn?: { id: string; name: string; on: boolean; use: () => Promise<unknown> } }

/** A detail path with its parts encoded (ids have slashes: "People/Alice Park"). */
export const detailPath = (kind: string, ...args: string[]) => [kind, ...args.map(encodeURIComponent)].join("/")
