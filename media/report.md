Not merged: ready to land on pass/M-structure

Stream M, structure. Branch `pass/M-structure`: 7 small commits on origin/main 0fd84a64, `npm run verify` ok (8 stages, 2 min 36 s).
Is it messy? No at the edges, yes in four places. The rules hold: 0 plugin imports in the core, 0 browser dialogs, 0 stale paths in 99 docs, 24 dead exports in 347,000 lines.
The mess is concentrated: (1) the desktop shell holds 26,000 of its 34,000 lines for three plugins; (2) state kept as loose flags in 6 hot files that take most fixes; (3) three string-typed ideas (tab targets, "is this plugin on", agent state words) copied over 244, 6 and 80 sites; (4) 44 of 81 plugins have no switch.
Changes (all keep behaviour, none user-visible, so no CHANGELOG line):
- lint: vendored citeproc left out, as the other 5 vendored folders. `npm run lint` findings 33,068 -> 27,653; run 10.0 s -> 8.5 s. A test pins it.
- dead exports dropped: 12 in 10 files (server 2, claude-code 2, browser 1, tools 1, web 4... see table). Dead exports 24 -> 12.
- claude-code: chat state union written 3 times -> 1 type (the protocol's), 2 copies gone.
- Web launch size unchanged: 3,061 KB eager JS before and after; web/dist 302 bytes smaller.
Needs a real device: nothing. No change reaches a screen.
Proposals for Lucas (4, my pick first in each): pop-out windows never reopen after a reload; 11 alwaysOn marks; one drag for reordering; one reconnect in the socket hub.
Top 5 briefs, ready to hand out: IPC table; tab Target type; plugin desktop folders; presence and talk machines; one `isOn`.
Notes for streams S, C, B, I, N, Q, J, X are at the end of `media/report.md` on `pass/M-media`.

---

# Stream M: is the codebase messy?

Measured on a cloud VM (Linux, 4 cores, Node 26.14), measured on main at 7cb9e553, 2026-12-05 (rebased since onto 0fd84a64, verify run again). Sandbox vault only (`vau sandbox`, the verify skill's instance).

## The short answer

It is not messy in the way that word usually means. It is young (2,518 commits since 2026-10-08), fast (1,237 commits in 30 days) and disciplined where a check exists. It is under strain where no check exists yet.

What holds, with numbers:

| Rule | Found |
| --- | --- |
| The core never imports a plugin | 0 imports in `core/`, `web/src/`, `electron/` |
| No browser dialogs | 0 `alert`/`confirm`/`prompt` |
| Errors never show an exception's text | 0 in `web/src`, 1 in plugins |
| Docs name real files | 0 dead paths in 99 `CLAUDE.md`/`AGENTS.md`/docs files (3 hits, all correct on reading) |
| Dead modules | 0 files nothing imports |
| Dead exports | 24 (12 removed here) |
| Files over 2,000 lines of our own | 0 (largest: `core/vault.ts`, 1,820) |
| Shortcuts are commands | 44 bare `keydown` listeners, all Escape or cell keys on reading; 0 stray shortcuts |

What strains, with numbers:

| Signal | Number |
| --- | --- |
| Fix share of commits, last 30 days | 453 of 1,237 (37%) |
| Fix commits by scope, all time | companion 159, desktop 144, web 65, server 62, phone 57, plugins 56, browser 52, terminal 48 |
| Files taking the most fixes | `companion/plugin.ts` 57, `web/src/api.ts` 50, `electron/main.ts` 42, `electron/web.ts` 41, `electron/helper.ts` 39, `FileView.tsx` 36 |
| Functions over 300 lines (ours, not tests) | 14; worst `Board` 873, `drawTable` 628, `Loaded` 526 (complexity 210) |
| Exports used only in their own file | 430 (core 93, electron 88, plugins 127, web 88, tools 28) |
| Plugin API names (`@vaultite`) | 948; 218 used by no app plugin |

Pictures: `chart-fix-commits-by-area.png`, `chart-desktop-shell-lines-by-owner.png`, `chart-plugins-by-mark.png`, `chart-lint-findings-by-folder-before-after.png`.

## Changes on `pass/M-structure`

Each is its own commit, so one can be dropped. All keep behaviour.

| Commit | Change | Before | After | Pinned by |
| --- | --- | --- | --- | --- |
| e74411a6 | server: `textBytes` (`core/syncengine.ts`) and type `GithubClient` (`core/update/ci.ts`) dropped | 2 exports, 0 uses | gone | `tsc -b`, check |
| bb822ca5 | claude-code: `threadKnown`, `isHarness` dropped | 2 exports, 0 uses | gone | `tsc -b`, check |
| a9d87376 | browser: `LEGEND` in `web-viewer/steps.ts` dropped | 4 lines, 0 uses | gone | `tsc -b` |
| 8915f0fe | tools: `isVendored` dropped | 1 export, 0 uses | gone | `tsc -b` |
| e98eaf1a | web: `useOnTop`, `onRoom`, `welcomeOpen`, type `PluginsView` dropped | 4 exports, 0 uses | gone | `tsc -b`, test_web |
| a8ba91a5 | lint: `plugins/core/references/citeproc/**` ignored | 33,068 findings, 10.0 s | 27,653 findings, 8.5 s | new check in `tools/test_lint.ts`: every folder with a `PROVENANCE.md` is in the ignore list (it failed first, on citeproc) |
| 0c96e4fe | claude-code: `driven.ts` and `runs.ts` use the protocol's `State` | union written 3 times | 1 type, 2 uses | `tsc -b` (the types must be equal) |

Launch budget (`tools/perf/startup.ts`), main vs branch: desktopMainKB 219 = 219; webEagerJsKB 3,061 = 3,061 (limit 3,053: red on main, job R's); webEagerCssKB 353 = 353; webEagerFiles 47 = 47; phoneEagerJsKB 487 = 487.

Left alone on purpose: 5 unused names in `core/agents.ts` (`vauMcpServer`, `argvOf`, `firstPrompts`, `SqliteFile`, `buildCache`): it is the public agents API and Vaultite/plugins may use them (I can't see that repo). `companionAgent` in `web/src/core/ai.ts` (stream S). `CompanionVoice`, `RealtimeFront` (companion's desktop half). `reopenWindows` (proposal 1).

No core-names-a-plugin case was fixed. I looked for one where a service already carries it and found none that keeps behaviour as is. The two closest are findings 5a and 5b below: each needs one new service.

## Ranked findings, worst first

### 1. The desktop shell is three plugins' second home
- Evidence: `electron/` is 207 top-level files, flat, 34,000 lines. By file family: companion and screen helper 11,757 lines in 74 files (`helper*.ts`, `voice*`, `talk*`, `realtime*`, `overlay*`, `screen.swift` 737); browser 13,036 (`electron/browser/` 10,015 + `web*.ts` 3,021); dictation 1,161. The shell itself is 4,652.
- It names plugin ops directly: 20 `companion.*`, `inbox.*`, `terminal.*`, `claude-code.*`, `dictation.*`, `screen.*` calls (`electron/helper.ts:112,117,122`, `helpermenu.ts:59,99,111,165`, `helpersessions.ts:30,41,49,55,60,61`). `electron/menu.ts:138-255` lists 27 commands of 15 plugins by id. `electron/setup.ts:84-85` and `handlers.ts:90` branch on `"claude-code"` and `"codex"`.
- Why it matters: `fix(desktop)` is 144 commits and `fix(companion)` 159, the two largest. `electron/helper.ts` changed 98 times in 30 days. A plugin's desktop half can't be found from its folder, and turning the plugin off doesn't remove it.
- Clean design: a plugin owns `plugins/core/<id>/desktop/`. The shell loads it through one declared entry (a manifest key beside `desktopApp`), gives it a typed host (windows, tray, IPC, helpers) from `core/desktop/`. The menu bar reads its items from the page (it already does for the rest: `electron/CLAUDE.md` "an item is a command id").
- Size: about 180 files moved, 15 edited. Keeps behaviour: yes, if done as moves first.

### 2. Lifecycles kept as loose flags, in the files that take the most fixes
Six machines, all found by reading. The repo already has good ones to copy: `electron/pressmachine.ts`, `companion/joblife.ts` (`JOB_NEXT`), `terminal/state.ts`, `web/src/core/closedoffer.ts`, autosave's `step`.

| Where | State today | What can go wrong | Size |
| --- | --- | --- | --- |
| Companion presence, `plugins/core/companion/state.ts:33-63` | 25 maps and sets per agent; `life` written at 21 sites in 7 files; 8 reset lists that differ | a missed delete leaves the cursor on "thinking" | 12 files |
| Helper talk, `electron/helpersession.ts:46-61`, `helpertalk.ts:43-372` | 13 module variables; 3 polling loops (`helpertalk.ts:192`) | `after` is one slot: a second queued event overwrites the first | 7 files |
| Vault freshness, `core/vault.ts:686-714`, `core/live.ts:93-123` | 5 flags, 3 nullables, 4 timers over two classes | a watcher that fails on its first add is trusted until restart; 8 CHANGELOG fixes | 3 files |
| FileView placement, `web/src/components/FileView.tsx:446-556` | 8 refs, 4 timers (400, 600, 800, 5,000 ms) | cleanup at :539 is right only by call order; 36 fix commits | 3 files |
| Terminal connection, `plugins/core/terminal/live.ts:125-137` | 12 flags beside its own `Status` union | `replaying` left true: the terminal stops answering | 2 files |
| Voice player, `electron/voice.ts:51-108,226-233` | 12 sets and maps | `quit()` nulls `child`, the exit handler returns at :99, `playing` is never cleared: `helperBusy()` can stay true and hold restarts | 2 files |

- Clean design: one union per lifecycle, events, a `NEXT` table, each move logged. Timers belong to states.
- Keeps behaviour: yes for all six (the voice and live-socket ones also fix a latent bug: say so in the commit).
- Also: `plugins/core/companion/live.ts:162-171` sets `ws = null` before `close()`, so `onclose` returns at :180 and `connected` never goes false. Read, not reproduced. For the companion's owners.

### 3. Three ideas typed as strings and copied
- Tab targets (`"file:…"`, `"view:terminal/…"`): tested or built by hand at 108 sites in 38 web files, 25 in core, 111 in 52 plugin files. `core/desktop/places.ts:20-28` parses one into a union and has 1 caller. `vaultPath` treats only `file:/` as outside the vault while `isOutside` also takes `C:\` and UNC: a Windows outside file can read as a vault path (read, not reproduced; 85 callers).
- "Is this plugin on": 6 copies (`core/vault.ts:1129`, `core/coreops/plugins.ts:44`, `core/vaultplugins.ts:373`, `core/bundles.ts:247`, `core/app.ts:270`, `web/src/core/plugins.ts:141`), 25 `config("plugins")` reads in 15 files. Only 2 copies follow `requires`. Only the web checks approval.
- Agent state words: 7 unions (`osc7501.ts:4`, `termd/protocol.ts:15`, `sessions.ts:32`, `inbox/rows.ts:9`, `core/agents.ts:353`, chat `State`, jobs). `"blocked"` or `"waiting"` compared at 80 sites in 40 files. "waiting" means a permission ask in a chat and an offline machine in a job.
- Clean design: `Target` with `parseTarget`/`targetString` at the edges; one `isOn(plugin, conf, all)` in `core/` that the web imports; one `AgentPhase` in `core/attention.ts`, each source mapped once.
- Size: 40 web files plus the plugin API; 8 files; 40 files. Keeps behaviour: Target no (fixes Windows), isOn no (the copies differ), AgentPhase yes.

### 4. IPC and socket messages are typed by hand on each side
- Evidence: `electron/preload.cjs` has 100 `call("x:y")` channels; handlers are in about 15 files; `web/src/core/desktop.ts` `DesktopApi` is 399 hand-written lines; `electron/handle.ts:22` casts arguments `as never[]`. The companion's live socket branches on `m.t` 18 times (`companion/live.ts:193-226`) against senders in 8 files. The terminal page socket has 16 hand-built `{t: …}` sends, though `termd/protocol.ts` beside it is a zod union.
- Why: a rename compiles and fails at run time. No check ties the three sides.
- Clean design: one table in `core/desktop/` (`channel -> {args, result}`), `handle` typed from it, the preload checked against it in `npm run check`. A type-only `LiveMessage` union (no bytes at run time).
- Size: 15 files; 10 files. Keeps behaviour: yes.

### 5. The core knows plugins by name
The import rule holds. Knowledge leaks through ids and service names instead.

| # | Where | What for | What should carry it |
| --- | --- | --- | --- |
| a | `core/start.ts:126-127` | finds `"companion"`, reads its settings file and manifest default (with a cast) to print `@claude` in Start here | a service, say `mention:handle`, the companion provides |
| b | `core/bundles.ts:310,319,360` | checks `"workspaces"`, then calls its route | `sidebars:of` and `pins:of` exist (`workspaces/plugin.ts:478,485`) and `core/coreops/panels.ts:65` uses the first; bundles needs a third, the list of workspaces |
| c | `core/app.ts:113-117,231,254,256`, `core/render.ts:77`, `core/plugins.ts:848`, `core/coreops/permissions.ts:37`, `uploads.ts:80`, `core/agents.ts:275` | 12 asks for `inbox:*`, `machines:*`, `terminal:*`, `templates:folder`, `mcp:upload-link` | the rule is met (a service, not an id), but the names say which plugin: name the ability (`attention:event`, `peers:ids`) |
| d | `core/migrations.ts` (11 sites) | old settings of dictation and others | fine: a migration names what it migrates |
| e | `core/update/sites.ts:14-86` | 16 plugin files by path | fine by design (declared sites), but a plugin could declare its own |
| f | `core/terminalids.ts:39-52`, `core/agentprograms.ts:3-12`, `core/coreops/ai.ts:13-20` | three lists of agents, `claude-code` and `codex` first | one list; `CODING_AGENTS` repeats bins `PROGRAMS` has |
| g | `web/src/core/agents.ts:29,62,186`, `machines.ts:16,23`, `components/AgentSession.tsx:131`, `AgentUsage.tsx:297,299` | `isEnabled("terminal")`, `("machines")` | `canRunAgents()` exists: 3 sites bypass it |
| h | `web/src/core/pluginSettings.ts:147` | `OWN = { terminal: "terminal", history: "files" }`: where 2 plugins' settings sit | a manifest key (stream S) |
| i | `web/src/core/notify.ts:79` | runs `errors:open` | fine: Errors is alwaysOn |
| j | `web/src/components/Welcome.tsx:78`, `AiSettings.tsx:98`, `settingsfind.ts:129`, `ai.ts:25` | `pluginById("companion")` | streams S and N |

- Word counts in code (not docs): "companion" 36 in `core/`, 26 in `web/src/core` + `components`, 157 in `electron/`; "terminal" 105, 117, 37; "dictation" 18, 23, 139.
- Size: a and b are 3 files each. Keeps behaviour: yes.

### 6. Core code that belongs to one plugin, and plugins that are stubs
- Evidence: 25 files in `web/src` (2,247 lines) are exported through `@vaultite` to exactly one plugin and used by no other core file: `pages/Search.tsx` 262 and `QueryResults.tsx` 75 (search), `pages/Folder.tsx` 419, `Files.tsx`, `FilesSettings.tsx` (files), `core/phonesync.ts` 256 (sync), `core/sidebars.ts` 207 (pages), `core/blocks.ts` 375 (dashboards), `core/timeline.ts` 150 (people), `components/PinMap.tsx` 158, `core/proptypes.ts`, `baselayouts.ts` (query), `core/mapstyle.ts` 111 (people-map), `core/csv.ts` (tables), `core/dates.ts` 97 (templates). The plugins are stubs: `files` 69 lines, `search` 62, `buttons` 21, `outline` 65.
- The other way: `web/src/api.ts` is 948 names in 387 lines, 74 changes and 50 fixes: every feature adds to it.
- Clean design: a file one plugin uses lives in that plugin and imports `@vaultite`. The API grows only for what two plugins need.
- Size: 25 moves, about 30 import edits. Keeps behaviour: yes.

### 7. One concept built more than once
| Concept | Copies | Cost | Keeps behaviour |
| --- | --- | --- | --- |
| Socket reconnect | 8 backoff loops over the hub's own (`web/src/core/sockets.ts:165`): bases 400 to 1,000 ms, caps 10 to 30 s | two backoffs stack after a restart; panels return at different times | no: proposal 4 |
| 3-way merge | `core/textedit.ts:107`, `core/syncmerge.ts:25`, `web/src/core/merge.ts:29` | server, editor and sync can disagree on what a clash is | only with each rule kept as a parameter |
| Reordering | dnd-kit `components/Sortable.tsx` (5 users) beside `core/slide.ts` (16 users) | pinned pages reorder two ways; 45 KB lazy chunk, 4 packages | no: proposal 3 |
| Mac helper line protocol | `electron/dictation.ts:39-75`, `voice.ts:81-102` beside `linehelper.ts` (4 users) | the spawn-error bug `ed24370b` fixed in the others | yes |
| Local JSON store | 7 hand-made (`claude-code/chat.ts:168`, `terminal/lastsession.ts:11`, `backends.ts:40`, `start.ts:167`, `activity/dayrecaps.ts:150`, `codex/plugin.ts:156`, `delegate/plugin.ts:22`); 1 writes atomically | `chats.json` resumes turns after a reboot and is written with a plain `writeFileSync` | yes |
| Collator and list format | 11 `new Intl.Collator` in 4 option sets; 6 `Intl.ListFormat`, though `bundlenames.ts:7` exports `AND` | rule says one | identical ones yes |
| Table sort | `editor/tableText.ts:160` vs `tables/Table.tsx:7` | a Markdown table and a CSV sort the same data differently | no |
| Radii | 764 `rounded-[Npx]` vs 112 token uses; `[6px]` 186, `[10px]` 85, `[4px]` 64 equal the tokens | a look can't restyle them | yes, pixel-identical |
| Unsent drafts | 4 (`inbox/drafts.ts`, `claude-code/outbox.ts`, `terminal/AskBox.tsx`, `web-viewer/drafts.ts`) | only the inbox follows other windows | yes |

Checked and fine: HTML5 drags (almost all `draggable={false}`), wheel listeners (pan, not pinch), portals (no kit popover to bypass), fuzzy matchers and line diffs (different jobs), `localStorage` (26 users of `devicePref`; the rest per-device).

### 8. Marks that look wrong
44 alwaysOn (48,751 lines), 10 essential (29,713), 27 offByDefault (31,404). The Plugins page shows 41 switches (`plugins-page-wide.png`, `plugins-page-phone.png`).
- alwaysOn means "the app itself" (`plugins/CLAUDE.md`). Eleven read as features: canvas 2,098, genui 2,184, graph 1,492, query 3,767, slides 1,838, share 1,217, sync 1,435, watches 302, player 1,766, html 1,685, mcp 2,746. See proposal 2.
- `cloud-sessions` is essential and requires `web-viewer`, which is offByDefault.
- `workspaces` and `machines` are offByDefault, yet the glossary defines Workspace and Machine, `web/src/core/scope.ts` and `machines.ts` exist for them, and the core asks 5 `machines:*` services. They are core concepts with an off switch, or plugins the core should not know: pick one.
- `screen` is 122 lines; its real body is `electron/screen.swift` (737) and `helperscreen.ts` (finding 1).

### 9. Where the debt sits (`npm run quality`, lint)
Per 1,000 lines:

| | all | plugins | web/qa | tools | web/src | core | electron |
| --- | --- | --- | --- | --- | --- | --- | --- |
| lines | 347,193 | 110,705 | 59,933 | 55,391 | 55,034 | 32,174 | 30,491 |
| `as` casts | 3.1 | 0.9 | 0.0 | 12.1 | 0.3 | 5.4 | 0.1 |
| `try` blocks | 8.5 | 8.8 | 5.7 | 8.4 | 4.7 | 14.5 | 12.5 |
| comment lines | 44.5 | 10.4 | 67.4 | 52.5 | 42.4 | 61.6 | 91.2 |
| sleeps | 5.2 | 0.3 | 23.2 | 6.5 | 0.0 | 0.2 | 0.4 |
| `Record<string, unknown>` | 1.3 | 1.8 | 0.0 | 1.4 | 1.1 | 3.1 | 0.0 |
| files over 1,000 lines | 9 | 0 | 0 | 3 | 2 | 4 | 0 |

Lint findings after this branch (27,653): plugins 5,979, web/qa 6,098, tools 4,655, electron 3,742, core 3,517, web/src 3,143, other 519. By rule: comment-lines 14,371, runtime-typeof 2,021, conditional-spread 1,734, no-sleep 1,367 (all in web/qa), complexity 1,232, no-cast 1,059 (673 in tools, 173 in core). Per plugin: companion 1,194, terminal 769, claude-code 451, inbox 378, query 350, web-viewer 318.
- `core/vault.ts:33` `Item = Record<string, any>`: 277 mentions in core, 22 `as Item`, 67 `typeof x.y === "string"` re-checks. It is how `any` passes the lint.
- Test files are single functions: `tools/test/vault/inbox.ts` is one function of complexity 671; 13 test files are over 200. A failure names a file, not a case.
- Biggest functions of ours: `Board` 873 (`canvas/Board.tsx:37`), `drawTable` 628 (`editor/tables.ts:42`), `Loaded` 526 (`FileView.tsx:395`), `Watch` 481 (`web-viewer/LiveView.tsx:126`), `terminalOps` 472, `GraphCanvas` 427, `chatCore` 418, `App` 400, `Page` 388, `jobOps` 354, `makeAutosave` 345.

### 10. Dead code, unused ops, stale docs
- Dead exports: 24 found, 12 removed, 12 left with reasons (above).
- Exports used only in their own file: 430. No check stops the class.
- Ops: 344 in 34 plugins (core 109, companion 71, web-viewer 26, inbox 22). 31 are named nowhere but their definition (no caller, no test, by text search: `bundle.keep`, `bundle.fork`, `bundle.save`, `panel.collapse`, `panel.expand`, `panel.undock`, `app.which`, `property.rename`, `property.retype`, `history.read`, 9 of web-viewer's). They are agent-facing, so none is dead; they are untested.
- Stale docs: none found.

## Top 5 briefs

### Brief 1: one IPC table for the desktop app
Goal: a channel renamed on one side fails `npm run check`, not at run time.
1. Add `core/desktop/ipc.ts`: `IPC = { "files:open": { args: z.tuple([...]), result: ... }, ... }` for the 100 channels in `electron/preload.cjs`.
2. Type `handle` (`electron/handle.ts`) from it; remove the `as never[]` at :22.
3. Derive `DesktopApi` (`web/src/core/desktop.ts`) from it, or check it against the table.
4. Add a check in `npm run check`: every `call("…")` in `preload.cjs` and every `handle("…")` is a key, and the reverse.
Do it family by family (files, dictation, agents, history), one commit each. Pin first: a test that lists today's channels on both sides and holds them equal. Size: about 15 files. Keeps behaviour. Not: the companion's channels (leave their rows for its owners).

### Brief 2: a `Target` type for tab targets
Goal: one parser for `file:`, `view:`, outside paths and pages.
1. `core/target.ts`: `Target = {kind:"file";path} | {kind:"outside";abs} | {kind:"view";plugin;arg;container?;machine?} | {kind:"page";id}`, `parseTarget`, `targetString`. Start from `core/desktop/places.ts:20-28`.
2. Pin: a table test of every string shape in use today (collect from `tools/test/web/tabs.ts` and the 244 sites), round-tripped.
3. Move `web/src/core/workspace.ts:223-229` and `files.ts:147-209` onto it, then callers, folder by folder.
4. Decide the Windows case (`C:\`, UNC) with a test on Windows (`npm run verify -- --try`): today `vaultPath` and `isOutside` disagree.
Size: 40 web files, 25 core sites, then plugins through `@vaultite`. Changes behaviour only for Windows outside files: its own commit. Not: tab groups, Organize tabs.

### Brief 3: a plugin's desktop half lives in its folder
Goal: `electron/` holds the shell; a plugin's desktop code sits in `plugins/core/<id>/desktop/`.
1. Start with dictation (7 files, 1,161 lines, least churn): move `electron/dictation*.ts` and its Swift to `plugins/core/dictation/desktop/`. Update `core/update/sites.ts`, `electron/shell/inputs.json` (a shell fingerprint change: needs a new build, say so), `swiftbuild.ts`.
2. Give it a typed host from `core/desktop/` instead of imports of shell files.
3. Then the browser (`electron/browser/`, `web*.ts`), with stream J.
4. The companion's helper last, by its owners.
5. `electron/menu.ts:138-255`: read plugin items from the page's commands, as the rest of the menu does.
Pin: `tools/test_closure.ts` and the desktop wire tests (`tools/test/vault/desktop-wire.ts`) pass before and after each move. Size: 180 files moved over 3 or 4 landings. Keeps behaviour. Try on macOS before landing (Swift, CI's older Xcode).

### Brief 4: two machines made explicit (companion presence, helper talk)
For the companion's own job, not this pass. Use `.claude/skills/find-implicit-state-machines`.
1. Presence: `Map<agent, Presence>` with `life: "starting" | "away" | "here"` and `turn: "idle" | "handed" | "asking" | "atWork" | "writing"`; every write through `presence.on(agent, event)`, which logs and broadcasts. `stateOf` (`state.ts:164-173`) becomes a pure function. Replaces 25 maps and 8 reset lists.
2. Talk: a `TalkMachine` union around the existing `pressMachine`; timers owned by states; the 3 polling loops in `helpertalk.ts` become awaited transitions.
3. Same pass, smaller: voice player piece table (`electron/voice.ts`), terminal `Status` (`terminal/live.ts`), FileView `Placement`.
Pin: record today's transitions with a trace test per machine (the pattern in `tools/test/vault/joblife.ts`) before changing any. Size: 12 + 7 files. Keeps behaviour.

### Brief 5: one answer to "is this plugin on", and stop the dead-export class
1. `core/pluginson.ts`: a zod `PluginsConfig` and `isOn(plugin, conf, all)` that follows `requires`. Pin first: a table test of the 6 copies' answers on the same inputs; list where they differ and get Lucas's call on each difference.
2. Migrate the 6 copies and the 25 `config("plugins")` reads; the web imports the same function (no Node in it).
3. In `npm run check`, or the ratchet: an export no other file names fails, with a message naming the two fixes (drop `export`, or delete). Start as a ratchet (430 today, may only go down), with a list for the public plugin API (`core/agents.ts`, `core/plugins.ts`, `web/src/api.ts`). Coordinate with stream I.
Size: 8 files, then 1 check. Step 2 changes behaviour where copies differ: one commit per difference.

## Proposals that need Lucas's call

1. Pop-out windows never reopen after a reload. `reopenWindows` (`web/src/core/workspace.ts:582`) has had no caller since it was written (805d5def, 2026-11-03), and `vaultite.popouts` is written at :599 and never read. Recommendation: call it once at start (it looks finished), with a QA script; else delete both. Not a picture I can take: a pop-out is a second window (`window.open`), which headless QA here doesn't show. Needs the desktop app to confirm.
2. Marks. Recommendation: make the 11 feature-sized alwaysOn plugins (finding 8) `essential` instead: on from the start, each with a switch. The Plugins page grows from 41 to 52 rows; nothing else moves. Before: `plugins-page-wide.png`, `plugins-page-phone.png`. After: the same list, 11 rows longer; I did not build it, as it changes what the user designed. Also: `cloud-sessions` should not be essential while `web-viewer` is off by default.
3. One drag for reordering. Recommendation: rebuild `SortableList` on `useSlide`, drop dnd-kit (4 packages, a 45 KB chunk). The feel changes in 5 places (Bases toolbar, graph panel, pinned pages settings): a 250 ms touch delay and axis lock become `drag.ts` holds. Needs a phone to judge.
4. One reconnect. Recommendation: the socket hub keeps its channels across a drop and reopens them; the 8 loops go. Panels then return together after a restart. Timing changes, so it is yours to approve.

## Notes for other streams

- S (settings, AI): `web/src/core/ai.ts:29` `companionAgent` has no caller. `pluginSettings.ts:147` `OWN` places two plugins' settings by id; a manifest key would carry it. `AiSettings.tsx:98` and `settingsfind.ts:129` name `"companion"`. `core/coreops/ai.ts:13` `CODING_AGENTS` repeats `core/agentprograms.ts` `PROGRAMS`.
- C (server memory, stalls): vault freshness is 5 flags and 4 timers over `Vault` and `Live` (finding 2). `Live.close()` does not stop a running flush, and `flush()` ends in an unguarded `emit` (`core/live.ts:160-181`). `Plugin.unload()` never clears `_vault`, so `core/agents.ts:1020`'s warm-up can run an unloaded vault plugin's code.
- B (web rendering): `FileView.tsx` `Loaded` is 526 lines, complexity 210, 8 refs and 4 timers. 13 `toLocale*String` with options per row (`inbox/snooze.ts:17-22`, `inbox/index.tsx:110`, `properties/Properties.tsx:170`); `Properties.tsx:86` makes a collator inside a function.
- I (tests, CI): the new check in `tools/test_lint.ts` holds vendored folders to the lint's ignore list. 13 vault test areas are one function each (complexity 208 to 671). 1,367 sleeps in `web/qa`. A dead-export ratchet is brief 5, step 3. `git log` in a cloud session is 50 commits deep, so `npm run quality`'s "fixes in 30 days" read 21 of 50 until I deepened it (453 of 1,237).
- N (first hour): `core/start.ts:126` builds Start here's `@handle` by reading the companion's settings file. `Welcome.tsx:30` makes its own list formatter (`bundlenames.ts:7` has `AND`). `Welcome.tsx:78` names `"companion"`.
- Q (security): `claude-code/chat.ts:168-176` writes `chats.json` non-atomically, and a cut-off write parses to `{}`: sessions forgotten. 6 more hand-made stores (finding 7). `electron/handle.ts:22` passes IPC arguments through `as never[]`; each handler validates its own way.
- J (agents' browser): `electron/browser/agent.ts:24-30,84,240,469,509` keeps a page's state in 9 parallel maps; the types allow `taken` without an owner; cleanup names each map by hand (:903-905). `LEGEND` in `web-viewer/steps.ts` is removed on this branch (0 uses). 9 `web-viewer.*` ops have no test naming them.
- X (live errors): `electron/voice.ts:226-233` then :99: after `quit()`, `playing` is never cleared, so `helperBusy()` may hold restarts. `companion/live.ts:162-180`: `connected` stays true after the last user leaves. `electron/dictation.ts:216-219`: a stop that lands between `owner = sink` and `start` is dropped, and the helper keeps listening. All three read, none reproduced.
- Companion's owners: 71 of the catalog's 344 ops; presence and job side-states (brief 4); `golive()` guards with `looking`, not `busy`, so it can interleave with `refresh()` (`workers.ts:263`); its chat `State` copy (`companion/chat.ts:23`) can now import claude-code's.

## How the numbers were made
`npm run quality`; `oxlint --format json` summed per folder; `tools/perf/startup.ts` on main (a spare worktree) and the branch; `git log` over all 2,518 commits; text scans for plugin ids, exports, ops and doc paths (scripts not committed); three read-only Opus audits (state machines in five areas, duplicates), spot-checked against the code at 4 sites.
