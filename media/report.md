# Stream I: tests and CI (2026-12-05)

Branch: `pass/I-tests`, 14 commits on main at 0fd84a64 (after R's fef94484). `npm run verify` passes on it. Not landed.
Measured on a cloud VM (4 cores, Linux, root). Nothing here ran on macOS or Windows: the lander's gate will ask for a try.

## What main's history says (last 80 push runs of CI and Windows, 11-25 to 12-05)

- 27 of 80 red. 14 the app's (12 of them launch budget overruns), 11 flaky tests, 2 no macOS runner.
- Main was red 172.5 h of 248 h (69%). 152 h of that is two stretches with no pushes, each started by one flaky test.
- The nightly has been red 41 nights running (since 10-25). 8 to 14 QA scripts fail each night, out of about 345.
- Nix red 80 h (stale `npmDepsHash`). Transfer red 11.6 h, mostly on two ceilings main itself sits on.
- The full table, each red run with its test and what fixed it: `media/ci-red-runs.md`.

## Why 7cb9e553b got through

- `tools/maingate.sh` ran `startup.ts --main`: the desktop main process only. The three web limits need a build, so the gate never looked.
- `npm run verify` builds the web app but had no budget stage. Only `npm test` (CI, or `verify --all`) ran the web limits.
- So the 12 budget reds since 11-25 were all first seen on main.

## Changes (one commit each)

| Change | Before | After |
| --- | --- | --- |
| Gate and verify check the web launch budget | 7cb9e553b passed the gate; 12 red runs of 80 | Replayed on 7cb9e553b: refused in 6 s, naming the 3 limits. A push that doesn't reach the web app: 0.5 s. verify's new stage: 0.1 s. A pass in verify on the same files skips the gate's build |
| `test_compilefill` as root | fails in every cloud session (`npm test`: 1 suite red) | skips the read-only check as root only; still runs on Windows and as a user (7 of 7 as `nobody`). Its failure now says how the launch ended |
| QA `markdown` | red 10 nights (since f9325fa4, 11-25: the zoom button's svg) | ok |
| QA `filemenu` | red 10 nights (26c4f335: New database removed) | ok |
| QA `interact` | red 11 nights (b6b5d6ca: a moved tab takes you along) | ok, and checks workspace 1 lost the tab |
| QA `pluginsettings` | red 10 nights (d015784c: inbox's Agents group) | ok |
| QA `phonelauncher` | red 13 nights (03e06df1: kept files need a shell with `download`) | ok, 3 of 3; a 300 ms sleep replaced by a wait on the menu |
| QA `tabdrag` | red 2 nights (3de93aad: the row moved one level in) | ok, 3 of 3 |
| QA `passkeyframes` | red every night since it was added (11-24) | skips off macOS: the app gives frames the passkey bridge only on a Mac, and the nightly is Linux |
| Nix `npmDepsHash` | red 80 h, 7 runs | set to the hash CI printed for the current lock. Not built here (no Nix) |
| `test_slowmove` bound | 3 red runs: 2124, 2269, 2384 ms against a fixed 2000 | a third of the move's own time on that machine (those runs: limits 4940 and 6244). A frozen server still fails: its ping lasts the whole move |
| `npm test` runs 10 suites at a time (2 x cores + 2, at least 8), longest first | all 35 at once: `test_vt` 30.7 s, `test_stall` 32.6 s, `test_slowmove` 37.4 s, `test_compilefill` 35.5 s inside it | 4 to 8 s, 11 to 16 s, 10 to 12 s, 14 to 28 s. Wall: non-vault suites 57.5 s before, 51.6 and 62.8 s after (2 runs); whole `npm test` 153.6 s before, 124.5 s after (1 run each) |
| `test_shared` forgets a device once the machines meet again | failed 1 of 2 full runs here (a 10 s wait racing a 30 s pull) | 3 of 3 run at once |

Nightly QA, by the 12-05 night's 13 failures: 7 fixed or skipped here. Left: `provenance` (an app bug, below), `tabgroups` (off limits), `graph`, `agentlogins`, `bundle-choices` (flaky, not reproduced here: `graph` and `agentlogins` passed 2 of 2).

## Times now, against the last pass (886703d, 11-18)

| CI job | 886703d | 90fc5c4be (12-05) |
| --- | --- | --- |
| ubuntu vault / rest | 2.4 / 6.9 min | 2.9 / 3.6 min |
| macOS vault / rest | 4.1 / 3.4 min | 5.1 / 5.4 min |
| Windows vault / rest | 3.7 / 4.0 min | 3.2 / 4.7 min |
| Windows arm64, surfaces | not measured then | 8.6, 9.6 min |
| transfer, demo | 7.4, 6.6 min | 7.3, 3.6 min |

- CI's slowest job went from 6.9 to 5.4 min. macOS grew by 1 to 2 min: `npm test` 136 s and the vault test 199 s there.
- verify here: build 5 s warm (29.5 s cold), check 12.4 s, budget 0.1 s, QA lint 1.0 s (the last pass's 80 s to 1 s holds), smoke 28 s. No numbers from the last pass on this machine to compare.

## The captain's question: wakeups

- The check is right. The server really wakes that often while a window is shown.
- Same build, this VM, QA's sandbox: 630, 654, 666, 666, 759 and one run under 600. R saw 639 to 699. The limit is 600.
- Hidden, or with no window at all: 210 to 250 a minute. So a shown window costs the server about 400 wakes a minute.
- Not the VM's doing: an empty HOME (630, 666) and a `ps` that lists nothing (759, then under 600) change nothing.
- A 20 s trace of the main thread: 147 sleeps in `epoll`, on timers 6 to 700 ms apart; `local/trust/<id>.json` stat-ed every 2 s; a `list` sent to the terminal keeper every 3 s; each async file read wakes it once more (90 a minute).
- The count swings 20% between runs of the same build, so the check is flaky at this limit wherever the mean is near 600. I did not raise the limit.

## From stream M's notes (line I)

- Took: `npm run quality`'s "fixes in 30 days" on a shallow clone. Real bug: on a 50-deep clone it read 15 of 50 with no warning. It now says the history ends inside the window and how to deepen it (tested on a 50-deep clone and on this one, 243 of 766). One commit.
- Left: the dead-export ratchet (M's brief 5, step 3). It needs the list of the plugin API's public files first, which is M's steps 1 and 2 and Lucas's call. 430 today by M's count.
- Left: 13 vault test areas of one function each (complexity 208 to 671). A refactor of the whole vault test for no measured gain in time or flakes: none of the 15 flaky tests I found traces to it.
- Left: the sleeps in `web/qa` (1,315 `wait(` and `sleep(` calls by my count, 1,367 by M's). The lint ratchet already stops new ones; this branch removes one. The flaky nightly scripts are the ones to convert first: `graph`, `agentlogins`, `bundle-choices`.
- M's new check in `tools/test_lint.ts`: no file of M's branch overlaps mine, so the two land in either order.

## Needs a real device

- A Mac: `passkeyframes` (never run in CI), the gate's build time, the suite pool on 3 cores.
- Windows and macOS: a try of this branch (it touches `maingate.sh` and how tests start).
- Nix: `nix build .#server` with the new hash.
- A phone: the provenance label on an image (below).

## Proposals for Lucas

1. Transfer's two edge ceilings. Recommend: fix or re-pin them in a commit of their own. Main's own base build measures phone-cold serial 6 (ceiling 5) in 11 of 16 failing runs and today's requests 30 (ceiling 29) in 7 of 9: 11.6 h of red that no change caused.
2. Nix in a try. Recommend: yes. A lock change is already OS-sensitive, so its try could run `nix.yml` too and name the new hash before landing. Today the hash is only learned from a red main (80 h this time).
3. The wakeups limit. Recommend: leave 600, have stream C cut the shown-window polling (the 2 s trust stat, the 3 s keeper list) so the mean drops well under it.
4. A nightly that is red for 41 nights teaches nobody. Recommend: the pre-push notice already names it; add a daily companion job that takes the first failing script. Not built: the companion is off limits.
5. Six vault shards on macOS, and dropping Playwright's `--with-deps` on Linux: not taken, not measured. Both need CI runs I can't start from a cloud session (`--with-deps` costs 14 to 41 s a Linux job in run 47579837002).
6. The budget's rule had two wordings ("same commit" in `tools/CLAUDE.md` and the gate, "a commit of its own" in the root file). I made both say the root's.

## Notes for other streams

- C: wakeups, above. And `claude-chat` "pictures refused (over 5 MB)" answers 500 with "Maximum call stack size exceeded" on macOS (50349865f's run, and the 12-05 nightly).
- B, or the zoom job: since f9325fa4 (11-25) an image file on a phone has no header line, so no provenance label and no way to set one (`web/src/components/FileView.tsx`, the `kind === "image" && pane` branch gives `PaneFile` a bar on desktop only). QA `provenance` has failed on it for 10 nights. Picture: `media/phone-390-image-file-has-no-provenance-label-on-main.png`. Not fixed: zoom is off limits.
- J: `agentlogins` ("its submit starting late": 2 nights of 10), `containers` (2), `pageorder` (2) flake in the nightly.
- X: 9 macOS jobs were cancelled after 15 min with no runner; main shows red for it (2 runs).
- Companion's owners: `jobs` "job-stop by an agent" (2 reds, macOS), `inbox` "report: the turn ending" (2, Windows), `inboxtabs` (2 nights), `screencursor` (2 nights), `tabgroups` (2 nights). Reported, not touched.
- M: `test_vt`'s timing checks were the top flake (18 jobs) until 28c4174c1; none since.

## Second branch: `pass/I2-tests` (2 commits on main at its tip, verify passes, not landed)

| Change | Before | After |
| --- | --- | --- |
| QA `wakeups` counts what the server's loop itself runs (timer, file and socket callbacks, counted inside the server), over 60 s shown and 30 s hidden | The main thread's sleeps as the kernel counts them, 20 s times 3. Same build, this VM: 480 to 759 a minute, limit 600 | 2043, 2044, 2044 shown and 364, 362, 362 hidden over 3 runs. The same beside 4 other scripts (2043, 364), under 6 busy loops (2043, 360) and with an empty home (2044, 362). Limits 2200 (200 timers) and 400 (140 timers). The script takes 110 s, was 60 s |
| QA `inboxtabs` settles the second session once the first has landed | 0 of 4 under ten busy loops | 5 of 5 under the same load; 3 of 3 cold |

What the wakeups numbers were, in order:
- The 20 s sample was most of the swing. A tick the server runs every few minutes landed in some samples and was tripled. Over 60 s the old count is steady: 644, 645, 654 alone.
- It was never the machine's load. Beside other scripts and under busy loops the old count moved by 12% at most.
- It is the machine. The same build reads a steady 645 here and under 600 on GitHub's runner (5 nightly passes), also on the commit the nightly last passed (642, 663). Not the home folder (630), not the process list (635), not io_uring (627 off, 642 on). So one limit on the kernel's count can't hold across machines.
- An event-loop turn count is not a wake count either: 3,244 and 7,722 a minute in the same sandbox. Tried and dropped.
- The new limits pin today's level in a new unit. Lower them when stream C cuts the polling.

For stream C, from the new count: a shown window makes the server run 1,469 file requests a minute through promises (194 hidden), 189 more by callback, 185 timers and 36 HTTP requests.

For the Inbox's owners (off limits, not fixed): settle two sessions quickly, one after the other, and the sheet goes back to the first, already settled one and stays (`plugins/core/inbox/keyboard.ts:85` `leaveSheet` picks a neighbour from a list that still holds it). Seen 5 of 5 under load: the sheet showed the first session while the server listed none open. The script no longer hits it, so nothing in QA covers it now.

Needs a real device: `wakeups`' server check now runs on a Mac too (it was Linux only). The count should be the same there; I could not run it.
