Not merged: ready to land on pass/T-target

Stream T: a `Target` type for tab targets. Branch `pass/T-target`, 24 commits on origin/main (94 files, +520 -316).

- `core/target.ts`: `Target`, `parseTarget`, `targetString` and 16 small helpers, no Node. Pinned by a table test of 42 target strings, round-tripped both ways (`tools/test/web/targets.ts`, 13 checks).
- Hand-built target sites: core 15 to 3, electron 3 to 0, web/src/core 67 to 0, rest of web/src 49 to 2, plugins moved 104 to 6. The 11 left are not targets (command ids, a held-height key, bundle item ids).
- Windows fix (own commit `23046dc`): `file:C:\...` and `file:\\share\...` now parse as outside files. Tried on 3 OSes: PASSED in 5.3 min.
- Launch bundle: 3,126,737 to 3,127,787 bytes (+1.0 KB). The budget is raised 3053 to 3054 KB in its own commit `aac917a`. Lucas's call.
- Latency (sandbox, 2 alternated runs): open 104/101 ms before, 97/97 after; tabs 88/86 before, 87/90 after. Same commits and render counts. No change.
- `npm run verify`: build, check, budget, test_web (1459), test_vault, smoke and 69 of 71 QA scripts pass (`island` is skipped: a Mac's). `paneswipe` fails: this VM has no WebKit. It fails the same way on main here.
- Needs a real device: a real outside file opened on a Windows machine (tab menu, phone tab card).
- Left: `try/7be0d957b79a` could not be deleted from here (403). Please delete it.

## Changes, one line each

| Commit | Change | Before | After |
| --- | --- | --- | --- |
| `bf230d5` | `core/target.ts` and its table test | 0 parsers used (places.ts: 1 caller) | 1 parser, 42 strings pinned |
| `1034555` | core: ops, coreops, pins, places | 15 sites | 3 (none a target) |
| `84887ca` | desktop helper | 3 sites | 0 |
| `a3ffab6` | web core: workspace, files, plugins, 11 more | 67 sites | 0 |
| `d15dee5` | web components and pages, 20 files | 49 sites | 2 (not targets) |
| `4fc75db` | plugin API exports the helpers (`@vaultite`: 12 names, `core/plugins.ts`: 12) | 0 | 12 + 12 |
| 15 plugin commits | activity, backlinks, claude-code, delegate (with cloud-sessions), dictation, glance, pages, recent, search, share, terminal, token-count, vim, web-viewer, workspaces | 104 sites | 6 |
| `23046dc` | Windows: drive and share paths are outside files | `vaultPath("file:C:\\a.md")` = `C:\a.md` | `null` |
| `d8f6778` | helpers slimmed for the bundle | +1,407 bytes | +1,013 bytes |
| `aac917a` | web launch budget | 3053 KB | 3054 KB |

Counts come from one grep, run on main and on the branch (the pattern is at the end).

## What the type is, and where it differs from the brief

- `Target = file {path} | outside {abs} | view {name, arg?} | page {id}`. A view's field is `name` (the brief said `plugin`): a view is found by its name, not its plugin's id.
- No `container` or `machine` field. A generic parser can't know which views carry them: `view:web/https://a.com/@alice` and `view:search/alice@example.com` end in `@x` too. The test pins both. A web tab's container is read by `webPlace(to)`, built by `webTarget(url, container)`. A machine stays with `splitMachine` and `onMachine` on the arg.
- `view:web` and `view:web/` are two strings today (10 literal uses of the second). `arg` is absent for the first and `""` for the second, so both round-trip.
- The API exports the type as `TabTarget`: `Target` is already a link's target there (`@/core/links`) and a place in `core/desktop/places.ts`.
- `tabPath` and `vaultPath` moved from `core/layout.ts` to `core/target.ts`. `hashOf` and `targetOf` moved from `web/src/core/workspace.ts`. Every caller migrated, the old ones deleted.

## The Windows case

- Before: `vaultPath` took only `file:/` as outside. `isOutside` (the server, FileView) also takes `C:\`, `C:/` and `\\server`. So a Windows outside file read as a vault path in tabs.
- After: `parseTarget` asks `isOutside`. One rule on both sides.
- Seen in headless Chromium on a sandbox, target `file:C:\Users\alice\Lighthouse.pdf`:
  - Before, the tab's menu: Rename, Copy path, Reveal in file tree, Show in folder, More file actions (a vault note's menu).
  - After: Rename tab, Copy to vault, Show in folder (the outside file's menu, as `file:/...` gets on macOS).
- Pictures: `before-` and `after-wide-windows-outside-file-tab-menu.png`, `-tab.png`, and `-phone-windows-outside-file.png`.
- Tests: 4 table rows (`C:\`, `c:/`, `\\studio\share`, and `C:notes.md` which stays a vault path), a check on this machine's own absolute path (a real `C:\...` on CI's Windows), and `paneSource`.
- CHANGELOG has its line under Unreleased.

## Needs a real device

- A Windows machine: open a real file from outside the vault, check its tab menu, the phone tab card ("Outside the vault") and that `vau` and agents no longer see it as a vault path.

## Proposals for Lucas

1. Keep the 1 KB budget raise (recommended). The parser is 1.0 KB in the launch bundle and can't load lazily: the first tab drawn reads its target. After the raise 20 bytes of room are left, so the next stream to add eager code hits the limit. Dropping `aac917a` makes main's gate fail on this branch.
2. Make `view:web` and `view:web/` one target (recommended, as a later job). Two spellings of "a blank web page" are why `viewTarget` must keep an empty arg's slash. It needs a migration of kept tabs, so it is not in this pass.
3. Rename `core/desktop/places.ts`' `Target` to `Place` (recommended, for the companion's owners). Its own doc comment calls it a place, and three types named `Target` now exist.

## Notes for other streams

- Companion's owners: 9 sites left in `plugins/core/companion/` (`opening.ts` 5, `Timeline.tsx` 2, `doit.ts` 1, `jobs.ts` 1). `paneSource` in `core/desktop/places.ts` now reads `parseTarget`; its companion test still passes.
- Inbox: 16 sites left (`events.ts` 7, `items.ts` 3, `threads.ts` 2, `Pictures.tsx`, `Reply.tsx`, `menus.tsx`, `store.ts`). QA `inboxtabs` ("the last one settled: the sheet closes") failed once in 5 full runs, passed 3 of 3 alone.
- Tab groups and Organize tabs: left alone. `web/src/core/tabgroups.ts` 4 sites (only its `vaultPath` import moved), `plugins/core/tabs/` 13 (`organize.ts` 4, `archived.tsx` 3, `plugin.ts` 3, `index.tsx` 2, `devices.tsx` 1). `tabs/plugin.ts:94` still tests `file:/` by hand, so it has the Windows bug.
- Agents panel: `plugins/core/agents/shells.ts` 1 site.
- P (official plugins): later job for the 6 left in moved plugins: `terminal/seen.ts:29`, `other-apps/settings.ts:138`, `claude-code/preview.ts:8` (these files import no plugin API), `workspaces/plugin.ts:120` (`TERM`, the machine suffix on saved places). Vaultite/plugins (the other repo) was not touched: the helpers are in `@vaultite` for it.
- G2 (graph): vault test "graph patch: nothing changed, nothing sent" failed once in a full parallel run (a `CLAUDE.md` node appeared in its vault), passed alone on main and on the branch, and on the rerun. Another area leaves a file behind.
- Tests stream: `npm run verify` can't pass in a cloud session: QA `paneswipe` needs WebKit, which `tools/cloud-setup.sh` doesn't install. QA `visual` also leaves `web/qa/visual/linux-<hash>/` untracked, which blocks `tools/try.ts`.
- O (dead exports): `targetString`, `viewName`, `outsidePath`, `webTarget`, `vaultPath` are exported from `core/target.ts` and used by the core, the web or the test, not all by plugins. `PIN_VIEW` in `web/src/api.ts` has no user in this repo.

## Numbers

- Latency, `web/qa/latency.mjs`, main's build then the branch's, twice (ms, before / after): open 104, 101 / 97, 97. openAgain 97, 94 / 93, 94. tabs 88, 86 / 87, 90. panes 35, 35 / 35, 35. folder 99, 93 / 89, 89. Commits and rendered components equal in every step (open 7 and 274, tabs 5 and 269, panes 5 and 271).
- `npm run quality`: every rate per 1k lines unchanged. Lines 350,753 to 350,933 (+180: the module 71, its test 86).
- Launch: webEagerJsKB 3053 to 3054; desktopMainKB 219 to 219; phoneEagerJsKB 488 to 489 (limit 493).
- Tests: test_web 1439 to 1459 checks; test_vault 5231 passed.
- Try: run 47600911243, 6 jobs ok (ubuntu, macos-15, windows-2025; vault and rest), longest 5.0 min.

The grep: `startsWith\(.(file|view):|`(file|view):|replace\(/\^(file|view):|slice\("(view|file):|"view:[a-z-]+/"|(to|path|target|key)\.slice\((5|9|14|20)\)` over `.ts` and `.tsx`, less comments, command ids and `file://` URLs.
