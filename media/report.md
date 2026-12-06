# Stream X: errors seen on the live server

Branch `pass/X-errors`: 18 commits on origin/main 7739abd9a, one fix per commit, each naming its error's id. Not merged.
`npm run verify` passes, and so does the try on Linux, macOS and Windows (0d3e0051b).

## What I read

The live server kept 135 kinds of error, 1,014 times. I read every kind's stack, and 530 failed calls.
- 205 times (about 60 kinds) are fixed on this branch.
- About 610 times were already fixed on main before this pass. The biggest is `f4c56c5e95`: 574 requests failed while
  iCloud held a plugin file, plus its 3 related kinds. e400fffec fixed it on 2026-11-17.
- The rest belong to other streams, or aren't ours (a busy machine, the network, a phone push).

## Changes (before → after)

| Change | Errors | Before | After |
| --- | --- | --- | --- |
| A plugin page iCloud is still bringing is left out of the plugins list. The list used to fail whole, and Settings with it. | dc2e4a6368, da695cf7f2 and 6 more | 89 times in 8 kinds | 0: the page is listed once it's downloaded |
| Errors list: one cause is one kind. A build's commit hash in the stack, the file a message names, or the plugin it names no longer split a cause. | the list itself | 135 kinds (live); 31 kinds (sandbox, same 74 errors) | 93 kinds (live); 6 kinds (sandbox) |
| A scheduled command that fails says what it printed. It said only "exit 1". | f9e83d69e4, aab4c77e62, c1f6b85c9d | 4 times with no reason | stdout or stderr's last 3 lines, or "it printed nothing" |
| A changed plugin's job that runs before the sync notices the change is skipped quietly. The sync pauses the plugin and says so once. | c82798d3d9, 73f4fb4bdf, 34161ce0c0, 68b6a0fe09 | 8 errors | 0 (the pause itself is told once) |
| A paused job's missed run is told once, not once per server restart. | 741602e755 | 32 times in one day | once per missed run |
| Phone player: a `play()` cut short is caught. | 667aefd19d, a90c4e13aa | 5 unhandled rejections | 0 |
| A save answered by a proxy's 502 page says "Error 502", not a JSON SyntaxError kept as a bug. | 2b7b367818, 168ca2a9c2 | 2 | 0, and the save is retried |
| A command run by its keyboard shortcut, or the phone's New note button, says why it failed, as the palette does. | 42311480d9, 7f84b9f895 | 5 unhandled rejections | a toast: "Couldn't create new note: ..." |
| A title too long for a file name is cut at a word, at 200 bytes. | bf635b8d80 | inbox.add failed with ENAMETOOLONG | saved |
| A build served for more than 3 days keeps its asset files for 3 days after it's replaced. They used to be deleted the moment it was replaced. | one cause of 169168fd86 | files dropped at once | kept 3 days (tools/test_assets.ts) |
| A reload onto a new build is kept as an error only when the file really is gone. | 169168fd86, 549bac41b5 | 9 "stale" errors for reloads that worked | only real misses (web/qa/errors.mjs) |
| A vault plugin's code that arrives after 20 s is used when it arrives. It used to stay off until a reload, with an error for each plugin. | ecbdf8f5bb, 947f0b3046 and 18 more | 23 times in 20 kinds, plugins off | plugins start late; an error only after 2 min (web/qa/vaultplugins.mjs) |
| App start: code that didn't load (the server restarting, or a dropped request over Vaultite Connect) reloads by itself once the server answers. | d3f03cfd5b | 8 fatal; stuck on "Vaultite couldn't load" | reloads itself, once a minute at most (web/qa/boot.mjs) |
| Chat keeper: an answer that arrives after its request gave up is dropped. | c681fe3246 | 14 errors | a warning |
| Machines: a machine that stalls halfway through an answer is reported as "doesn't answer". | 45f2fd6d18, 295e611f6b | 2 bare TimeoutErrors | a 502 that names the machine |
| Desktop: a closed page's late paint no longer throws in the main process. | ebd14d4b13 | 2 | 0 |
| Desktop: a hang that ends twice at once is still reported. | 345bd0bbcf | 1 TypeError, report lost | report kept |
| Desktop: the voice player quitting mid-answer no longer leaves it "speaking". Taken from stream M's notes. | none logged | `saying()` stuck true | cleared |

