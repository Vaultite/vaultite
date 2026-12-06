Not merged: ready to land on pass/H-chat (915de70bc, 8 commits on origin/main 00fffac1f, verify ok, three-OS try PASSED).
A streamed word in the Claude Code chat now costs the same at any length: React draws 39 components per update at 300 and 4,000 entries (main: 317 and 3,724).
Script per update, same moment, main against branch: 300 entries 2.4-2.9 vs 1.4-2.0 ms; 4,000: 12.0-16.2 vs 2.5-2.7; 10,000: 22.1-29.2 vs 2.5-4.8.
One long live turn (an agent working for hours), 4,000 entries: 15,199 renders vs 41; script 28.1 vs 3.4-6.7 ms.
Grouping into turns, per update in Node: 224 vs 13 µs at 4,000 entries, 578 vs 29 at 10,000.
Scrolling a long chat: script per step 0.64 vs 0.40 ms at 4,000, 1.10 vs 0.35 at 10,000; worst frame 47 vs 20 ms at 10,000.
Long answer (one message of 21,000 characters): script per update 10.8 vs 8.5 ms (the caret no longer walks the whole answer).
Not a pixel changed: 6 long-chat pictures byte-identical, 124 chat QA pictures equal outside boxes that differ between two runs of main itself.
Pinned first: a test replays 3 made-up recorded sessions (5,726 messages) against goldens written from the old grouping, plus 1,500 random edits against a fresh grouping.
Neon (Gemini 4 Neon): 4 runs; 1 full design (run 3). Taken from it: caching each tool's line counts (part of the long-turn fix). Rejected on numbers: dropping the scroll follower's forced layout (no saving).
Not reached: under 1 ms of script at 4,000 entries on this laptop (load average 5 to 26 from other jobs). What's left per word is the streamed message's own Markdown, the same at any chat length.
Next hot spot, measured: a long answer re-renders its whole Markdown each word: 30 ms of main thread per update at 21,000 characters. A prototype (proposal 1) takes it to 12 ms.
Proposals for Lucas: (1) Markdown keeps an answer's settled blocks while it streams: recommend yes. (2) Cap a live chat at 2,000 entries, cut at a turn's start: recommend yes.
Notes: B (markdown extensions' start() scans are quadratic: 2.6 ms per render at 25,000 characters), I (verify's budget sits at its limit), F/E none.
Real device: the desktop app on a Mac's GPU, a real 4,000-entry session, and the phone, to confirm the feel.

# Stream H: a long chat's cost per streamed word

Branch: `pass/H-chat` at 915de70bc (8 commits on origin/main 00fffac1f). Pictures, numbers, scripts and proposals: `pass/H-media`, folder `media/`.

## How it was measured
- Sandbox vaults only (`vau sandbox`), servers on ports 8871 (branch) and 8872 (main or the base), headless Chromium, reduced motion, 1280x800.
- The benchmark is new: `tools/perf/chat.mjs`, built from stream B's `chat.mjs`. A made-up session over the chat's socket: it grows the chat to each size, then streams 150 to 200 updates of an answer at 30 a second. It also measures opening a chat that long and scrolling it. `--turn 100000` makes one long turn, `--renders` counts React's components per update, `--profile` prints the heaviest functions.
- Times are CDP `Performance.getMetrics` per update. This laptop ran ten other jobs: load average 5 to 26. So every comparison ran main and branch one after the other, and timings are given as ranges. Render counts don't depend on load.
- Raw numbers: `media/numbers/` (`final-*.json` is the last A/B, `ab-*` an earlier one, `before-*` the first baseline).

