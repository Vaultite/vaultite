Not merged: ready to land on pass/S-settings

Stream S, settings and where AI lives. Branch `pass/S-settings`, 4 commits on origin/main ecdc135. `npm run verify`: ok.

1. `feat(settings): the companion is a section of Settings > AI`. Settings' list: 10 entries, was 11 (Companion gone). Places a companion setting shows: 1, was up to 3 (9 of its 46 settings were in two or three). Places the core names the companion: 0, was 4 files (ai.ts, settingsfind.ts, AiSettings.tsx, Welcome.tsx).
2. `test(settings): the inbox's form check knows its Agents group`. `pluginsettings` QA: 0 failed, was 1 failed on main since d015784.
3. `feat(settings): AI prompts have a page under Settings > AI`. Prompts reachable from Settings: 4 of 4, was 0 (palette and menus only).
4. `refactor(settings): a manifest key places a plugin's settings` (from stream M's note). Plugin ids in the core's settings placement: 0, was 2 (`OWN`: terminal, history).

Launch budget (tools/perf/startup.ts), main then this branch: eager JS 3045 KB then 3048 KB (limit 3053), eager CSS 352 then 352 (limit 352), eager files 46 then 46, phone JS 487 then 487.

Needs a real device: the phone layout of AI, the Character page's sheet over the AI sheet, and the Prompts page (tested only in headless Chromium at 390x844, not on an iPhone).

Needs Lucas's call: see Proposals. First: fold Agent, Model and Effort into one row (recommended).

## What changed, in detail

### The primitive
`settingsPages` (web/src/core/define.ts, now the named type `SettingsPageDef`) carries three placements:
- neither `in` nor `under`: a page in Settings' list, as before.
- `in: "ai"`: a part of Settings > AI, as before (MCP's Connect an AI app).
- `under: "<key>"`: new. A page behind another page of the same plugin. It is out of the list, lights its parent's section in the list, and has a Back to it.

Two more things, general for any plugin:
- `draws: [keys]`: the declared settings a page draws itself, each in a row saying `data-setting="<key>"`. They leave the plugin's form while the page shows. Search, `settings.show` and the palette's switches go to the page.
- `render` gets `open`: `open("<key>")` shows a page under this one, `open()` the plugin's settings. Opened from AI, the plugin's settings say Back to AI and keep AI lit (was Plugins).

A new hook `firstAgent` replaces the welcome's `setCompanion`: the welcome tells every plugin that is on which agent was found first. The companion sets its agent with it.

### Where the companion's 46 settings live now
- Settings > AI > Companion, 3 rows: Agent (`agent`), Talk key model (`summoned_model`, `summoned_effort`). Same rows and menus Lucas designed, moved out of Coding agents into a section of their own, drawn by the plugin.
- Settings > AI > Companion > Character and cursor, a page behind AI: `character`, `sprite`, `cursor`, `celebrate`, `mood`, `turn` (6). It is the old Companion page, unchanged inside.
- More settings (the plugin's sheet): the other 37, in the manifest's groups: In notes 4, Session 5, Talk key 5, Voice 9, Privacy 2, On a Mac 1, Jobs 11. The group Character and cursor no longer shows in the form.
- The manifest is unchanged: grouping in the form follows from `draws`.

### Prompts (asked by the captain mid-pass)
0fd84a64e added prompts with palette commands only. Settings > AI now has one row, Prompts, with a page behind AI: each prompt's name, what it decides, Default or Edited, Edit, and Reset once edited. The list is the store's (`store.prompts`), so the core names no plugin. Search finds "Organize tabs prompt" and the three inbox ones.

### Checks
- `web/qa/settingshow.mjs`: 24 check statements, was 13. New ones: no Companion entry in the list, the part comes after Coding agents, the form leaves out the 8 drawn keys, `settings.show companion.celebrate` lands on the page with AI lit, Back is AI, the phone opens the page's sheet, a prompt is found.
- `web/qa/visual/linux-d1625279/settings.png` is deleted so that machine redraws it: the Settings list changed on purpose.

## Pictures (this folder)
Before and after, wide (1280x900) and phone (390x844), light and dark. Names: `<before|after>-<screen>-<wide|phone>-<light|dark>.png`.
- `settings-list`: the list. Companion is gone after.
- `ai`: Settings > AI. Before: companion rows inside Coding agents. After: a Companion section.
- `companion-page`: the character page. Before: its own tab. After: behind AI, Back to AI.
- `companion-settings`: what All companion settings (before) and More settings (after) open.
- `after-ai-lower`, `after-prompts-page`: the Prompts row and its page (no before: it did not exist).
- `proposal-settings-structure.png`: before, after and the proposed next structure, side by side.

## Audit of Settings (nothing below is changed)

### Each tab
| Tab | What draws it | Plugins' settings inside |
| --- | --- | --- |
| Appearance | core panel | none as members; text sizes of 3 plugins |
| Editor | core panel | canvas 2, editing 1 + panel, templates 3; Vim keys switch (`switchIn`) |
| Files | nothing of the core's: an empty section | 12 plugins: backlinks, files, graph (21, apart), history, me, other-apps, page-preview, pages, properties, recent, search, tabs |
| Hotkeys | core sheet | none |
| Terminal | nothing of the core's: an empty section | terminal 6 + panel |
| Permissions | core panel, desktop only | none |
| About | core panel | errors 2 |
| AI | core: Use AI, Coding agents, Prompts | parts: companion, mcp; Advanced: agent-files 1, agents 5, inbox 10, mcp 3, provenance 4 and 1 more |
| Share & sync | mcp's page | |
| Plugins, Get plugins | core | 26 plugins' sheets, 8 of them essential |

### Settings shown in two places
1. Coding agents' switches: Settings > AI and the Plugins page. Same switch, two surfaces. Fine as is.
2. MCP: Connect an AI app (AI part), Connect an AI (its panel under AI > Advanced > MCP) and the Connections view all offer the same four apps. Three doors to one thing.
3. `files` plugin's four switches (showHidden, showArchived, autoReveal, wikilinks) are declared in the core (`web/src/core/switches.ts` lines 42 and 92) and drawn by the plugin's panel. One place on screen, two owners in code.
4. Companion: fixed here (was 9 settings in two or three places).
5. Prompts: Settings > AI > Prompts and each feature's own menu (the wand, the Tabs heading). Menus are shortcuts; fine.

### What the core hard-codes by plugin id
- `web/src/core/pluginSettings.ts` `OWN`: fixed in commit 4 (manifest `settingsIn`).
- `web/src/pages/Settings.tsx`: the `terminal` section exists for one plugin; `files` is an empty shell for plugins.
- `web/src/core/switches.ts`: `plugin: { id: "files", ... }` four times.
- `web/src/core/settingsfind.ts`: the Coding agents search words list agent names (claude code codex cursor opencode openclaw hermes).
- Outside settings, for stream M: `isEnabled("files")` in App.tsx:471 and choices.ts:69, `isEnabled("machines")` in machines.ts:23, `isEnabled("terminal")` in agents.ts:29, `pluginSettings("search")` in pages/Search.tsx:45.
- Text, not ids: Use AI's line says "Agents, the companion and AI apps".

## Proposals (Lucas's call; my recommendation first in each)

1. Companion's session in one row. Recommended: yes. Today Agent is a row in AI, while its Model and Effort are in More settings > Session. One row "Session: Claude Code, Sonnet, medium" with one menu, as Talk key model already does for a model and its effort. Moves `model` and `effort` to AI: 2 more settings out of the sheet (35 left).
2. Voice and Jobs as pages behind AI. Recommended: Voice yes, Jobs later. Voice has 9 settings and is what people tune after the character. Jobs has 11, all marked advanced, and jobs are still being built. With both, More settings drops from 37 to 17.
3. Terminal and Files as plugin pages. Recommended: yes, as a refactor with no visible change. `settingsPages` can now carry them, which deletes the two empty core sections (`OWN` is already gone, commit 4). Files stays a home for members; only its header moves to the files plugin.
4. Share & sync out of the AI group. Recommended: move it next to About. It sits under AI in the list because mcp is always on, but sharing folders and reaching the vault are not AI.
5. One door for AI apps. Recommended: keep Connect an AI app in AI, and make MCP's panel under Advanced only the two Claude Code commands. Removes the third copy of the app list.
6. A pointer in the sheet. Recommended: no. The companion's sheet no longer shows Agent or Character. Search finds them. A line "Agent and character are in Settings > AI" in the sheet would add noise; say if you want it.
7. Prompt rows' second line. Recommended: use the whole sentence. It is the first clause of each prompt's description now, which cuts "Settled questions" short ("...or an answer you gave"). The descriptions are another session's text, so I left them.

Picture for 1 to 5: `proposal-settings-structure.png`, third column.

## Stream M's notes for S: taken and left
- `ai.ts:29` `companionAgent` has no caller: taken. Commit 1 deletes it with the rest of the companion's code in `ai.ts`.
- `AiSettings.tsx:98` and `settingsfind.ts:129` name `"companion"`: taken, commit 1.
- `pluginSettings.ts:147` `OWN` places two plugins by id: taken, commit 4. The manifest key is `settingsIn` (terminal: "terminal", history: "files"), checked by `core/rules.ts` (always-on plugins, one of editor, files, terminal, ai, about). Pinned first by a QA check that `terminal.shell` and `history.keep_days` still show in their sections; it passed before and after.
- `core/coreops/ai.ts:13` `CODING_AGENTS` repeats `core/agentprograms.ts` `PROGRAMS`: left. It is true (6 id and command pairs repeat), but it saves 6 strings, the list of which agents Vaultite runs must stay, and both files are the server's, outside what I own. For whoever owns `core/agentprograms.ts`: export a `binOf(id)` there and have `CODING_AGENTS` be ids only.

## Notes for other streams
- R (launch budget): after your fix, this branch is 5 KB under the JS limit and 0 KB under the CSS limit. The companion's AI rows load lazily (`plugins/core/companion/AiRows.tsx` through `vaulty/look.ts`). I resolved a rebase conflict with your lazy `LookPage` in `index.tsx`: your line is kept.
- I (tests and CI): `web/qa/pluginsettings.mjs` was red on main since d015784 (fixed here, commit 2). `onboarding` QA failed once in five QA runs with "Target page, context or browser has been closed" and passed in the other four, the next one with no change: a flake to look at. `git add -A` after `npm run verify` picks up `web/qa/visual/<this machine>/`, which a cloud session draws on first run: worth a `.gitignore` rule or a note.
- M (structure): the list under "What the core hard-codes by plugin id". `Welcome.tsx` no longer names the companion.
- N (first hour): the welcome's Use AI step now calls `startWithAgent(first)` (web/src/core/ai.ts). Behaviour is the same: the companion gets the first agent found. `welcome` and `onboarding` QA pass.
- X: nothing seen.
- The companion's owners: I added one file there (`AiRows.tsx`), `data-setting` attributes on three elements of `vaulty/LookPage.tsx`, and `settingsPages` plus `firstAgent` in `index.tsx`. The brief named `Page.tsx` as the settings page; the page is `vaulty/LookPage.tsx`, and `Page.tsx` is untouched.

## Files changed on pass/S-settings
core: categories.ts, rules.ts. plugins/core/terminal and history: manifest.json (`settingsIn`).
web/src/core: define.ts, pluginSettings.ts, settingsfind.ts, ai.ts, switches.ts, prompts.ts (a type), api.ts (2 exports).
web/src/components: AiSettings.tsx, SettingsPage.tsx (new), PromptSettings.tsx (new), PluginSettings.tsx, Welcome.tsx, CLAUDE.md.
web/src/pages/Settings.tsx.
plugins/core/companion: index.tsx, AiRows.tsx (new), vaulty/look.ts, vaulty/LookPage.tsx.
web/qa: settingshow.mjs, pluginsettings.mjs, visual/linux-d1625279/settings.png (deleted).
core/docs/plugin-api.md, plugin-api-names.md (generated), CHANGELOG.md.
