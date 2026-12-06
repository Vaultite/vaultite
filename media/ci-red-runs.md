# Red runs on main, Vaultite/vaultite: 2026-11-25 15:11 to 2026-12-05 23:29 UTC

Sources: all.json (143 runs), 8 older CI/Windows push runs fetched so the totals cover 80 runs, all 53 nightly CI runs (10-12 to 12-05), job logs for every failed or cancelled job (none returned 410; 9 cancelled macOS jobs have no log, 404, because no runner ever picked them up).
Times are UTC created_at. "Green" means the next green run of the same workflow, or the end of the green re-run attempt.

**History rewrite.** Main was force-pushed between 12-03 01:52 and 15:17. The runs for dfcfd3a3b, c03ceb5a7, 745afb032, 16e09c3d1, b061874b9, 24de22403, c1338726b and 6dac1a857 name commits that are no longer on main. Main now has b300634f, 9cb8f2ad, ad2c4b60, 78688641, 810656f7, e0de77a0, 879b7968 and 801b23a6 in their place, plus 7ddda468 ("socket flood test no longer races…"), which never had a run of its own.

## 1. Red push runs (CI, Windows, Transfer, Nix; the one Android push run was green)

Classes: APP = the commit broke something real or went over a budget or ceiling. TEST = a flaky or timing-dependent test. INFRA = runner trouble, network, or a run dropped from the queue.

### CI + Windows

