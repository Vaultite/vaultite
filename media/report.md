Not merged: ready to land on pass/G-plugins

Stream G, plugins. Branch `pass/G-plugins`: 4 small commits on origin/main 20ec12cd, `npm run verify` ok (build, check, 2,031 vault checks, 2 QA scripts).
Short answer: the built-in plugins in my area are already cheap. They are 12% of idle timer wakes and 30% of plugin load time. The cost sits in terminal (E) and the companion.
Changes:
- activity: the days whose recaps are written move from a hand-written `recaps.json` (plain `writeFileSync`) to `plugin.keep` (atomic, flushed at exit). Non-atomic stores in my area: 2 -> 0 (the other, `chats.json`, is stream Q's e948748d). Old file taken in once. 2 new checks.
- activity: timings roll once a minute, not on a 15 s poll. Its timer callbacks 4 -> 1 a minute; server total 139 -> 136; main-thread wakes 326 -> 320 a minute (one window open, 60 s).
- claude-code: `chatCore` 418 -> 392 lines. Three copies of reading an account's `settings.json` become one (`chatdefaults.ts`). Pinned first by 3 new checks (its own commit).
- `npm run quality`, plugins column: `try` blocks 8.8 -> 8.7 per 1,000 lines; nothing else moved.
Dropped on the captain's word: my move of `chats.json` to `plugin.keep`. Q's commit applies cleanly over this branch (only CHANGELOG.md's top line conflicts).
Needs a real device: nothing. No change reaches a screen.
Before landing: verify says the branch is OS-sensitive (file writes): `npm run verify -- --try` on the three OSes. I did not start it (no landing from here).
Proposals for Lucas (5, my pick first in each): socket keep-alive in the core; chat's 5 s look made event-driven; one draft store; genui fences loaded on first use; off plugins not imported.
Notes for streams E, C, M, Q and the companion's owners are at the end.

---

# Stream G: what the built-in plugins cost

Measured on a cloud VM (Linux, 4 cores, Node 26.14), main at 7739abd9 then 20ec12cd, 2026-12-06. Sandbox vault only (`vau sandbox`, 193 files). Before and after are two worktrees of the same build.

## Changes on `pass/G-plugins`

| Commit | Change | Before | After | Pinned by |
| --- | --- | --- | --- | --- |
| d4966117 | activity: the minute's timings roll on a timer set to the next minute | 4 callbacks a minute (a 15 s poll that does nothing 3 times in 4) | 1 a minute, and the minute is written 0.25 s after it ends, not up to 15 s | `tools/test/vault/activity.ts` (52 checks) |
| 9db8f573 | activity: written recaps' days are `plugin.keep("recaps")`; `core/migrations.ts` `localFilesToKept` takes the old file in once and deletes it | `recaps.json`, plain `writeFileSync`; a cut-off write reads as no days, so a recap the user deleted is made again | atomic (temp file, rename), flushed as the server stops | 2 new checks in `tools/test/vault/kept.ts` (taken in and gone; a cut-off one dropped), `recap.ts` |
| 5edc76e4 | test: a chat account's default model, effort and mode | mode pinned, model and effort not | 3 new checks (own model and per-model effort; wrong types; settings that don't parse) | passes on the old code |
| e96f2617 | claude-code: `accountDefaults` in `chatdefaults.ts` | `chatCore` 418 lines, `chat.ts` 509, `settings.json` read and parsed in 3 places | `chatCore` 392, `chat.ts` 481, 1 place | the 3 checks above, `claude-chat` 154 checks, `companion-chat` |

CHANGELOG: one line (recaps). The other three are not user-visible.

## Finding 7 of the structure audit, checked store by store

| Store | Audit said | What I found | Done |
| --- | --- | --- | --- |
| `claude-code/chat.ts` `chats.json` | non-atomic | true | Q's e948748d (`writeAtomic`) |
| `activity/dayrecaps.ts` `recaps.json` | non-atomic | true | moved to `plugin.keep` |
| `codex/plugin.ts:156` `scan.json` | hand-made | it is `core/agents.ts` `Scan`, which already uses `writeAtomic` (:722), and it is a cache | nothing to do |
| `terminal/lastsession.ts`, `backends.ts`, `start.ts` | hand-made | E's | note for E |
| `delegate/plugin.ts:22` | hand-made | off limits | note |
| inbox `handed.json`, `events.json`, `push.json` | not listed | hand-made but all `writeAtomic` | left: they are logs and device lists, not runtime state |

No new core API was needed: `plugin.keep` already is the store.

## What each plugin costs

Pictures: `chart-idle-timer-callbacks-per-minute-by-owner.png`, `chart-backend-load-ms-by-plugin.png`.

### Idle (server, one window open, 60 s after 30 s of settling)

| | main | branch |
| --- | --- | --- |
| Main-thread wakes a minute (voluntary switches, as `web/qa/wakeups.mjs` counts) | 326 | 320 |
| Timer callbacks a minute | 139 | 136 |
| CPU | 80 ms a minute | 90 ms a minute (noise: one run each) |
| RSS | 178 MB | 182 MB (noise) |

With no window: 252 wakes, 103 timer callbacks a minute. I did not see 650 here; that figure has QA's browser and comment thread in it. Timers are 43% of the wakes; the rest is I/O (watchers, sockets, child processes), which a timer hook can't name.

Timer callbacks a minute by owner, window open: terminal 62 (`terms.ts:292` 30, `list.ts:226` 30, `list.ts:228` 2), companion 33 (`workers.ts:372` 20, `knockops.ts:97` 10, 3 more), claude-code 20 (`chat.ts` look 12, chat socket ping 3, sessions watch 4, threads 1), inbox 8 (socket ping 4, wake 2, follow 2), machines 5, core 5, share 2, activity 4 -> 1.

### Server start (import of each plugin's backend, compile cache warm as `server.ts` runs, median of 5)

- Core 158 ms. 62 plugin backends 216 ms on main, 215 ms on the branch.
- Biggest: companion 64 to 70 ms (32%), claude-code 18 to 21, terminal 12, references 11 to 15, inbox 11, activity 10, mcp 6. The other 55 are under 5 ms each.
- By mark: 33 alwaysOn 67 ms, 8 essential 106 ms, 21 offByDefault 52 ms.
- A CPU profile says the plugins' own top-level work is small: claude-code 7 ms, activity 6, references 5, mcp 3. The rest is Node loading modules. Nothing in my area is worth deferring.
- Without the compile cache the same load is 594 ms (435 ms of it Node stripping types). The cache is on in `server.ts:30` and the desktop shell, so this only costs the first start after an update.

### Web app start (source a plugin's `index.tsx` imports statically; a proxy for eager JS, 1,714 KB of source in 75 plugins)

web-viewer 222 KB (J), companion 203, query 187, inbox 131, player 68, terminal 61, genui 57, vim 45, tabs 44, workspaces 42, mcp 41. `tools/perf/startup.ts`: webEagerJsKB 3,045 of 3,053, the same on main and the branch.

### Memory

Heap growth at import: companion 9 to 18 MB, terminal 3.4, inbox 2.8, activity 1.6, mcp 1.2; every other plugin under 1 MB. Server RSS idle 178 MB. Not measured: the web app's memory per plugin (stream B has the tools open).

## Left alone on purpose

- `Board` (873 lines) and `GraphCanvas` (427): no split. `plugins/CLAUDE.md` says Canvas never renders React for a pan or zoom; its state is refs shared by one closure. No test pins a pan, zoom or drag at the level a split needs. See the brief below.
- The four draft stores: they are four different things (a reply's text, a chat outbox with pictures and a send chain, a terminal's ask box, the browser's address bar in memory). A shared helper would save about 6 lines. Making them follow other windows changes behaviour: proposal 3.
- claude-code's 5 s `look` (12 wakes a minute, the largest in my area): it is also how a keeper that died mid-turn is found and its turns resumed. Proposal 2.

## Proposals that need Lucas's call

None changes a screen, so there is no before and after picture to take; each has its number.

1. Socket keep-alive in the core. Recommendation: `plugin.socket(route, fn, { ping: ms })`, the core pinging only while a route has sockets. Today chat (`chatsocket.ts:29`), inbox (`inbox/live.ts:111`) and share (`share/plugin.ts:80`) each run their own interval with no socket open: 9 callbacks a minute, and 3 copies of "ping, end one that didn't answer". `core/mux.ts:111` and terminal have two more. Changes when a dead phone socket is noticed by at most one interval.
2. Chat's look, event-driven. Recommendation: resume a keeper's turns when its wire closes, and look every 5 s only while a session is hosted. Saves 12 wakes a minute idle. It touches crash recovery ("3 in 5 minutes"), so it wants its own job with `companion-chat.ts` as the pin.
3. One draft store. Recommendation: a core `draft(key)` (localStorage, storage event, `useSyncExternalStore`), used by the inbox and the chat first; a chat draft then follows other windows as an inbox reply does. Terminal's and the browser's stay with E and J. Needs your call because a composer's text would change under a second window.
4. genui's fences loaded on first use. Recommendation: yes for `chart` and `genui` (57 KB of source eager for blocks most notes lack), as References already does (`references/Lazy.tsx`). Cost: an "arriving" flash the first time one draws. `web/CLAUDE.md` says lazy plugins doubled the phone's cold start, so only parts, never whole plugins.
5. Backends of plugins that are off are still imported: 21 offByDefault backends cost 52 ms of each start. Recommendation: leave it. Turning one on would need a load path the app doesn't have, for 52 ms.

## Brief: Board split, pinned first

Goal: `canvas/Board.tsx` `Board` under 300 lines without a React render on pan or zoom.
1. Pin: a QA script that pans, zooms, drags a card, draws an edge and resizes, counting React commits (0 for pan and zoom) and writes (0 for pan and zoom), and comparing the saved `.canvas` file.
2. Move the view (the ref, wheel and pointer handlers) into a `useBoardView` hook that returns the ref and imperative functions. No state.
3. Then selection, then edges, one commit each, the script run after each.
Size: 1 file into about 5. Keeps behaviour. Same shape for `GraphCanvas`.

## Notes for other streams

- E (terminals): terminal is the largest idle waker a plugin makes: 62 of 139 timer callbacks a minute with a window open (`terminal/terms.ts:292` every 2 s, `terminal/list.ts:226` every 2 s per window), 30 with none. Its backend is 12 ms of start. `lastsession.ts:11`, `backends.ts:40` and `start.ts:167` are hand-made stores; `plugin.keep` is atomic and flushed at exit.
- C (server): timers are 43% of idle wakes (139 of 326); the core's own are 5 a minute (`core/live.ts:111`, `core/mux.ts:111`, `core/schedule.ts:117,120`). The other 187 wakes are I/O. `core/kept.ts` saves 1 s after a change: a crash in that second loses it, the same window Q's `chats.json` has at 500 ms.
- M (structure): finding 7 lists `codex/plugin.ts:156` as hand-made; it is `core/agents.ts` `Scan` with `writeAtomic`. Of the seven, two were non-atomic.
- Q (security): your e948748d applies cleanly over this branch. `html/artifacts.ts:105-106` writes a fetched body then its meta in place; a cut-off body has no meta, so it is fetched again: safe as it stands.
- I (tests): `rollMinute` (`activity/timings.ts`) has no direct test; `GET activity/perf` reaches it. `tools/test/vault/claude-chat.ts` logs "couldn't take a session up again" on main and here: expected by the test, but it reads as a failure.
- Companion's owners: its backend is 64 to 70 ms of a 216 ms plugin load and 9 to 18 MB of heap at import; 33 timer callbacks a minute idle (`workers.ts:372` every 3 s, `knockops.ts:97` every 6 s).
- Lander: every stream's CHANGELOG line lands at the top of Unreleased, so each conflicts there; keep both lines.

## How the numbers were made

`npm run quality` and `tools/perf/startup.ts` on both worktrees. Idle: a sandbox server started with a preload that wraps `setTimeout`, `setInterval` and `setImmediate` and counts callbacks by the site that set them, plus `/proc/<pid>/status` voluntary switches, 60 s, with and without a headless window. Load: each `plugin.ts` imported in the app's order in a fresh process, 5 runs, median; a `--cpu-prof` run for the self time. Eager web source: static imports walked from each `index.tsx`. Scripts not committed. One run each for the idle figures, so differences under 5% are noise.
