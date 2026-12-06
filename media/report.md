Not merged: ready to land on pass/V-walk

Stream V (walk). Branch `pass/V-walk`, 6 commits on origin/main 4ec8211c, head de785da9. `npm run verify` passes. Try on Linux, macOS and Windows: PASSED (one Linux check failed once, passed on its rerun: see flake below).
1. `5ef7bbbc` A local request asks the watcher, not a vault walk (macOS, Windows). Per agent or CLI request: 1 walk (8,158 stats on an 8,130-file sandbox vault, 150 ms wall, 240 ms CPU on Linux) before, 0 walks and 2 stats after. 20 of 20 files written straight to disk are seen by the next request, with at most 1 walk.
2. `eccf2258` Ops that read no vault file say `sync: false`: 19 ops marked. Per call: 1 walk before, 0 walks and 0 stats after.
3. `a0ddcd90` 32 pool threads, not 128, and none passed to terminals. Threads: 128 to 32. A process the server starts: `UV_THREADPOOL_SIZE` 128 before, unset after. 7 held reads: a note still opens. 64 held reads: a stat answers in under 200 ms.
4. `5ea80c88` Vault plugins are looked at on a change. Folder looks per idle agent request: 1 before, 0 after.
5. `b92900d4` Device sync remembers a blob it found. Disk checks for 50 asks about a known blob: 50 before, 0 after.
6. `de785da9` Commits landing together restart the server once. 3 backend commits inside 15 minutes: 3 builds and 3 restarts before, 2 and 2 after (the first at once, the other two together).
Needs a real Mac: the echo's delay on a real iCloud vault, and that iCloud leaves `.vaultite/echo.nosync` alone. Runners only prove it works.
Needs Lucas's call, recommendation first: keep 32 threads (16 fails the stall test's guarantee without more work); keep `vau update` under the 15-minute pace, or add a `--now`.
After landing, on the live server: `vau profile --seconds 30`. Expect fewer than 5 `listVault` bursts (about 3: one walk per 10 s), where a local client polling the browser gave about one a second.
Not done: a per-folder look for vault plugins (cause 3 is all folders on any change, none when idle).
Full report: `media/report.md` on `pass/V-media`.

# The full report

## What each change does, with numbers

All numbers are from this cloud machine (Linux) on a sandbox vault of 8,130 files, or from the tests named. None is from a real vault.

### 1. A local request asks the watcher (`5ef7bbbc`)
- Before: on macOS and Windows, each request not from the app listed the whole vault first. One listing here: 8,158 stats, 150 to 165 ms wall, about 240 ms CPU.
- After: the server writes an empty echo file in `.vaultite/echo.nosync/` and waits up to 500 ms for the watcher to tell of it. The watcher tells in order, so all written before is told. Then no walk: 0 walks, 2 stats per request.
- No echo heard in 500 ms: the walk, as before, and no echo for the next 10 s.
- The app's own 10 s walk stays. It bounds what a dropped watcher event can cost.
- A held write and a write op after the request trust the same word. Before, each walked again.
- Linux is as before: its watcher tells at once, so there was no walk there to remove.
- Test: `node tools/test_vault.ts echo`. It runs both watcher kinds on Linux and the real late one on macOS and Windows. 20 edits on disk, 20 found, at most 1 walk. A vault plugin made, edited and deleted on disk is right at the next request. With the echo folder gone, the walk answers.
- Tried on GitHub's macos-15 and windows-2025 runners: the echo is heard on both. The fallback (keep walking) was not needed.

### 2. `sync: false` on ops (`eccf2258`)
- 19 ops marked: web-viewer tabs, sites, open, close, snapshot, navigate, player, read, screenshot, wait, evaluate, run, login, code; terminal.list; claude-code.chat-list; companion heard, log-sync, worker (only that line in each).
- A marked op: 0 walks, 0 stats, no plugin reload, not held. `npm run check` refuses the mark on an op with a path parameter.
- Not marked, and why: web-viewer act, pdf, download, block, unblock, blocked, style (they touch vault files); share.list (a path parameter); inbox.decisions (reads the index); web-viewer.ask and inbox.hold (held writes: unmarked to keep their lock).

