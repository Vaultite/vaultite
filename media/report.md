Not merged: ready to land on pass/V2-walk-audit

Stream V2, walk audit. Branch `pass/V2-walk-audit`, 12 commits on origin/main 595040a. `npm run verify` passes. Tried twice on Linux, macOS and Windows: PASSED both times (8117ece, cd57d0d).

Six real gaps found and fixed, each with a test that failed first:
- A vault plugin symlinked in from outside the vault: an edit was not read at the next request (0 of 1), only after the 10 s vouch. Now 1 of 1. New since 3657ad7.
- A request that came while a walk was under way took that walk's answer: a file written just before it was missing. Now it gets a walk started after it came. Older than 3657ad7.
- More file events than the watcher keeps: 9,000 edits on Linux left 808 unread (8,192 of 9,000) for up to 10 s. Now 9,000 of 9,000 (over 4,096 events between two tellings is a walk).
- Linux: a folder renamed into another's place was left unwatched. An edit in it was read 0 of 1 at the next request. Now 1 of 1.
- A clock set back one hour left the index vouched for that hour with no walk. Now one walk.
- A disk with no file events: one request every 10 s waited 500 ms for an echo. The rest now doubles, 10 s up to 320 s.

Main's CI was red when I started: 4 of the 6 runs since f1d64d1 failed. Two of the causes were in my area and are fixed here.

## Main's CI at the start

| Commit | Result | What failed |
| --- | --- | --- |
| 74e5278 (newest) | queued when I started | |
| 4958fe1 | red | macOS, vault: echo "plugins looked at once" got 2, wants 1 |
| e09cf2f | red | Linux, vault: echo walked 1.25 times a request. Windows, vault: recap "a log an agent made is yours to remember" |
| e2507d9 | green | |
| c54820e | red | macOS, vault: the same echo check, 2 |
| 3657ad7 | green | |
| f1d64d1 | red | macOS, vault: graph (2 checks) |

- macOS echo (2 of 3 runs): the key that decides whether to list the vault's plugins' folders counted every file heard, the server's own write too. When the watcher told of that write before it was indexed, the folders were listed twice. Windows was already allowed 2 for this. Fixed in the product (`34f4041` before the rebase, now "a note's own change doesn't re-list the plugins' folders"): the key counts only what is not a file of the index changing. The test now holds every OS to 1. Passed on both tries.
- Linux echo (1 run): an area before it deleted a top-level folder. The vault keeps such a folder 3 s and is not vouched for meanwhile, so each request walked. The echo area now waits for that first (`$.settled()`).
- Windows recap and macOS graph: not mine, not looked into. See the notes for other streams.
- Main is green now on 6bc126b and 595040a.

## Each change

| Commit | Before | After |
| --- | --- | --- |
| refactor(server): one stale(why) door | 6 places set a flag | 1 method, `Vault.stale(why)`, 8 reasons counted in `looks.stale` |
| test(vault): what changes the index with no file event | no test of kinds registered (4958fe1 had none) | 7 checks that passed on main as it was |
| fix(plugins): a vault plugin linked from outside | edit read 0 of 1 at the next request | 1 of 1 |
| fix(server): a request that comes mid-walk | file missing from its answer | file there |
| fix(server): a flood of file events is a walk | 8,192 of 9,000 edits read | 9,000 of 9,000 |
| fix(server): a clock set back | vouched for 1 h, 0 walks | not vouched, 1 walk |
| perf(server): no file events, fewer echoes | 6 waits of 500 ms a minute | 1 wait per 320 s after 5 misses |
| perf(server): a note's own change | plugins' folders listed 2 times (macOS, 2 runs of 3) | 1 time, 2 tries of 2 |
| test(vault): echo waits for a deleted folder | 1.25 walks a request (1 CI run) | 0 |
| docs(server) | | CHANGELOG line, the door in core/CLAUDE.md |
| test(vault): a setting that changes a kind, a case-only rename | no test | 2 checks; the case one runs on macOS and Windows only |
| fix(server): Linux watches a folder put in another's place | edit read 0 of 1 | 1 of 1 |

Speed: `tools/perf/server.ts --client none --runs 40`, sandbox vault, twice each, run alternately. No change beyond noise: `/api/state` 2.24 and 2.13 ms before, 2.13 and 1.83 after; `/api/files` 1.29 and 1.35 before, 1.25 and 1.09 after; first-load burst 4.15 and 3.53 before, 4.81 and 4.05 after. The echo area still shows 0 walks over 20 agent edits.

The new test area is `tools/test/vault/stale.ts`: 29 checks on Linux (both watcher modes), about 10 s.

## What was audited

"Right" means: right at the next request, not after the 10 s vouch runs out.

