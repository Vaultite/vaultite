Not merged: ready to land on pass/G2-graph

Stream G2, the graph's link resolver. Branch `pass/G2-graph`: 9 small commits on origin/main (34b0ec3), each droppable.
`npm run verify`: build, check, budget and every vault test pass. One QA check fails, and fails the same on main's own code in this VM: `bases`, "map: a pin per place" (0 pins). Not tried on the three OSes (`--try` pushes a branch; the lander's gate will ask).
Graph after a new note: 42 ms to 3.7 ms at 13,523 notes, 7.7 ms to 0.9 ms at 2,723.
Graph after a removed note: 41 ms to 5.2 ms. After a renamed note: 41 ms to 9.1 ms. After an edit: 3.5 ms before and after.
A database view (`/api/query`) after any change: 45 ms to 9 ms at 13,523 notes, 10.9 ms to 4.5 ms at 2,723.
Search after any change: 27 ms to 12 ms at 13,523 notes, 5.4 ms to 3.4 ms at 2,723.
Links panel after an edit: 6.0 ms to 2.7 ms at 13,523 notes (the vault's link index no longer keys every note again).
The graph keeps no resolver of its own now: it resolves through the vault's index (stream C's), so the server holds one. Its kept memory: 15.8 MB to 13.7 MB at 13,523 notes.
What it costs: the graph's first build after a start is about 10% slower (about 430 ms to 490 ms at 13,523 notes, noisy), once.
Pinned first by tests: the kept graph equals one a vault read anew makes after 13 steps (renames, new and removed files, aliases, an archive, a folder rename); query and search each follow edits, new, renamed and removed files.
The graph view draws the same: before and after screenshots are identical byte for byte, wide and phone.
Nothing else over 20 ms in the plugins' read routes at 13,523 notes; the list is below.
New tool: `node tools/perf/routes.ts [--scale 50]` times each read route after each kind of change, in-process, with `--compare`.
One proposal for Lucas, three notes for other streams (C, I, P).

## How I measured

- `node tools/perf/routes.ts --scale 10|50 --out/--compare`: a made-up vault (`tools/perf/vault.ts`: 2,723 and 13,523 notes), the app in-process, each route's answer timed with the vault already in sync. Median of 9 runs (3,000) and 7 runs (13,500). Linux VM, 4 cores.
- Before is origin/main at 00fffac (with stream C landed). After is the branch. Full tables: `routes-3000-notes-main-vs-branch.txt`, `routes-13500-notes-main-vs-branch.txt` (and the JSON beside them).
- Stream C saw 72 ms for the graph on a loaded server. Alone, in-process, the same rebuild is 42 to 50 ms.
- Run-to-run noise is about 1 ms at 13,500 notes, 0.3 ms at 3,000.

## The numbers (ms, main > branch)

At 13,523 notes:

| route | nothing changed | text edited | link added | new note | note removed | note renamed |
| --- | --- | --- | --- | --- | --- | --- |
| graph | 0.35 > 0.35 | 3.51 > 3.59 | 3.26 > 4.58 | 42.09 > 3.67 | 41.44 > 5.17 | 41.35 > 9.13 |
| graph, local | 1.73 > 1.51 | 4.17 > 4.55 | 3.6 > 4.78 | 46.68 > 4.8 | 43.73 > 5.62 | 40.98 > 7.56 |
| graph/match | 0.09 > 0.11 | 10.98 > 10.77 | 9.95 > 11.08 | 46.68 > 11.75 | 48.87 > 12.22 | 49.55 > 13.32 |
| links panel | 0.2 > 0.23 | 6.03 > 2.7 | 4.36 > 2.46 | 4.03 > 2.63 | 2.02 > 1.23 | 6.16 > 4.73 |
| search | 0.54 > 0.56 | 28.18 > 13.1 | 26.95 > 13.72 | 25.04 > 12.81 | 26.15 > 10.98 | 27.52 > 10.58 |
| query | 0.25 > 0.33 | 44.49 > 8.72 | 46.36 > 10.35 | 42.53 > 10.29 | 45.61 > 8.05 | 48.17 > 11.91 |

