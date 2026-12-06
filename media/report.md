# Stream F, the desktop app on macOS: report

Not merged: ready to land on `pass/F-desktop` (6 commits on origin/main at 688f77c, each one change). Pictures: this branch, `pass/F-media`.
Measured on Lucas's M4 (macOS 26.5), headless and quiet, sandbox vaults only. Other streams ran at once (load average 3 to 12), so times carry that noise.

## Changes (branch `pass/F-desktop`)

| Commit | Change | Before | After |
| --- | --- | --- | --- |
| `fix(desktop): mac releases remove what failed updates left on disk` | A Mac release removes Squirrel.Mac's leftovers 60 s after it starts | each failed 0.13 → 0.15 try left 575 MB × 3 in the temp folder plus a staged copy in Caches, which `rm` can't delete | removed (test: `desktop-updates`, 2 new checks) |
| `fix(desktop): hotkeys set for cmd-r run instead of the reload menu item` | Issue #36: a key set in hotkeys.json takes ⌘R, ⇧⌘R or ⌥⌘I from View > Developer | Reload kept ⌘R whatever hotkeys.json said | the user's command shows ⌘R in the menu, Reload shows none (QA `desktop`, 3 new checks) |
| `fix(desktop): pop-out windows reopen after a relaunch or a reload` | Audit proposal 1: `reopenWindows` runs at start | after a relaunch 0 of 1 pop-outs came back and its tab was lost; after a reload, closing a pop-out left its tab stuck | 1 of 1 comes back with its tab; new QA `popoutreopen`, 6 of 6 |
| `fix(desktop): a video popped out by a page draws on black again` | Red on main, found by verify: `barewindow` failed on main's own code | QA `barewindow` 0 of 1 | 2 of 2 |
| `fix(desktop): a copy with its own data folder logs there too` | Tests and Vaultite Dev wrote into the user's `~/Library/Logs/Vaultite/main.log` | 5,000+ lines there from worktrees and tests | logs in `<userData>/logs` (QA check) |
| `test(perf): desktop run skips the last-screen picture, says footprint` | `tools/perf/desktop.ts` crashed on a Mac relaunch (it waited on the last-screen picture window) and summed working sets | crash on launch 2; "760 MB" | 5 of 5 launches; macOS footprint per process beside it |

`npm run verify` passes (build, check, unit, vault tests, 13 QA scripts, smoke). The 3-OS try passed on 688f77c (Linux, macOS, Windows, 8.6 min: actions run 47593703492).

## Issue #13: updating from 0.13 to 0.15

Reproduced with the released builds in `/tmp`, their own user data, a local update feed, never the installed app.

- 0.13.0 → the real 0.15.0 zip: ShipIt says "Permission denied" on 0.15.0's read-only `.compile-cache`, tries 3 times, then "Too many attempts to install, aborting update". The app stays 0.13.0 and says nothing.
- Cause: since 85c874f the packaged compile cache was read-only. Squirrel.Mac clears the quarantine flag on every file of the new app and can't on a read-only one.
- Already fixed on main by ba945807c (Nov 20): a Mac release drops that cache and its build fails on any read-only file.
- Confirmed today: the stuck 0.13.0 (after its 3 failures) installs an all-writable build signed with the same Developer ID: "Installation completed successfully". So does 0.15.0. The next release updates both.
- Left: 0.15.0 keeps its old copy (266 MB) in the temp folder, since its read-only folder can't be deleted. The new cleanup removes it, and the 2 GB a stuck 0.13.0 piles up.

Draft reply (not posted):

> Thanks for the report. The cause: 0.15.0 shipped one read-only folder, and macOS's updater gives up on a file it can't change, three tries and then silence. The next release ships nothing read-only (its build now fails if it would), and it updates cleanly from 0.13 and 0.15. We tried both on a Mac.
> You don't need to do anything: 0.13 checks every 4 hours and will install the next release on its own. If you'd rather not wait, download the 0.15.0 dmg from the releases page and drag it over the old app. It will update itself from then on.
> The failed tries leave a few large copies in your Mac's temporary and cache folders; the next release deletes them when it starts.

## Issue #36: ⌘R

- Fixed as above: your hotkeys win. Without a hotkey on ⌘R, Reload keeps it, as before.
- Needs a real keyboard: QA presses keys through Chromium, which reach the page first either way; even main's old menu passed the "press ⌘R" check. Whether a real ⌘R went to the menu first, as the issue says, takes Lucas pressing it once: bind ⌘R to Open graph view in hotkeys.json, press ⌘R.

## Pop-outs (audit proposal 1)

Confirmed in the app, then wired: kept, not deleted.

![[popout-after-relaunch-before-main-window-only-tab-lost.png]]
Before: a note moved to a pop-out, then the app quit and opened again. Only the main window; the note's tab is gone.