## Changes (each one commit)
1. `test(perf)`: the benchmark, `tools/perf/chat.mjs`.
2. `test(chat)`: the grouping moved, unchanged, into `plugins/core/claude-code/turns.ts`, pinned by `tools/test/web/chat-turns.ts`. Three made-up sessions (5,726 messages: words, thinking, tools, subagent steps, asks answered and dropped, results, notes, a reconnect, older pages) replayed as `useChat` takes them. After every message the grouped output is hashed into a chain; `chat-turns.json` holds it, written from the old code. Six mutations of the old grouping all fail it.
3. `perf(chat): a streamed word regroups and redraws only its own turn`.
   - `turns.ts`: the grouping keeps its last answer. It finds the first entry that changed (a pointer compare), regroups from that turn on, and reuses every turn, row and list of subagent steps whose entries are the same objects. A change that reaches an earlier turn (a late subagent step, an ask before its tool) falls back to the full pass.
   - Each turn carries its own tools' subagent steps, so a subagent's step redraws only its turn.
   - `Entries.tsx`: `TurnView` and `ToolRow` skip drawing when unchanged. `ChatTab.tsx`: the asks the turns read are kept by their ids; the status line finds the running tool without copying all entries.
   - Grouping per update (Node, `media/scripts/micro.ts`): 21 to 2.6 µs at 300, 224 to 13 µs at 4,000, 578 to 29 µs at 10,000.
   - Extra test: 1,500 random edits anywhere (late steps, asks, drops, away sets), the kept grouping compared with a fresh one after each. Five mutations of the new code all fail it.
4. `perf(chat): the preview button rereads only entries that changed`. The head's preview button scanned every entry's text with a URL regex on every update (0.42 ms at 4,000 entries in the profile). Now each entry is read once, and only from the first changed one. The scanner moved to `previewlinks.ts`, out of the launch bundle (it rode along with `aside.ts`); the launch budget stays at 3,053 KB, as on main.
5. `test(perf)`: the benchmark's render counter, profile and long-turn mode.
6. `perf(chat): a long live turn redraws only the rows that changed`. Rows (`Run`, and a new `One` wrapper for messages) skip drawing when unchanged. Each tool's line counts (`+12 −3`) are counted once per tool: Neon's idea. Live long turn at 4,000 entries: 4,842 to 41 renders per update; script 8.4 to 3.4 ms in the same session.
7. `perf(chat): the caret finds the answer's end without walking it all`. The caret walked every text node and called `closest()` on each (3.3 ms per update at 25,000 characters). It now asks the tree walker for the last text node directly. Long answer, script per update: 6.8 to 5.4 ms at 14,000 characters, 10.8 to 8.5 at 21,000.
8. `docs(changelog)`: one line.

## Results, main against branch (same moment, `media/numbers/final-*.json`)
| entries | renders per update | script ms | task ms | heap MB |
| --- | --- | --- | --- | --- |
| 300 | 317 vs 39 | 2.4-2.9 vs 1.4-2.0 | 5.3-6.4 vs 3.9-5.6 | 21.1-21.5 vs 21.0 |
| 1,500 | | 6.1-6.8 vs 2.4-2.5 | 10.2-11.2 vs 7.6-8.0 | 24.5 vs 23.2 |
| 4,000 | 3,724 vs 39 | 12.0-16.2 vs 2.5-2.7 | 17.0-24.1 vs 8.3-9.2 | 30.0 vs 26.7 |
| 10,000 | | 22.1-29.2 vs 2.5-4.8 | 30.0-36.9 vs 9.2-16.8 | 38.0 vs 36.1 |
| one live turn of 4,000 | 15,199 vs 41 | 28.1 vs 3.4-6.7 | 34.6 vs 15.2-28.2 | 56.9 vs 42.7 |

- Opening a chat of 4,000 entries: task 130-143 vs 122-133 ms. 10,000: 243-252 vs 220-236 ms. Most of it is style (30 to 80 ms): every node of every turn is styled once. Unchanged by this branch.
- Scrolling, per step: script 0.64-0.81 vs 0.22-0.40 ms at 4,000; 1.10-1.15 vs 0.26-0.35 at 10,000; worst frame 47-48 vs 20-21 ms at 10,000.
- Memory: the heap is 3 MB smaller at 4,000 entries (less garbage per update). It still grows with the entries a live chat holds: see proposal 2.

## Pictures (`media/`)
- `long-chat-4000-entries-{at-the-end,scrolled-halfway,last-turn-work-open}-{wide,phone}-{before,after}.png`: a 4,000-entry chat at its end, halfway up, and with the last turn's work open, at 1440x900 and phone size. Each pair byte-identical.
- The repo's own `web/qa/chatshots.mjs` (124 pictures, every chat scene, light and dark, desktop and phone): main against branch differs only in boxes that also differ between two runs of main (the composer's plus button, a spinner, the caret's blink). `numbers/shots-noise.txt` and `numbers/shots-old-vs-new.txt`.

