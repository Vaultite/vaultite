Not merged: ready to land on pass/C-server

Stream C, server memory and stalls. Branch `pass/C-server`: 11 small commits on origin/main, `npm run verify` ok. Not tried on the three OSes (`--try` pushes a branch; the lander's gate will ask: `core/webbuild.ts` now uses `fs.watch`).
The honest headline: the server's memory is about the same as before, and I could not reproduce the live server's growth here. An hour's soak of main on Linux is flat: 241 MB at the start, 216 MB at the end, 5,455 refreshes, no file handle growth.
What did improve: an idle server wakes 63% less often (231 to 85 times a minute with no window, 308 to 164 with one).
A new or removed file costs the link index 2.5 µs instead of a 21.5 ms rebuild at 13,500 notes.
An answer's bytes are given back 30 s after they were sent: settled external memory 11.4 to 7.8 MB at 3,000 notes, 15.2 to 7.8 MB at 15,000.
Two real bugs from stream M's notes are fixed, each with a test: a watcher closed mid-change still told its listeners; an unloaded vault plugin still counted as loaded.
One change I built, measured and took back out: listing the vault on a thread of its own. It cut the walk's main-thread cost from 245 ms to 4 ms at 13,500 files, but cost 116 MB at 2,750 notes (362 MB against 246 MB over a soak).
The largest stall left is that walk: 245 ms at 13,500 files, about 45 ms at the live vault's size. The fix needs a call from Lucas and a check on the real Mac (proposal 1).
The second largest is the graph plugin: about 72 ms on each `/api/graph` at 13,500 notes, 111 times in 3 minutes (for whoever owns plugins).
Last pass's "two copies of note text" is already gone on main: 7.24 MB of note strings held for 7.16 MB on disk.
Last pass's "long ops hold the vault lock" I did not measure: 192 routes and ops already opt out with `lock: false`.
Needs a real device: everything about memory on macOS (the swap after 41 h), and whether a stat of an iCloud file can block.
New tool: `node tools/perf/servermem.ts` gives RSS, heap, what the RSS is made of and every main-thread stall over 50 ms, on a sandbox vault.

## What I measured first (main at 7cb9e55, Linux VM, 4 cores, sandbox vaults)

| | 2,722 notes | 13,522 notes |
| --- | --- | --- |
| RSS / heap at start | 192 / 21 MB | 206 / 20 MB |
| once indexed | 186 / 44 MB | 227 / 71 MB |
| first load, 3 windows | 213 / 57 MB | 316 / 130 MB |
| after a busy stretch | 258 / 73 MB (1,693 acts) | 467 / 164 MB (1,118 acts) |
| growth over the busy stretch | +8.4 MB RSS, +0.9 MB heap | +8.8 MB RSS, +0.4 MB heap |
| stalls over 50 ms | 2 (worst 218 ms) | 140 (worst 329 ms, 11.2 s of 180 s) |

- Nothing grows without bound here. The heap is level through churn (+0.4 to +0.9 MB). The hour's soak ends lower than it starts. See `soak-rss-before-and-after.png`.
- What the 467 MB at 13,500 notes is made of: about 66 MB of program files, 130 to 190 MB of V8 pages, 80 to 136 MB of malloc, 105 to 138 MB of the rest (thread stacks, 128 pool threads).
- Stalls at 13,500 notes, by what ran: the walk's stats (245 ms each), the graph plugin's `vaultGraph` (`plugins/core/graph/plugin.ts:54`, about 72 ms, 111 times), garbage collection (150 to 200 ms, 14 times), one plugin import at startup (`core/plugins.ts:1125`, 218 to 415 ms).
- Idle wakes a minute (main thread's voluntary switches): 231 with no window, 308 with one. The timers behind them: the web build poll (1 s), the terminal's busy look, the terminal list poll (2 s), two companion timers, one in claude-code.

## Changes on the branch (one line each)

1. `test(perf): servermem...` (2 commits): the measuring tool and its inspector helper. No behaviour change.
2. `perf(server): a new or removed file no longer rebuilds the link index`: 21.5 ms to 2.5 µs per file at 13,522 notes (0.5 ms to 2.2 µs at 292). Pinned by a test that an index changed entry by entry answers as one built whole.
3. `perf(server): the web build's folder is watched, not polled each second`: idle wakes 231 to 110 a minute. It still looks every 10 s, as `fs.watch` can miss a rewrite.
4. `perf(terminal): finding the terminal server asks no thread for a stat` and `...the look at busy terminals runs only while one is busy`: idle wakes 110 to 85 a minute (one window: 192 to 164).
5. `perf(server): an answer's bytes are let go 30 s after they were made`: settled external memory 11.4 to 7.8 MB (3,000 notes), 15.2 to 7.8 MB (15,000).
6. `fix(server): a vault's watcher closed mid-change tells nobody of it`: from M's notes. Test fails without the fix.
7. `fix(plugins): an unloaded vault plugin no longer counts as loaded`: from M's notes. Test added.
8. `docs(changelog)` and `refactor(server): the pass's new code holds the lint ratchet`: no behaviour change.

After, at 2,722 notes: indexed 180 / 43 MB, first load 194 / 56 MB, busy 225 / 69 MB. That is within run-to-run noise of before (about ±20 MB RSS). A 4-minute soak of the branch ends at 215 MB against 226 MB for the same run on main.

## Tried and taken out: the vault listed on a thread of its own

- For: main thread per walk 245 ms to 4 ms at 13,500 files. Under churn the server was busy 36% of the time instead of 63% and did 30% more work (1,118 to about 1,470 acts in 3 minutes).
- Against: over a 20-minute soak at 2,750 notes, RSS averaged 362 MB against 246 MB on main, and stayed there when idle.
- Why: each time the thread is started again, about 3 MB stays behind (61 MB to 260 MB after 60 restarts, not given back 45 s later). Kept alive for good, it costs 35 MB.
- On an 8 GB machine already swapping, I judged that the wrong trade. The code is in `lister-thread-tried.patch` here. See `memory-after-walks.png`.

## Needs a real device

- Memory on macOS. Every number here is Linux and glibc. The live server's 3.6 GB of swap after 41 h did not show in an hour here. Run `node tools/perf/serversoak.ts` and `servermem.ts` on the Mac against a copy of a vault.
- Whether a `stat` of an iCloud file can block (proposal 1 depends on it).
- `fs.watch` on the web build's folder on macOS and Windows (the 10 s look covers a miss, but try it).
- The wakes on the Mac: the counts above are Linux's.

## Proposals for Lucas (recommendation first)

1. The walk's stats, in a row on the main thread. Recommended, after one check on the Mac. At 13,525 files: 201 ms through the thread pool today, 161 ms with plain callbacks, 14 ms in a row. No memory cost. The risk: a stat that blocks on iCloud would stop the server, where today it only slows a walk. Check first that stats of files not downloaded return at once.
2. Graph plugin: keep one link resolver between requests instead of building one per `/api/graph`. About 72 ms each at 13,500 notes. Not my area (a plugin).
3. Vault freshness as one state machine. M found it kept as 5 flags and 4 timers. I left it: it is a restructure with no number behind it yet, and it wants its own job.
4. `MALLOC_ARENA_MAX=2` for a Linux service: 34 MB less RSS at 13,500 notes. No effect on the Mac. Low value for you today.
5. The terminal list poll (2 s) as a push. It is the largest idle timer left that I may not judge alone: it changes how the Tabs panel hears of terminals.

## Notes for other streams

- I (tests): `web/qa/wakeups.mjs` reads 651 wakes a minute when verify runs it beside other QA scripts and passes alone. Its count includes the machine's load. `inboxtabs` ("the last one settled: the sheet closes") failed twice on the first verify after a build and passed on the rerun both times.
- M (structure): taken, the `Live.close` during flush bug and the `Plugin.unload` flag. Left, the freshness state machine (proposal 3).
- S (settings/AI) and whoever owns the companion: two idle timers there, `plugins/core/companion/workers.ts:372` and `knockops.ts:97`. Off limits to me. Also `plugins/core/claude-code/chat.ts:213`.
- Plugins' owner: the graph plugin (proposal 2); the terminal list poll, `plugins/core/terminal/list.ts:226`.
- X (live errors): the server was restarted for 5 missed health checks. At the live vault's size I found no single stall over 218 ms here, so look at swap on the Mac before blaming the code.

## What I did, in short

Measured main on 3,000 and 15,000-note sandbox vaults, cut idle wakes by 63%, made link index changes per file, released answer bytes, fixed two bugs from M's notes, and built then removed a lister thread that cost more memory than it was worth.
Files changed: `core/app.ts`, `core/files.ts`, `core/links.ts`, `core/live.ts`, `core/plugins.ts`, `core/vault.ts`, `core/webbuild.ts`, `plugins/core/terminal/backend.ts`, `plugins/core/terminal/terms.ts`, `tools/perf/servermem.ts`, `tools/perf/inspector.ts`, four test files, `CHANGELOG.md`.
Where: branch `pass/C-server` on origin, not merged. This report and the pictures: branch `pass/C-media`, folder `media/`.