| # | first red → green | commit(s) | wf / job / OS | failing suite: FAIL line (shortened) | class | green again by |
|---|---|---|---|---|---|---|
| S0 | 11-25 15:11 → 15:34 (0.38 h) | af7ef8994 fix(companion): do it takes no ask's words | CI test(windows,vault) | helper: `⌃⌥ outside the app (right ⌥, a moment, then ⌃): the companion listens at the pointer null`; `helper draw: ran to its end -> {"status":1}` | APP (helperkeys.ts used `Date.now()` instead of the event's time; a slow runner exposed it) | 71bd42668 fix(companion): control after option talks on a busy mac too (electron/helperkeys.ts + tools/test/helperdraw.ts) |
| S1 | 11-25 17:32 → 18:12 (0.68 h) | 2e5a2503d fix(terminal): a terminal shows the agent… | Windows arm64 | test_vt: `termd's screen … answered at once -> [..,1447.6,..]` (limit 250 ms); test_hang: `… naming the function it was in` | TEST | next push 61b44afa8 (no fix) |
| S2 | 11-25 18:12 → 18:28 (0.26 h) | 61b44afa8 feat(chat): coding threads get worktrees | CI test(windows,vault) | companion-chat: `interrupt stops its turn -> {"stopped":false}` + `after Esc, its next message says it was stopped`. The macOS vault and rest jobs were cancelled after 15 min with no runner | TEST (+INFRA) | f1c2f7cf7 (does not touch companion-chat) |
| S3 | 11-25 18:33 → 21:19 (2.77 h, no green in between: the d015 re-run went green at 20:02:59, but c9fb's run had started at 20:02:47) | 4c7963248 feat(passwords)… | CI win vault | delegate: `a silent terminal child's end is read when it goes quiet… -> {"reads":7,"early":0}` | TEST | — |
| | | d8a652841 test(qa): companion scripts tap… | CI macOS vault; ubuntu vault | jobs-e2e: `threw -> ENOTEMPTY, Directory not empty …/Projects/vaultite`; recap: `an edit that arrived on disk is yours` | TEST | recap: fixed by c9fb8160b (tools/test/vault/recap.ts, +1 line) |
| | | 50349865f fix(companion): a newer knock… | CI macOS vault | claude-chat: `chat send: pictures refused… -> [["over 5 MB",500,"Maximum call stack size exceeded"]]` | APP (latent stack overflow on macOS; seen again in the 12-05 nightly) | not fixed |
| | | 47fa22c34 feat(chat): thread Preview pane… | CI win rest | test_vt ×2 (1285.7 ms > 250; lag 260.2 ms > 100); passwords-process: `passwords lock: each use gives it its whole time again` | TEST | — |
| | | d015784cf feat(agents): sessions sidebar… | CI ubuntu vault; macOS vault | cotype: `…clashing version is kept in its history -> [{t:…1796},{t:…2223}]`; jobs: `job-stop by an agent… told to merge -> {"state":"working"}` | TEST | re-run attempt 2 (green 20:02:59) |
| | | 2b34949b4 | CI | run dropped from the queue (no jobs) | INFRA | — |
| | | c9fb8160b test(server): recap's disk edit… | CI macOS rest | cancelled after 15:00 with no runner | INFRA | — |
| | | f9325fa42 feat(viewer): pictures… zoom and pan | CI rest ×3 (Linux, macOS, Windows) | perf/startup `FAIL webEagerJsKB: 3059 (limit 3049)`; plus test_vt ×2 on 3 OSes; test_slowmove macOS `worstMs 2384` (limit 2000); win vault inbox `report: the turn ending after it…` | APP (budget) | see next row |
| | | 705be72de, 6536aa343, 221b2e064, 28c4174c1, 2113d77c0 | CI rest ×3 + Windows arm64 (705b–28c4, 4 runs) | `webEagerJsKB: 3059`, then `3062` (221b), then `3053` (28c4, 2113). test_vt on every OS until 28c4174c1. test_hang on arm64 (28c4) | APP (budget) + TEST (termd) | termd: 28c4174c1 test(terminal): timing checks no longer fail on a busy machine (test only). Budget: 0d470f39 perf(web): confirm dialogs load after… (pushed with 28c4174c1: 3062→3053), then 8feb0d737 feat(vaults) (its own runs were dropped from the queue; the first green run, 90273afe6, is a CI-only change, so 8feb is inferred) |
| | | Windows W1 inside S3: 705be72de → 90273afe6, 20:25 → 21:19 (0.90 h) | | | | |
| S4 | 11-25 21:26 → 21:35 (0.14 h) | 26c4f335e fix(plugins): one new-file entry for bases | CI macOS rest | test_stall: `a test's server ends when its test exits -> ["21234","false"]` (not up within 200×100 ms) | TEST | aa9c29526 (does not touch tools/) |
| S5 | 11-27 20:08 → 12-01 22:35 (98.45 h, no pushes in between) | 829615e28 fix(browser): agents' polling steps… | CI macOS rest | test_stall: `state: answers while a file is still being read -> [0,70511]` + 2 that follow from it | TEST | 187457860, green only on attempt 4: attempts 1–3 each lost the macOS vault job (cancelled after 15:00, no runner) = INFRA |
| S6 | 12-02 23:18 → 23:50 (0.53 h) | 24de22403 perf(web): launch budget holds… (raises webEagerJsKB to 3053) | CI macOS vault+rest | cancelled after 15:00, no runner | INFRA | — |
| | | c1338726b feat(tabs): organize tabs into groups | CI ubuntu rest | test_compilefill: `…none stripped or compiled again -> {"stripped":24,"compiled":24}` (needs >30) | TEST | re-run attempt 2 (23:50) |
| (b061874b9 12-02 23:10) | — | fix(browser): pages opened from links… | CI + Windows | cancelled mid-run at 23:18, the minute 24de was pushed. Main runs have cancel-in-progress false, so it was cancelled by hand or by the API: which one could not be determined | INFRA | — |
| S7 | 12-03 01:52 → 15:17 (13.43 h) | 6dac1a857 build(deps): bump cross-spawn and uuid | CI macOS vault; ubuntu vault | jobs: `job-stop by an agent… told to merge` (2nd time). Ubuntu vault hit its 45-min timeout in `npx playwright-core install --with-deps` | TEST + INFRA | 801b23a6a (the rewritten main; no change to tools/test/vault/jobs.ts) |
| S8 | 12-03 15:17 → 12-05 22:58 (Windows 55.67 h; CI 17:15 → 22:58, 53.71 h) | 801b23a6a build(deps)… | Windows arm64 | test_slowmove `worstMs 2124` (<2000 needed); vault live ×3 `live: on its own, without a walk -> 1` | TEST | — |
| | | 3de93aad3 fix(tabs): split tab place rows… | CI win vault (+macOS rest: no runner); Windows arm64 | inbox `report: the turn ending after it leaves the report's thread` (2nd time); test_slowmove `worstMs 2269` | TEST (+INFRA) | 90fc5c4be (touches only web/, CHANGELOG) |
| S9 | 12-05 23:19 → still red | 7cb9e553b feat(companion): vaulty's pixel face… | CI rest ×3 + Windows arm64 | perf/startup `webEagerJsKB: 3061 (limit 3053)`, `webEagerCssKB: 353 (limit 352)`, `webEagerFiles: 47 (limit 46)` | APP (budget) | still red |

Dropped from the queue (cancelled, no jobs; INFRA, not counted red): Windows on 50349865f, c9fb8160b, 2113d77c0, 8feb0d737, 62570eb8c, 26c4f335e and bb2a22a3; CI on 2b34949b4, 8feb0d737, 62570eb8c and bb2a22a3. Windows f9325fa42: arm64 was cancelled during `npm test` at 20:25, the minute 705b was pushed; why could not be determined.

### Transfer (ceilings in tools/perf/transfer.json, unchanged since 11-13; values are the head's medians from the job log)

In the same runs, base (main's previous commit) measured phone-cold serial 6 in 11 of 16 failing runs and today requests 30 in 7 of 9. Main itself sits over those two ceilings, so they are measurement noise.

| streak | runs | over | class | green by |
|---|---|---|---|---|
| T1 11-25 18:12 → 20:25 (2.21 h) | 61b44afa8, f1c2f7cf7, 4c7963248, d8a652841, 50349865f, 47fa22c34, d015784cf, 2b34949b4, c9fb8160b (9) | `today requests 30>29` (all 9), `phone-cold serial 6>5` (5) | TEST | 705be72de (no fix) |
| | f9325fa42 | `update wire 895.6 KB > 700 KB` | APP (the cost of a deploy after a big chunk change) | 705be72de |
| T2 11-25 20:27 → 21:05 (0.62 h) | 6536aa343; 221b2e064 | phone-cold serial 6>5; 221b also `update wire 821.2 KB > 700` | TEST; APP | 28c4174c1 |
| T3 11-25 21:35 → 11-26 03:22 (5.79 h) | aa9c29526 | phone-cold serial 6>5 | TEST | 1a506e4e1 |
| T4 12-01 21:40 → 22:05 (0.42 h) | 187457860 | phone-cold serial 6>5 | TEST | re-run attempt 2 |
| T5 12-02 23:10 → 23:18 (0.12 h) | b061874b9 | phone-cold serial 6>5 | TEST | 24de22403 |
| T6 12-02 23:27 → 12-03 01:52 (2.42 h) | c1338726b | phone-cold serial 6>5, `update serial 7>6` | TEST (update serial was 5–6 in the other runs; likely timing) | 6dac1a857 |

### Nix

| N1 12-02 15:21 → still red (80.1 h so far) | dfcfd3a3b build(deps): bump tar, hono…; then 6dac1a857, 801b23a6a, and the nightlies on 12-03, 12-04 and 12-05 | `error: hash mismatch … npm-deps.drv: specified sha256-tcqzjIw4… got sha256-31nq+H…` (dfcf), then `got sha256-4ktq6YVf…` | APP (deps bumped, flake.nix npmDepsHash not updated) | still red |
|---|---|---|---|---|

## 2. Nightly (schedule) runs

CI nightly: red on 51 of 53 nights from 10-12 to 12-05. The only green nights were **10-21 and 10-24**. It has been red on all 41 nights since 10-25 (no run on 11-04). The `qa` job failed on every red night since 10-22. QA failing scripts per night, from x/351 (`338/351 runs passed`): 12-05 13, 12-04 14, 12-03 11, 12-01 11, 11-30 13, 11-29 8, 11-28 8, 11-27 8, 11-26 11, 11-25 8. The fewest was 11-21: 1 of 343 (sharedpages). On 11-06 QA stopped before running: a stale-selector check, `filepanels.mjs: [data-sidebar]: not in web/src…`.

Script × night (X = failed), last 10 nights:

| script | 11-25 | 26 | 27 | 28 | 29 | 30 | 12-01 | 03 | 04 | 05 | streak since |
|---|---|---|---|---|---|---|---|---|---|---|---|
| interact | X | X | X | X | X | X | X | X | X | X | 11-25 (also 11-18) |
| passkeyframes | X | X | X | X | X | X | X | X | X | X | 11-25 |
| phonelauncher | X | X | X | X | X | X | X | X | X | X | 11-23 |
| filemenu | . | X | X | X | X | X | X | X | X | X | 11-26 |
| markdown | . | X | X | X | X | X | X | X | X | X | 11-26 |
| pluginsettings | . | X | X | X | X | X | X | X | X | X | 11-26 |
| provenance | . | X | X | X | X | X | X | X | X | X | 11-26 |
| graph | . | X | X | . | . | X | X | . | X | X | 10 nights since 11-19 |
| agentlogins | . | . | . | . | . | . | . | X | . | X | |
| bundle-choices | . | X | . | . | . | . | . | . | . | X | also 11-17 |
| containers | . | . | . | X | . | . | . | . | X | . | |
| inboxtabs | . | . | . | . | . | X | . | . | X | . | |
| pageorder | . | . | . | . | . | . | . | X | X | . | |
| screencursor | . | . | . | . | X | . | X | . | . | . | |
| tabdrag | . | . | . | . | . | . | . | . | X | X | |
| tabgroups | . | . | . | . | . | . | . | . | X | X | |
| once each | companion, companion-phone, companion-presence, companion-stream, terminal (11-25); passwordspage, webplayer (11-26); doit, editorperf (timed out after 8 min), inbox, reopentab (11-30); finderquery, termfade (12-01); tabcards, webviewer (12-03); platform (12-04); phoneresume (12-05) |

Failing step, for scripts failing on 2 or more nights (the same step every night unless noted):
- interact: `Move current tab to workspace 3: gone from here, there in 3`. The tab stays: got `[["Two"],{layout…}]`.
- passkeyframes: `a frame of the page's own site: its passkey request reaches the app`, and `a frame of another site the page allows: reaches the app too`.
- phonelauncher: timeout `locator.click: waiting for getByRole('button', { name: 'More for Talk' })` (30 s).
- filemenu: `New note ▸: a note, then the other kinds of file, by what they make`, got `["Note","Canvas","Base"]`.
- markdown: `reading: the mermaid diagram is drawn` + `live: leaving it draws it again`. Strict-mode violation: `.cm-block-mermaid svg` resolves to 2 elements (the diagram plus a button icon).
- pluginsettings: `form: grouped under headings, in the manifest's order`.
- provenance: `files 390: an image's label is in the line above its name`.
- graph: timeout `waiting for locator('[data-graph-canvas=view] canvas') to be visible` (15 s), every failing night since 11-19.
- agentlogins: `on the page asking for a code (its submit starting late): the app fills the one-time code, submits and waits for it`.
- bundle-choices: `Update: replaced, at the new commit`.
- containers: `… no container signed in to it: it asks where to sign in, every container and none`.
- inboxtabs: `the last one settled: the sheet closes`.
- pageorder: `2: its tab picked again, they show under the raised window`.
- screencursor: `a new target mid-flight bends the path: no jump between frames`, got `{"max":119.96}`.
- tabdrag: `the panel: held on a tab's middle, it lights, then opens, the rows holding still`, got `{"lit":[]}`.
- tabgroups: `in the panel too: dragged over a group's last row, the rows make way…`, got `{"moved":false,"rail":false}`. On 11-14 to 11-16 it was another step.

Nightly test jobs (beyond QA), last 10 nights:
- 11-27, ubuntu vault, 1a506e4e1: graph ×4 (`every Markdown file is a node -> 200`, `threw -> TypeError …'degree'`) and canvas `keeps the file's indent (tabs)`. The same commit passed the vault on push (11-26) and the night before. Cause not determined (environment- or date-dependent).
- 12-01, macOS vault: jobs-e2e `companion timings: a job's time to its card and its first step` (cards 3108–3170 ms, the expected job missing); macOS rest: test_stall `a test's server ends when its test exits -> ["22978","false"]`.
- 12-04, ubuntu vault: code-threads `threads: once merged and clean, its worktree, branch and checkpoints go -> [200,{"threads":{}}]`.
- 12-05, macOS vault: claude-chat `Maximum call stack size exceeded` (as on 50349865f).
- Nights before 11-25 also had test-job failures on 15 nights (10-12 to 10-19, 10-27 to 10-31, 11-05, 11-09, 11-17 to 11-19, 11-23, 11-24). Their causes were not analyzed.

Nix nightly: green 11-26 to 12-01 (6 nights; the workflow was added 11-25), red 12-03, 12-04 and 12-05 with the npmDepsHash mismatch (got `sha256-4ktq6YVf…`).

## 3. Flaky tests, ranked (each failed, then passed on a re-run or a later commit with no fix touching it)

| # | test | file | seen | OS | measured (limit) |
|---|---|---|---|---|---|
| 1 | termd's screen takes output in batches, but a question… answered at once | tools/test_vt.ts | 18 jobs, 6 commits (11-25) | all four: macOS, Linux, Windows x64, Windows arm64 | 408.8–2595.7 ms (limit `WRITE_EVERY` = 250 ms). Fixed (test-only) by 28c4174c1 |
| 2 | termd decodes a big PNG in a thread of its own | tools/test_vt.ts | 12 jobs | macOS, Windows, arm64 | lag 112.2–391.3 ms (limit 100). Fixed by 28c4174c1 (now counts CPU, not lag) |
| 3 | the server answers /api all through the move… (6000 ms) | tools/test_slowmove.ts | 3 | macOS, arm64 ×2 | worstMs 2384 / 2269 / 2124 (limit 6000/3 = 2000) |
| 4 | report: the turn ending after it leaves the report's thread as it is | tools/test/vault/inbox.ts | 2 | Windows | event left `state:"open"` |
| 5 | job-stop by an agent of a job at work, told to merge… | tools/test/vault/jobs.ts | 2 | macOS | `{"state":"working","land":false}` |
| 6 | a test's server ends when its test exits | tools/test_stall.ts | 2 | macOS | server not up in 20 s (`["21234","false"]`, `["22978","false"]`) |
| 7 | … naming the function it was in (watchdog report) | tools/test_hang.ts | 2 | Windows arm64 | main thread stalled 2 s; report check failed |
| 8 | chat send: pictures refused… (over 5 MB) | tools/test/vault/claude-chat.ts | 2 | macOS | 500 `Maximum call stack size exceeded` (an app bug that shows intermittently) |
| 9 | state: answers while a file is still being read | tools/test_stall.ts | 1 | macOS | `[0,70511]`: no answer within 70.5 s |
| 10 | ...and answers for every module the first window loads | tools/test_compilefill.ts | 1 (re-run green) | Linux | stripped 24 (needs >30) |
| 11 | cotype: ...clashing version is kept in its history | tools/test/vault/cotype.ts | 1 (re-run green) | Linux | 2 versions, 427 ms apart, neither from disk |
| 12 | companion chat: interrupt stops its turn | tools/test/vault/companion-chat.ts | 1 | Windows | `stopped:false` (interrupt sent `sleep(100)` after "thinking") |
| 13 | delegate: a silent terminal child's end is read when it goes quiet | tools/test/vault/delegate.ts | 1 | Windows | reads 7, early 0 (waits with fixed 1500 ms / 20–40 s timeouts) |
| 14 | live: on its own, without a walk (+2) | tools/test/vault/live.ts | 1 | arm64 | walks 1 (expected 0) |
| 15 | passwords lock: each use gives it its whole time again | tools/test/web/passwords-process.ts | 1 | Windows | `sleep(120)`, then expects still open |
| 16 | jobs-e2e: threw ENOTEMPTY | tools/test/vault/jobs-e2e.ts | 1 | macOS | cleanup race on `…/Projects/vaultite` |
| 17 | recap: an edit that arrived on disk is yours | tools/test/vault/recap.ts | 1 | Linux | fixed by c9fb8160b (test) |
| 18 | companion timings: a job's time to its card | tools/test/vault/jobs-e2e.ts | 1 (nightly) | macOS | cards 3108–3170 ms, expected job absent |
| 19 | threads: once merged and clean, its worktree… go | tools/test/vault/code-threads.ts | 1 (nightly) | Linux | `{"threads":{}}` |
| — | Transfer `phone-cold serial` (ceiling 5) / `today requests` (29) | tools/perf/transfer.json via transfer_report.ts | 11 / 9 runs | Linux | 6 / 30; base measured the same in 11/16 and 7/9 runs; re-run green once (187457860) |
| — | macOS runner never assigned (job cancelled at exactly 15:00 queued) | — | 9 jobs, 6 runs | macOS | INFRA, not a test |

## 4. Totals

- Last 80 push-triggered CI+Windows runs on main (11-25 14:50 to 12-05 23:19): **27 red** (19 CI, 8 Windows).
  - **APP 14**: 12 are perf/startup budget runs (f9325fa42 through 2113d77c0, 7cb9e553b), plus af7ef8994 (helperkeys) and 50349865f (stack overflow). Counting 50349865f as TEST instead: APP 13 / TEST 12.
  - **TEST 11**.
  - **INFRA 2**: c9fb8160b and 24de22403, both no macOS runner.
  - Not counted red: 14 runs cancelled or dropped (INFRA), and 3 runs that went green only on re-run: d015784cf (TEST), c1338726b (TEST), 187457860 (INFRA, 3 attempts lost to no macOS runner).
- Hours main was red, 11-25 15:11 to 12-05 23:29 (248.3 h window):
  - CI: 169.8 h.
  - Windows: 57.4 h.
  - **CI or Windows: 172.5 h (69%)**. Of that, 98.5 h (S5, 11-27 to 12-01) and about 54 h (S8, 12-03 to 12-05) are stretches with no push at all, each started by one TEST failure.
  - Transfer: 11.6 h. Nix: 80.1 h and counting.
  - Any of CI, Windows, Transfer or Nix: 188.7 h.

Not determined: who or what cancelled the in-progress runs on b061874b9 and f9325fa42 (Windows arm64); which commit lowered webEagerJsKB below 3049 (8feb0d737 inferred, its runs never ran); the causes of nightly test-job failures before 11-25; the 11-27 graph/canvas nightly failure.