### 3. The thread pool (`a0ddcd90`)
- Why 128 was there: a read iCloud holds keeps its thread. 128 made running out unlikely.
- Now 32. At most 16 read vault files on the main thread, 6 at once; a read held over 250 ms gives its turn back. 12 more in the read workers (3 workers, 4 lanes). So 4 threads are always free: held reads cannot take the whole pool. With 128 they could, at 128 held.
- The variable is set, read by libuv, then deleted. A terminal or agent started by the server has none (before: 128). One set by whoever starts the server is kept.
- CPU of one listing on Linux by pool size: 186 ms at 4, 248 at 16, 241 at 32, 239 at 128. So no CPU gain on Linux. W measured a gain on macOS between 128 and 16; 32 is not measured there.
- Boot (scale 30, 3 boots): 1,400 ms new vault, 1,092 ms API after; 1,844 to 2,012 and 1,009 to 1,037 before. That is noise, not a gain.
- I first shipped 16 with a plain gate of 6. `tools/test_stall.ts` caught it on the try: 7 held reads blocked every other read. Fixed as above; that is why it is 32, not 16.
- Tests: `node tools/test_vault.ts threadpool`, `node tools/test_stall.ts`.

### 4. Vault plugins (`5ea80c88`)
- Before: every agent request read each vault plugin's folder, and every held write did again after it.
- After: only when something they load from changed (a file heard, a setting, an approval), and at least every 5 minutes. Idle agent requests: 0 looks.
- A held write: 1 look on Linux and macOS (2 before). On Windows up to 2, when the watcher tells of the write before it ends.

### 5. Device sync's blobs (`b92900d4`)
- 50 asks about a blob found on disk: 50 `existsSync` before, 0 after. A blob not here is still looked for each time. One found broken is forgotten.
- Test: `node tools/test_vault.ts sync-store`.

### 6. Restart pace (`de785da9`)
- A commit that restarts the server waits, unbuilt, until 15 minutes after the last update's restart. It goes in with what landed meanwhile. The web app alone goes live at once and does not count.
- The time of the last restart is in the updater's state file, so it survives the restart.
- Test: `node tools/test_updatepace.ts` (11 checks; 6 fail without the change).

## Needs a real device
- iCloud Drive leaves `.vaultite/echo.nosync` alone (the name is the documented way; not seen on a device).
- The echo's delay on a real Mac. The runner hears it inside 500 ms; I have no figure in ms.
- FSEvents dropping events under a burst. libuv ignores its drop flags. The 10 s walk bounds it.
- CPU of the 32-thread pool on a Mac.
- The live check: `vau profile --seconds 30`, fewer than 5 `listVault` bursts.

## Proposals for Lucas
1. Pool size. Recommendation: keep 32. Going to 16 needs held reads moved off the pool (a process of their own), which is a bigger change.
2. `vau update` and `vau version HEAD --wait` now wait up to 15 minutes for a commit that restarts. Recommendation: keep it for one release, then add `vau update --now` if landing feels slow. A red-main fix also waits.
3. Marking more ops `sync: false`: terminal get, capture, wait; claude-code chat-read; companion capacity, where. Recommendation: yes, by their owners.
4. After a held write, plugins reload only when the watcher told of a change. An op that writes a plugin folder with raw `fs` is picked up when the watcher tells, not at once. Recommendation: accept.

## Notes for other streams
- W: after landing, run the live check above. If bursts stay near one a second, a client is being heard as untrusted and the echo is failing: `vau errors` and the server log will say.
- J: the 14 web-viewer ops are marked. act, pdf, download, block, unblock, blocked, style and ask are not; ask is a held write.
- P: terminal get, capture, wait and claude-code chat-read read no vault file and could be marked.
- C: I rebased onto your changes in `core/vault.ts` and `core/live.ts` with no code conflict.
- Whoever owns `tools/test/vault/requests.ts`: "owner's machines: an agent's vau --url runs the owner's ops by their CLI names" failed once on ubuntu (403, owner not known), passed on rerun and 5 of 5 times here. My guess, not checked: the stubbed tailnet status expired on a slow shard.
- Main was red for a while on `test_lint` (the vendored Source Serif 4); 34b0ec3b fixed it before my last rebase.
- Try branches I could not delete from a cloud session (403): `try/6f9ffd281b81`, `try/d7bab290c523`, `try/7d966c088b8e`, `try/de785da9ad5d`. About 60 others are left there too.

## Process notes
- I used `git stash` once for a before/after boot run and popped it. The repo's rule is to park in commits.
- No pictures: the stream is server-side.