Each fix has a test that fails without it. Two fixes are under 5 lines and have no test: the player's `play()` catches,
and the machine relay's catch. The 3 desktop fixes (painted, the hang race, voice quit) are Electron main-process code,
which the tests can't run.

### Pictures (sandbox, made-up errors in the same pattern as the live ones)

![[errors-list-before-wide.png]]
Before: 31 kinds for 74 errors. The same iCloud cause shows once per file and once per build.

![[errors-list-after-wide.png]]
After: the same 74 errors are 6 kinds.

![[errors-list-before-phone.png]]
![[errors-list-after-phone.png]]
Phone, before and after.

## Try (Linux, macOS, Windows)
- c29a86d88 (the first 17 commits): PASSED on all 6 jobs in 5.4 min.
- 0d3e0051b (adds the desktop voice fix): PASSED in 9.9 min. Two Windows vault checks failed once, then passed:
  "helper draw: ran to its end" and "helper: voice: said to its end". They are the helper's fake, not electron/voice.ts.
  Stream I may want to look at them.

## Needs a real device to confirm
- iPhone: play a video, then pause it right away. Errors should get no AbortError.
- Vaultite Connect on a phone: open the app while the server restarts. It should reload by itself.
- Mac desktop app: the closed-page paint, the double-ended hang, and the voice player quitting.
- A busy M1: 20 plugins whose code arrives after 20 s should start without a reload.

## Proposals for Lucas (my recommendation first)
1. **A file still downloading, as plugins see it.** This answers the brief's question. The "design-catalog" errors (×89)
   weren't from the plugin: the core read the plugin's pages, and that is fixed. A plugin's own reads still get an
   error (`AGENTS.md` ×6, `Design.md` ×7: file.read and file.save on a file still downloading). Recommended: (a) log an
   op that fails with a "not here yet" 503 as a warning, not an error, since the caller already gets a "try again"; and
   (b) give plugins `plugin.vault.readSoon(path)`, which waits up to 2 s and then returns null. The core already has
   it (`readSoon` in core/vault.ts). Not done: it adds to the plugin API.
2. **Phone push timeouts** ("inbox: push failed: iPhone: timed out", ×7): recommended as a warning. The network is
   the cause and nothing in the app can fix it.
3. **Plugin pages read per call.** `App.blocks` calls `VaultPlugins.list()`, which reads every vault plugin's page
   text just to list blocks. Recommended: a lighter list for blocks. That is stream C's call.

## Notes for other streams
- **C (server):** "vault: held 31-94 s by ..." (6 kinds; share.list, inbox.voice, GET /api/ops). Terminal server:
  libghostty-vt failed or stuck (15 kinds), and "didn't answer list in 5 s" ×41.
- **B (web):** React #520 (4 kinds). Roots made outside `partRoot` lose the real error, which is in `.cause`:
  find/FindBar.tsx:185, find/PageFind.tsx:33, onboarding.tsx:12, vaults.tsx:20, phone.tsx:190, screen.tsx:604. Also,
  a web build with a CSS change rehashes every vault plugin, and `build()` deletes the old bundles at once: a page
  holding the old state gets 404s (30e7c12274, 8c402c50fa, f7bab5be55, a39297617e).
- **J (browser):** pagesteps.ts:11 `noteStep` reads `wc.getURL()` on a destroyed page (71f6597a45). The web-viewer
  failed calls (about 450) are yours.
- **Companion owner (off limits):** `companion.worker` failed 17,056 times with "files, since: no such parameter".
  Another machine's newer code polled an older server and never backed off on a 400. Stream M's note
  `companion/live.ts:162-180` (`connected` stays true after the last user leaves) is left to you too.
- **Voice/dictation:** stream M's note `electron/dictation.ts:216-219` is left. A stop during dictate's awaits
  (microphone permission, helper start) is dropped because `owner` isn't set yet. It's real on reading, but I couldn't
  reproduce it headless, and the fix changes start's answers.
- **Vaultite/plugins repo, plugin-compat:** "Node for Obsidian plugins is off over Vaultite Connect" throws in render
  (a boundary). Its wire.ts:100/105 should treat a 403 over Connect as "no Node here", as on a phone. The error's
  plugin name is also empty ("Node for : 403"). Read at origin/main of that repo (32 commits past the local copy).

## From stream M
- Took: `electron/voice.ts` quit doesn't clear `playing` (commit 0d3e0051b).
- Left: `companion/live.ts` (off limits), and `electron/dictation.ts` (reasons above).
