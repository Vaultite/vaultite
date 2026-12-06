Not merged: ready to land on pass/D-ipc

Stream D, one table for the desktop app's channels. Branch `pass/D-ipc`: 14 commits on origin/main 34b0ec3b4, one per family, each droppable.
- Table: `core/desktop/ipc.ts` plus one file per family, 104 rows (zod arguments, typed answers). A channel's name was written by hand in 3 places; now one row, checked.
- `electron/handle.ts`'s `as never[]` cast is gone (2 such casts, 0 now). Every call's arguments are parsed by its row first: 0.06 to 0.13 µs a call.
- `DesktopApi` is derived from the table: `web/src/core/desktop.ts` 399 lines to 176.
- `npm run check` fails a channel or member renamed on one side only (`tools/check_ipc.ts`, 55 ms). A test feeds it 3 kinds of mistake.
- Launch: Set up's handlers load when Set up opens. The main process loads 215 KB at launch, was 219 KB (budget 219).
- Bug fixed: the menu bar's settings show their check marks again, missing since 2026-11-13 (the menu's parse dropped `checked`). CHANGELOG line.
- `window.vaultite.dialogSync` removed: no caller since the first commit.
- Plugin API doc: 4 names got descriptions they lacked (the doc tool now follows re-exports).
Checks: three-OS try PASSED (6 of 6 jobs). `npm run verify` passes but QA's popoutraise, which fails the same 5 ways on main (00fffac1f) on this M4.
Needs a real Mac: the menu bar's check marks (View menu's switches).
Proposals: one, small (lower the launch budget to 215 KB). Notes for J, I and the companion's owners at the end of `media/report.md` on `pass/D-media`.

---

# Stream D: one table for the desktop app's channels

Measured on Lucas's M4 (macOS, Node 25.9), 2026-12-05, headless only. No vault was touched: the onboarding and desktop QA ran on their own temp folders with invisible windows (VAULTITE_QUIET).

## What it was

The page and the desktop app's main process talk over about 100 channels (`vaults:list`, `web:open`...). Each was written by hand three times: in `electron/preload.cjs` (`call("x:y")`), in a handler in one of about 15 files, and as a type in `web/src/core/desktop.ts` (`DesktopApi`, 399 lines). `electron/handle.ts:22` passed the arguments on `as never[]`. A rename compiled and failed at run time.

## What it is now

- `core/desktop/ipc.ts` assembles one row per channel from a file per family: `ipcfiles.ts`, `ipcwindows.ts`, `ipcupdates.ts`, `ipcapp.ts`, `ipcvaults.ts`, `ipcsetup.ts`, `ipcboot.ts`, `ipcapps.ts`, `ipcweb.ts`, `ipcdictation.ts`. A row is `{ args: z.tuple([...]), result: schema }`.
- `ipc.ts`'s `BRIDGE` says which `window.vaultite` member asks which channel. `DesktopApi` is `Bridged<typeof BRIDGE>` plus the members that aren't calls (`on`, `pathOf`, the event listeners).
- `electron/handle.ts` serves a family: `serve(FILES, { "files:open": ({ w }, paths) => ... })`. TypeScript holds each handler to its row: a missing, extra or misnamed channel, a wrong argument or answer type, fails `tsc`. Arguments are parsed by the row before the handler runs.
- `tools/check_ipc.ts`, in `npm run check`: every channel the preload asks is a row, every row is asked, every row is served by something in `electron/`, and every preload member asks the channel `BRIDGE` names (and is marked as possibly missing when the preload only binds it on a Mac).

## Each change, with its numbers