## What needs a real device
- The desktop app on a Mac's GPU, with a real long session: the drop in renders is certain, the feel isn't measured.
- The phone (the chat's phone layout), with a long chat open while Claude writes.

## Neon (Gemini 4 Neon, `agy --mode plan`), 4 runs
- Run 1: its shell command was denied in print mode and it stopped. No design.
- Run 2: given a clean checkout of the branch before my design, so its answer stayed independent. Timed out after 10 minutes, still writing.
- Run 3 (continuing run 2): a full design, `proposals/design-neon-run3.md`. Mine is `proposals/design-claude.md`, written before it.
  - Same as mine: memo'd turns with their own subagent steps; incremental grouping (Neon by ids the socket marks dirty, mine by the first changed entry, with no new plumbing).
  - Taken: caching each tool's line counts. Part of change 6 (live long turn: 4,842 to 41 renders together with row memo).
  - Rejected, measured: dropping the scroll follower's forced layout. Task per update at 4,000 entries without it 11.4, 11.2, 8.0 ms; with it 11.8, 9.9, 7.2. The layout only moves later in the same frame.
  - Not taken, measured as too small: the status line's running tool in `useChat` (Status 0.02-0.05 ms per update); an array store instead of copying the map (4 µs at 4,000).
  - Not taken: its cap of 5,000 live entries cut at any entry. It changes what you see and can cut a turn in half: proposal 2 instead.
- Run 4 (the long answer): timed out with only its reasoning (`proposals/neon-run4-reasoning-only.txt`). Its ideas, none measured: patch the trailing blocks (as my prototype), stay patched after the answer ends, gate each markdown extension's `start()` on a one-time check that its marker appears at all, cache parsed settled blocks.

## Proposals for Lucas
1. Markdown keeps a streaming answer's settled blocks (recommend yes). Today every word re-renders the whole answer's HTML: at 21,000 characters that is 30 ms of main thread per update (style 12 ms, layout 4.5 ms). The prototype, `proposals/markdown-growing-prototype.patch`, adds an opt-in `growing` prop to the core's `Markdown` that only the chat's live words use: it keeps the top-level blocks whose HTML didn't change and replaces the rest. Measured: task 30.7 to 12.4 ms per update at 21,000 characters (style 12.3 to 0.5, layout 4.6 to 0.5). The streaming pictures stay identical (`proposal-markdown-growing-answer-streaming-wide-{before,after}.png`). One visible difference: code colors and math in finished blocks stay drawn while the answer streams, instead of being redrawn each word. Its first version lost the code colors when the answer ended; the picture pair caught it (`prototype-bug-code-colors-{kept,lost}-crop.png`), fixed in the patch. It touches `web/src/components/Markdown.tsx`, stream B's area, so it is not on the branch.
2. Cap a live chat at 2,000 entries (recommend yes, cut at a turn's start). Entries grow without limit while a chat stays connected: 26.7 MB of heap at 4,000 entries, 36 MB at 10,000, and 101,000 nodes for one long open turn. A reconnect already drops to the last 300 with "Show earlier messages"; the cap would do the same past 2,000. `proposal-memory-cap-top-of-a-4000-entry-chat-{today,capped-at-2000}-wide.png` show the top of the chat both ways. The "after" picture cuts mid-turn, which shows why the cut must fall at a turn's start.

## Notes for other streams
- B (web rendering): `web/src/core/markdown.ts`: each extension's `start()` scans the rest of the text for its marker, so a long text costs quadratic time: 2.6 ms of a 25,000-character render. Neon's idea (check once per text that the marker appears) is worth measuring. Also proposal 1.
- B: opening a chat of 4,000 entries spends 30 ms on style, 10,000 spends 80 ms. `content-visibility` on finished turns might help; not measured here.
- I (tests): verify's launch budget sits at its limit on main (`webEagerJsKB` 3,053 of 3,053): any change to a launch file fails it.
- The companion, Agents panel and Inbox weren't touched.