At 2,723 notes:

| route | nothing changed | text edited | link added | new note | note removed | note renamed |
| --- | --- | --- | --- | --- | --- | --- |
| graph | 0.13 > 0.17 | 1 > 1.38 | 0.88 > 1.02 | 7.68 > 0.94 | 7.99 > 1.21 | 6.84 > 1.59 |
| graph, local | 0.42 > 0.49 | 0.92 > 1.49 | 1.12 > 1.35 | 7.78 > 1.4 | 7.53 > 1.55 | 6.99 > 1.7 |
| graph/match | 0.1 > 0.1 | 2.14 > 2.59 | 2.04 > 3.1 | 8.57 > 2.39 | 7.92 > 2.27 | 7.7 > 3.12 |
| links panel | 0.2 > 0.2 | 1.21 > 0.78 | 1.19 > 0.77 | 1.08 > 0.83 | 0.42 > 0.43 | 1.07 > 1.13 |
| search | 0.43 > 0.44 | 5.42 > 3.41 | 5.55 > 3.22 | 4.93 > 2.53 | 4.88 > 2.36 | 4.85 > 2.6 |
| query | 0.26 > 0.23 | 10.93 > 4.5 | 10.51 > 4.15 | 9.11 > 3.21 | 9.35 > 3.58 | 10.57 > 4.02 |

- One honest loss: the graph after an edit at 2,723 notes, 1.0 ms to 1.4 ms (0.9 to 1.5 for the local graph). At 13,523 it is level. The graph now also keeps, per file, the names its links look up.

## Changes on the branch (one line each)

1. `test(perf): routes times each read route after a change to the vault`: the measuring tool. No behaviour change.
2. `test(graph): the kept graph is pinned to one a vault read anew makes`: the pin, passing on the old code. One kept graph per vault (it was the last vault asked) so the test can ask a fresh vault. The old "from scratch" check forced a rebuild by adding a file, which no longer rebuilds: it now compares with a fresh vault too.
3. `perf(graph): a new, renamed or removed file redoes only its links`: 42 ms to 3.7 ms (new), 41 to 5.2 (removed), 41 to 9.1 (renamed) at 13,523 notes; 7.7 to 0.9, 8.0 to 1.2, 6.8 to 1.6 at 2,723. Kept memory 15.8 to 13.7 MB.
4. `test(query)...` then `perf(query): a query after a change no longer indexes every link`: 45 ms to 9 ms at 13,523 notes, 10.9 to 4.5 at 2,723.
5. `test(search)...` then `perf(search): a search after a change reads only the files that changed`: 27 ms to 12 ms at 13,523 notes, 5.4 to 3.4 at 2,723.
6. `perf(server): the link index's check skips notes that didn't change`: graph after an edit 6 to 7.7 ms without it, 3.6 ms with it (main: 3.5); links panel after an edit 6.0 to 2.7 ms.
7. `docs(changelog)`: one line under Unreleased.

## How the graph change works

- Before: any file that came, went or changed names made the graph build a resolver over every file (about 25 ms), resolve every link again (7 ms) and build every edge again (5 ms).
- Now the graph asks the vault's own link index (`vault.resolveLink`, per file since stream C). It builds none.
- Each kept file remembers the names its links look up. When a file comes, goes or changes names, only the files with a link under one of that file's names are resolved again. `core/links.ts` has the two helpers (`linkFileNames`, `linkTargetNames`), beside the resolver they mirror.
- Edges are kept by path, not by a file's place in the list, so one file more or less redraws its own edges only.
- If an update throws, the kept graph is dropped and the next request builds it whole.

## One behaviour to know about

- For two files that link to each other, which end the edge calls `from` was whichever file the vault listed first: that changed with the order files were made in, and with a restart. It is now the first by path, always. Both ends are drawn the same (`both: true`), so nothing looks different. The same goes for the order of an edge's `types`.