| Commit | What | Before | After |
| --- | --- | --- | --- |
| docs(plugins) | The plugin API names doc follows re-exports to their docs | 4 names without a description (`fmtAgo`, `isOutside`, `merge3`, `opcodes`) | described |
| test(desktop) | Pin: today's channels on both sides, held equal | no test | 105 channels each side, equal |
| files | 8 channels typed (files, printing, the sync dialog), args parsed | `str()`/`strings()` by hand | zod rows |
| windows | 13 channels; `Lights`, `LightsFrame`, `Translucency` from the table | 10 handlers called `who(e)` themselves | served, `who` once |
| updates | 6 channels; one `UpdateMode` | 2 definitions | 1 |
| app | 9 channels; one `MenuSnapshot` type | 2 definitions (page, main) | 1 |
| fix(desktop) | Menu bar check marks | `checked` dropped by the menu's parse | kept; a test case |
| vaults | 13 channels | `str()` by hand | zod rows |
| setup | 6 channels and `app:loaded`; handlers move to `electron/setupserve.ts`, loaded when Set up opens | launch: 219 KB, `setupwin.ts` 6,490 bytes | 215 KB, `setupwin.ts` 3,057 bytes; `handle.ts` off the launch path |
| apps | 10 channels; untyped `handle` deleted | 2 `as never[]` casts | 0 |
| web | 30 channels; page types move to the table | `WebPages` written by hand | derived |
| dictation | 7 channels plus 2 helper answers, loose rows | a loop over a `Record<string>` | served from the table |
| build(check) | `tools/check_ipc.ts` in `npm run check` | nothing tied the sides | 55 ms, 0 problems |
| dialogSync | Removed: no caller | 1 channel, 1 `ipcRenderer.sendSync` | 0 |

Other numbers:
- Rows: 104 (105 before dialogSync went). Bridge members checked: 93.
- Argument parsing, per call (`node`, 200,000 calls each): `window:raise` 0.064 µs, `files:copy-in` 0.105 µs, `drag:ghost` 0.125 µs, `web:place` 0.111 µs, `web:pointer` 0.106 µs, `setup:choose` 0.085 µs. An Electron call's round trip is tens of microseconds, so this is noise.
- Launch (`node tools/perf/startup.ts --main`): `desktopMainKB` 219 to 215. An earlier step of this work had pushed it to 221; moving Set up's handlers off the launch path paid for the table and more.
- The web build: the page imports the table as types only (`import type`), so it adds no bytes. `webEagerJsKB` 3,053 (limit 3,053) after.
- `web/src/core/desktop.ts`: 399 lines to 176. `electron/preload.cjs`: 236 to 234.

## Behaviour

Kept, with these exact differences, all for input the page never sends:
- An argument of the wrong type now fails with zod's message where a handler's own check said "expected text". Where a handler quietly ignored a bad value (`app:updates-set` with an unknown mode, `app:login-set` with a non-boolean), the call now fails instead. The page always sends the typed value.
- Extra arguments past a row's last are dropped, as handlers always ignored them. Missing optional ones are allowed, as before.
- The web pages' rows (`web:*`) and the apps' answers keep their handlers' own lenient checks (`RECT.safeParse`, `profileOf`, `PASSED`...): their rows type them for the page and don't re-check them, so nothing about the Browser changed. The apps' answers come from the Swift helper, typed, not checked, as before.
- Set up's page starts loading a moment later on first show (after its handlers' module loads). The onboarding QA passes.

Fixed: the menu bar's settings (the View menu's switches and the like) show their check marks again. Since 2026-11-13 (b9d3963c8, "pages' and helpers' messages parsed at the edge"), `MENU` in `electron/callwire.ts` stripped `checked`, so `electron/menu.ts:105` never made a checkbox item. Its test had pinned the stripped output; it now keeps `checked`.

## Checks run