![[popout-after-relaunch-after-popout-reopened-with-its-note.png]]
After: the pop-out opens again with its note (the main window is in `popout-after-relaunch-after-main-window.png`).

Also: tabs already stuck in a pop-out that never came back return to the main window at start.

## macOS measurements

Source build, scale-1 sandbox vault, 5 launches unless said.

| What | macOS (this pass) | Linux (last pass, 466d087 / 85c874f) |
| --- | --- | --- |
| Main process code at launch (`startup.ts --main`) | 219 KB, limit 219 | 217 KB |
| Server forked, ms after the main process starts | 44 | 109 (servers start) |
| Window, first paint, usable tree | 450, 558, 699 ms median; first launch 761 | tree at about 2 s cold, vault opened first time |
| Packaged app (ad hoc), usable tree | 1,230 ms first launch; 594 ms median after (566 to 620) | not measured on a Mac |
| Idle CPU, 30 s | page 0.5%, main 0.6%, server 1.0% | "already low" |
| Main process timer callbacks idle, 30 s | 7 (cloud 3, browser agent 2, start 1, server watch 1) | 4 in 38 s |
| Idle wakeups per second | main 2, GPU 1 to 3, page 0 to 1 | |
| Idle requests and React commits, 30 s | 2 (`claude-code/limits`), 6 commits, 0 IPC | |
| Memory, macOS footprint | main 85, GPU 93, utility 11, page 111, server 63 MB (363 MB) | |
| Memory, working sets summed (what the tool said) | 760 MB: counts shared framework pages | |
| Main process footprint at 10 s | 250 MB first launch, 113 MB after | |
| `idle.ts`, a minute, agent writing every 5 s | desktop page 20 requests (7 KB); phone 24 (112 KB, 8 asset loads 106 KB) | |

The largest cost found is not in my files: on a first launch and once a day, the ad blocker builds its lists in a worker inside the main process, holding about 150 MB for about 35 s (main footprint 250 MB, then 83 MB). Note for J below.

Not measured: memory per browser tab and tab switching (J's and B's tools); time went to #13 and the red QA.

## The last pass's "needs a Mac"

- Read-only compile cache in a packaged app: confirmed. An ad hoc package's signature stays valid after running (`codesign --verify --deep --strict`), the cache's 1,802 files keep their checksum, and no second cache appears in user data.
- Helper and menu bar after the first window: the app's menu is set at 246 to 287 ms, before the first window shows (253 to 436 ms), in 3 of 3 launches: no default menu with a window up. Before that, from "ready" (81 to 90 ms), the bar holds Electron's own menu for about 165 ms with no window on screen.
- Files opened at launch: not confirmed. Launched through LaunchServices (`open -a` with two files), my headless copies stopped in a file `open()` on the main thread (likely a macOS privacy check nobody could see); the vault file was read 1 s after start, the outside file never. Needs Lucas: quit Vaultite, double-click a note in Finder.

## Needs a real device

1. ⌘R with a hotkey on it (above).
2. Double-click a note in Finder with the app closed, one inside and one outside a vault.
3. The next release's update from 0.15.0 on a Mac that has 0.15.0 installed (tested here with 0.13.0's contents as the update).

## Proposals for Lucas

1. Window reload off plain ⌘R. My pick: yes in the released app, ⌥⌘R; Vaultite Dev keeps ⌘R. A habitual ⌘R reloads the window and can cut off work in progress (the issue's mail undo); other note apps leave ⌘R alone.

![[proposal-reload-key-now-cmd-r-yields-to-hotkeys.png]]
Now, after this pass: Reload keeps ⌘R unless a hotkey of yours has it.

![[proposal-reload-key-option-alt-cmd-r.png]]
Proposed: Reload on ⌥⌘R, Force reload on ⇧⌥⌘R; ⌘R does nothing unless a command has it.

2. Set a small app menu at "ready" (the same top items), so the 165 ms of Electron's menu before the first window goes. My pick: only if someone notices it; nothing shows under it.

## Notes for other streams

- J: `electron/browser/adblock.ts` builds the lists in a worker in the main process on a first launch and daily: main footprint 250 MB for about 35 s, then 83 MB. Lists download at first launch too. Build them in a utility process, or later.
- B: the phone page loads 8 assets (106 KB) during an idle minute; the desktop page asks `claude-code/limits` every 15 s in a vault with no Claude Code use, and commits React 6 times per idle 30 s.
- C: a fresh scale-1 vault's server idles at 1% CPU (about 300 ms per 30 s), and 26% for the 5 s after launch.
- G: the mail plugin's undo-send window should hold a reload (`beforeunload`), whatever the key.
- I: `desktop.mjs`'s outside-note checks fail on a reused vault copy ("Outside note 3"); fine on a fresh copy, as verify uses.
- X: `barewindow` was red on main (a blank pop-out's dark look raced the opener's write); fixed here.