## The rest of the routes (not changed, all under 20 ms at 13,523 notes)

| route | worst after a change, 13,523 notes | at 2,723 |
| --- | --- | --- |
| graph/match (2 queries; the search over the nodes) | 13.3 ms | 3.1 ms |
| tags | 3.7 ms | 1.0 ms |
| files | 2.9 ms | 0.7 ms |
| properties | 2.9 ms | 0.6 ms |
| notes | 2.2 ms | 0.8 ms |
| backlinks/unlinked (the same note asked again) | 1.9 ms | 0.5 ms |
| logs | 1.5 ms | 0.5 ms |
| people | 0.4 ms | 0.2 ms |
| daily-notes/month | 0.4 ms | 0.2 ms |
| calendar | 0.2 ms | 0.1 ms |

- Not measured: `backlinks/unlinked` asked for a different note each time (it keeps mentions for one note, so another note reads every body again); `backlinks/web`; `properties?key=`; the People map (it is a block, drawn from `people`, 0.4 ms). The sandbox vault has few attachments, so the graph's pass over other files is untested at size.
- What is left in query (9 ms) and search (12 ms) is the work itself: 13,523 records filtered and sorted, and the names joined for the name match.

## Needs a real device

- Nothing here is drawn differently, so nothing needs eyes. The numbers are a Linux VM's: on the Mac, `node tools/perf/routes.ts --scale 10 --compare <main's json>` gives the real ones.
- The pin test renames files and a folder on disk: it has not run on Windows or macOS. `npm run verify -- --try` before landing.

## Proposal for Lucas (recommendation first)

1. The vault tells what changed, instead of each index looking. Recommended, as its own job. Every index kept between requests (the graph, the Links panel's, the vault's link index, search's order) still walks all notes on each change to find the few that differ: about 1 ms each at 13,523 notes, 3.6 ms of the graph's time after an edit. A list of changed paths kept by `Vault` per version would make each cost only what changed. It touches `core/vault.ts`, so it is the server stream's. No picture: nothing is drawn.

## Notes for other streams

- C (server): I changed two things in your area, each its own commit, to drop if you disagree. `core/vault.ts` `linksNow` skips notes whose Entry it has seen (a WeakSet): it built `linkKey` for all 13,523 notes on every version. `core/filesearch.ts` keeps each note's candidate. Also: `core/files.ts`' link index has its own `linkName`/`nameOf` for the same question `linkTargetNames`/`linkFileNames` now answer in `core/links.ts`; it misses a relative link's resolved name and an alias with a slash. I left it.
- I (tests): `share` (3 checks: "a guest's @name line isn't an ask...", two Provenance ones) and `cotype` (2 checks on a guest's lines) failed once each inside verify's parallel run and pass alone, on main too. `inboxtabs` ("the last one settled: the sheet closes") failed in 3 of 4 verify runs and passes alone, as C saw. `bases` "map: a pin per place" fails every time in this cloud VM, on main too (0 pins).
- P (official plugins): a plugin that reads links from a file type (`links:<ext>`) is asked once per extension per request now, not once per file. No change for the plugin.
- O (dead exports): `vaultGraph` is exported from `plugins/core/graph/plugin.ts` for its test only.

## What I did, in short

Measured every read route after each kind of vault change at 3,000 and 13,500 notes, pinned the graph, query and search with tests, then made each redo only what a change touches.
Files changed: `plugins/core/graph/graph.ts`, `plugins/core/graph/plugin.ts`, `plugins/core/query/plugin.ts`, `plugins/core/query/query.ts`, `core/links.ts`, `core/plugins.ts`, `core/filesearch.ts`, `core/vault.ts`, `core/docs/plugin-api-names.md`, `tools/perf/routes.ts`, three test files, `CHANGELOG.md`.
Where: branch `pass/G2-graph` on origin (f5c5ca2), not merged. This report and the pictures: branch `pass/G2-media`, folder `media/`.