- `npm run verify`: build, check, budget, test_web, test_vault (all areas), qa lint, smoke pass. QA: 7 of 8 desktop scripts pass (desktop, dictation, dictationterm, onboarding, relaunch, webviewer, webwatch). popoutraise fails the same 5 checks on a clean worktree of main (00fffac1f) on this M4, so it isn't this branch; CI doesn't run desktop QA. See notes for stream I.
- `tsc -b` clean. Lint ratchet: nothing it counts grew.
- Three-OS try: the first try caught a real Windows bug in the new check (a dynamic `import()` of a `C:\` path); fixed in the check's commit. The second try's other failures were main's (the Source Serif 4 lint rule, fixed on main by 34b0ec3b4) and a Windows claude-chat test outside this work. The third, on 931db11f5, passed.

## Try

`node tools/try.ts` on 931db11f5 (try/931db11f5719, GitHub's runners): PASSED, test (macos-15, rest), (macos-15, vault), (ubuntu-24.04, rest), (ubuntu-24.04, vault), (windows-2025, rest), (windows-2025, vault), in 12.9 min.

## Needs a real device

- The menu bar's check marks: in the desktop app, open the View menu (or any menu with a setting's switch, such as Keep window on top). A setting that's on shows a check mark. It's the Mac's own menu, which a headless browser can't draw, so there's no picture.
- Nothing else shows on screen.

## Proposals for Lucas

1. Lower the launch budget `desktopMainKB` from 219 to 215 (`node tools/perf/startup.ts --ratchet`). My recommendation: yes, in its own commit once this lands, so the 4 KB this saved isn't spent unnoticed. Nothing on screen changes, so no pictures.

## Not done, and why

- The page's events from the main process (`vaultite`, `vaultite:web`, `vaultite:apps`, `vaultite:zoom`, `vaultite:translucent`, the dictation ones): still typed by hand on the page (`WebEvent`, `AppEvent`). A second table, `EVENTS`, would close that. Left for a later job.
- The 111 channels of the browser engine behind `web:engine` (below): stream J's.
- Companion windows' preload (`electron/screen-preload.cjs`): the companion's.

## Notes for other streams

- J (agents' browser): `web:engine` is still `(name: string, ...args: unknown[])`. Behind it, 111 channels in `electron/browser/` and 4 `electron/web*.ts` files, by family: adblock 5, agent 10, agents 13, browser 2, containers 1, darkmode 1, ext 14, history 8, import 3, lock 5, logins 7, passkey 1, passwords 26, permissions 5, remote 3, sitestyles 1, web 2 (`web:adopt`, `web:menus`). The same pattern fits: an `ENGINE` table in `core/desktop/`, `handle` in `electron/browser/engine.ts` typed from it, `engine` on the page derived from it. Also the web pages' own preload (`electron/web-preload.cjs`: 9 `vaultite:web:*` channels) and the engine's preloads (`electron/browser/*-preload.cjs`).
- Companion's owners: `electron/screen-preload.cjs` has about 27 channels (`island:*`, `overlay:*`, `panel:*`, `screen:*`, and its `vaultite:*` events), typed by hand on both sides. Dictation's 7 channels and the helper's 2 answers (`vaultite:place`, `vaultite:dictation-landed`) are loose rows in `core/desktop/ipcdictation.ts`: tighten them when you next touch dictation. The one line I changed in `electron/dictation.ts` is the type of `dictationHandlers` (from `Record<string, ...>` to the table's), no behaviour.
- I (tests): `web/qa/popoutraise.mjs` fails 5 checks from "…the main window still shows where it would land" on, on this M4 on main (00fffac1f) as on this branch; CI doesn't run desktop QA, so nothing shows it. Likely this screen's size (1,280 by 832 points against the script's 900 + 900 wide windows), not found. Also `web/qa/onboarding.mjs <shots dir>` ends with ENOTEMPTY removing its temp folder (all its checks pass); without a shots dir it's clean.
- O (one isOn and a dead-export check): `electron/vaultlist.ts` `UPDATE_MODES` is no longer exported (its only other user moved to the table).

## How the numbers were made

- Launch size: `node tools/perf/startup.ts --main` (the source size of what the main process imports at launch), before at 505b8f1da, after at the branch's head.
- Parsing: a Node script calling `argsUpToRow` 200,000 times per row after a warm-up.
- Check time: `ipcProblems()` timed in Node, cold.