| Way the answer changes with no file event | Verdict | Proof |
| --- | --- | --- |
| A kind registered or taken away (plugin loaded, reloaded, allowed) | Right. Goes through the door (4958fe1). | stale: kinds, 2 checks |
| A plugin turned on or off | Right. The index does not depend on it: a file's kind is found the same either way. | read the code (`kindFor`) |
| A vault plugin allowed on this machine | Right. Trust's version is in the plugins key; loading registers kinds. | echo: plugin made, edited, deleted |
| A setting that changes what a file is (templates' folder, samples) | Right. A settings change re-reads settings and checks kinds again. | stale: patterns |
| Settings the server writes | Right. `setConfig` marks settings stale at once. | live: 2 checks |
| Ignore rules, excluded folders, attachments' and daily notes' folders, nickname | Right. None changes what is indexed. Their caches key on `settingsVersion`. | read the code |
| A vault opened, closed or switched | Right. A new Vault and a new watcher, both start stale. | read the code (server.ts `switchTo`) |
| A note behind a symlink out of the vault | Right. Such a vault is never vouched for: every request walks. | stale: links |
| A vault plugin behind a symlink | Was wrong. Fixed. | stale: links |
| A folder renamed on disk, its children | Right. | stale: folders |
| A folder deleted, a file become a folder | Right. | stale: folders, 2 checks |
| A folder renamed into another's place | Was wrong on Linux. Fixed. | stale: swapped |
| A rename in case only | Right on macOS and Windows (CI). | stale: cases |
| iCloud placeholder becoming real | Right. Its arrival is told to the watcher by the vault itself. | live: 1 check; icloud area |
| Files changed while the server was stopped | Right. A start walks. | read the code |
| The machine asleep | Right by the clock: past 10 s, the next request walks. | live: "past that" |
| A clock set back | Was wrong. Fixed. | stale: clock |
| Events dropped under load, Linux | Was wrong. Fixed. Node gives no word of an overflow (measured: 20,000 files, 11,808 missed, no error). | stale: flooded, 2 checks |
| Events dropped under load, Windows | Right. Node tells a null file name, which is a walk. | stale: unknown |
| Events dropped under load, macOS (must-rescan) | Not honoured by Node, as I read libuv: it skips the dropped-events flags. The flood rule covers a burst that is told; a drop with few events told still waits for the 10 s walk. | needs a Mac |
| The watcher failed or restarting | Right. Not watched means not vouched: walks. | read the code |
| The server's own writes through the gate | Right for an agent's request (it waits for them). The app's own request can be about 20 ms early, as before 3657ad7. | live: 3 checks |
| The server's own writes not through the gate (device sync, bundle restore, plugin commands) | Right for an agent's request by the echo's order. The app sees them when the watcher tells. Same as before 3657ad7. | see proposals |
| Version restore | Right. It goes through the file routes, which re-read. | read the code |
| The 64 `sync: false` ops and routes (15 ops, 49 routes) | None reads the index or writes a vault file. 14 read settings from the cache, which the watcher refreshes on its own. | read each one |
| Two requests at once on one echo | Right. A request never takes an echo written before it came. | read the code; echo area |
| An echo while a walk runs | Was wrong (joined the walk). Fixed. | stale: joined |
| The echo folder missing or not writable | Right. A walk. | echo: 1 check; stale: deaf |
| A disk that tells of nothing | Right, a walk each request. Now costs fewer waits. | stale: deaf |
| A network disk that tells of local writes but not of other machines' | Not fixable without walking. Bounded by the 10 s walk. | needs such a disk |

## Needs a real device

- macOS: whether FSEvents drops are ever seen by Node. I could not run a Mac under load here.
- macOS: the plugins' folders check passed on 2 tries of 2. It failed 2 of 3 before, so a few more runs on main will settle it.
- A vault on a network share or an external disk: that the echo goes deaf and the rest grows as tested.
- iCloud: a placeholder becoming real on a real iCloud vault. Only the made-up one is tested.

## Proposals for Lucas

1. A write the server makes and has not indexed yet should make the app's own next request wait for it. Recommendation: yes, as its own job. Today the app's request trusts the watcher and can run about 20 ms before the write is indexed (seconds for writes that skip the gate). One place would do it: the gate's `wrote` keeps the path until the index has it, and the index is not vouched for meanwhile. It changes the app's hot path, so I did not do it here.
2. The helpers that skip the gate's telling (`renameFile`, `removeTree`, `toTrash`) should tell it. Recommendation: yes, with 1.
3. Say what `sync: false` allows about settings. Recommendation: widen the line in core/CLAUDE.md to "no vault file, and settings only where a moment's old value is fine". The other choice is to remove the mark from the 14 that read settings, which costs polled routes a sync.
4. Keep the 10 s walk. Recommendation: keep. It is the only cover for what no watcher tells (macOS drops, a network disk). Nothing here leans on it for the common cases any more.

## Notes for other streams

- P (official plugins): device sync writes, moves and deletes straight to disk when it serves the vault it syncs (`plugins/core/sync/disk.ts:62-101`, `sync/plugin.ts:489,605`). Only the watcher corrects the index. Properties' and tags' bulk rewrites (`properties/plugin.ts:113,187`, `tags/plugin.ts:68`) do not re-read what they wrote.
- P: Claude Code's `chat/options`, `chats` and `chat-list` are `sync: false` and read the `accounts` setting. An account just marked private on disk can still be listed for a moment.
- Whoever owns bundles: restore moves files back from the trash with no re-read (`core/bundles.ts:752`), and apply never walks. The answer names a page the app opens at once.
- Whoever owns vault plugins' commands: a command's child process writes to the vault and nothing looks after it ends (`core/hooks.ts:206-234`).
- Tests: Windows, `recap: a log an agent made is yours to remember` failed once on e09cf2f. macOS, graph failed 2 checks on f1d64d1. I did not look into either.
- W (the live server's CPU): `looks.stale` now counts why each walk was forced (8 reasons). It is not shown anywhere yet.
- O (dead exports): the rebase met your un-export of `Evicted` in `core/listing.ts`. Kept your side.

No pictures: nothing a user sees changed.
