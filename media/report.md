Not merged: ready to land on pass/E-terminals

Stream E (terminals), hardening pass of 2026-12-05. Branch `pass/E-terminals`, 8 commits on origin/main e8a3d8e, head 1330a16.
`npm run verify` passes on the head. The 3-OS try passed before the last rebase (53b69f4: windows-2025, macos-15, ubuntu-24.04, 8.5 min).
Numbers are from a 4-core Linux VM, Node 26.14, a sandbox vault.

1. 8d9ce15 test: a trace test pins the page connection's transitions. 0 → 12 traces of today's behaviour, then 4 checks of the machine (16 pass).
2. 3db2410 refactor: the page's connection is one machine. 12 loose flags → 1 value with 6 phases (`connection.ts`); 2 latent bugs gone.
3. d282864 fix: a failed screen picture no longer leaves a page silent. Before: no output forever, or answers to programs dropped. After: 0 hangs in both cases, each pinned by a test.
4. ce4af7e refactor: the page socket's messages come from one zod union. 16 hand-built sends → 0; 12 message kinds, parsed on the server and in the CLI.
5. eebe1fc perf: screen threads no longer load Node's type stripper. 40 terminals: 888 → 566 MB (19.9 → 11.9 MB each); starting 40: 949 → 583 ms.
6. 887edc9 perf: no terminal server or spare shell until a terminal is used. A server nobody opens a terminal on: 123 → 0 MB.
7. b8f3c2d fix: the terminal benchmark's frame and replay parts measure again. 0 samples before; now p99 frame 92.5 ms during 2 MB of output, 10k-line replay drawn in 171 ms.
8. 1330a16 perf (B's proposal a): a hidden terminal lets go of its WebGL renderer. Each hidden one: 69 → 13 MB (page 35 → 13, GPU 34 → 0); showing one: 94 → 83 ms median.

Proposals for Lucas, my recommendation first: don't share screen threads now; leave the 60 s handover hold as it is. Details below.

## What each change does

### The connection machine (1, 2)
- `live.ts` had 12 flags that had to agree. `replaying` left true made a terminal stop answering programs.
- Now `connection.ts` holds one value: unopened, opening, attached (replay none, awaited or drawing), waiting, over, disposed.
- `stepConn(state, event)` is pure. `live.ts` only runs its effects. Late events of an old socket are dropped by socket number.
- Each terminal keeps its last moves in `connectionMoves`, for debugging.
- Two latent bugs went with the flags. A window focus before the view opened could start a connection. Restart while attached left the old socket open.
- Behaviour is otherwise the same: the 12 traces written against main pass unchanged.

### The hang (3)
- A screen that failed to picture itself never answered the server. The page waited for a replay that never came and showed no output.
- An empty picture was not sent at all. The page took the next output for the replay and dropped its answers to programs.
- Now a failed picture answers empty, and an attach is always followed by its replay frame. Tests: `picturesAlwaysAnswer`, plus the trace test.

### The typed socket (4)
- `pagewire.ts` holds both unions (to the page: 8 kinds; from the page: 4). The server and the CLI parse with them. The page takes only the types, so zod stays out of the app's bundle.
- A message that doesn't parse is dropped, as before. Test: `pageMessagesRead`.

### Hidden terminals (8), stream B's proposal a
- Measured as B did: 6 terminals in 6 tabs, 30,000 lines each, 1440x900, headless Chrome with software GL. `scripts/hidden.mjs`, `numbers/hidden-*.json`.
- Before: 5 hidden terminals added 175 MB to the page's process and 172 MB to the GPU's. After: 63 MB and 0 MB.
- Per hidden terminal: 35 + 34 = 69 MB before, 13 + 0 = 13 MB after. The shown one is unchanged (51 MB page with the app's first GL, 61 MB GPU).
- WebGL contexts alive, counted with 2 terminals (the QA check): 2 before, 1 after. Only the shown terminals hold one now, so the browser's limit of about 16 is out of reach. With 6 I measured memory, not the count.
- Time from the click on a tab to the hidden terminal drawn, 20 switches: median 94 → 83 ms, p90 112 → 101 ms, worst 119 → 110 ms. No slower.
- How: a terminal whose view is taken down (parked) or hidden in its pane rests. It gives up its renderer and canvas and keeps its screen. It is drawn again before the first frame it is shown in.
- A hidden terminal no longer draws at all while its program prints.
- Nothing changes on screen, so no picture. Pinned by `web/qa/termclient.mjs`: one context held with a second terminal in place, output printed while hidden is there when shown, the screen is drawn. Without the change the check fails (2 contexts).

### Memory (5, 6)
- An empty worker thread costs 7.7 MB. One with a screen cost 18.1 MB, 8 MB of it Node's TypeScript stripper loaded again in each thread.
- The terminal server now gives its threads a compile cache beside its socket. A thread with a screen costs 9.85 MB.
- 40 real shells: 888 → 566 MB warm, 654 MB on the first run after an update. With 10k lines of scrollback each: 1313 → 1001 MB.
- The spare shell and the terminal server started with the app: 119 MB of termd and 4 MB of zsh, used or not. Now they start with the first terminal. Checked in the real app: no terminal server until the first terminal, 2 shells after it.
- The first terminal ever opened on a server now pays the start once. Every later one is as before (open 78 → 88 ms, within noise; from the spare 26 → 29 ms).

## Measured, nothing to fix

| What | Number |
| --- | --- |
| Key to echo, in the page | 42.9 → 42.4 ms |
| Echo at the server, median | 0.72 → 0.6 ms |
| Tab switch among 40 terminals | 30.2 → 30.2 ms |
| 5 hidden terminals, page heap | 4.82 MB |
| 50 idle and 5 printing, terminal server CPU | 208 ms per second with a page, 170 without; the app's server 7 |
| Reattach after 10k lines | 463 KB replayed, pictured in 29 ms |
| 40 terminals printing 20 MB each, nobody attached | 9.3 s, 86 MB/s in all; the server answered in 2.9 ms median, 28 ms at worst; 0 troubles |
| The same flood, memory | 687 → 1208 MB at its peak |
| 1 terminal printing 100 MB | 1.6 s, 61 MB/s; the server answered in 3.5 ms at worst |
| An old terminal server handing 40 terminals over (10k lines each) | 0.64 s; 10 terminals 0.23 s |

A busy agent does not hold the others up: the server's loop stayed under 28 ms through the worst flood.

## Needs a real device
- A Mac's GPU: the 34 MB of GPU memory per hidden terminal was software GL here. The count of contexts (one per shown terminal) holds anywhere.
- A phone: the keyboard and the held grid after a reattach. Only headless phone size was run here (the pictures).
- A Mac with real login files: how long the first terminal takes now that no spare waits before it. Here it was 88 ms with an empty zsh.
- macOS memory: the 8 MB per terminal was measured on Linux.
- The desktop app: it already gave the terminal server a compile cache, so its saving may be smaller than 322 MB.

## Proposals for Lucas

1. Share screen threads. Recommendation: not now.
   - 40 screens in one thread cost 1.4 MB each, against 9.85 now. That is about 340 MB more for 40 terminals.
   - One stuck screen would then freeze its neighbours. Keeping them safe needs a pool of threads, and a saved picture and journal per screen to rebuild the others when a stuck thread is killed.
   - That is new machinery in the one process that must never fall over. The compile cache took 322 MB of the gain with none of it.
2. The 60 s hold while an old terminal server hands over. Recommendation: leave it.
   - 60 s is a ceiling. The handover of 40 terminals took 0.64 s, and the new server answered in 4 ms meanwhile.
   - Nothing measured came near it. A shorter ceiling would only risk losing shells on a slow machine.
3. The terminal's own JSON files (`lastsession.ts`, the owners in `backends.ts`, `ended.json` in `start.ts`). Recommendation: move them to `plugin.kept`, as its own change.
   - They are written by hand, not atomically. I left them: it is a data migration, not a hardening fix.

## Notes for other streams
- B: your proposal a is taken (change 8). Your 37 + 38 MB read 35 + 34 MB here; 13 MB stays per hidden terminal, its screen and 10,000 lines of history.
- I (tests and CI): origin has 36 stale `try/*` branches. A cloud session's try can't delete its own (403).
- I: `tools/perf/terminal.ts` hung on a machine without zsh. It now fails at once and says so. The cloud setup doesn't install zsh.
- M (structure): proposal 3 above is the same class as your audit's hand-made stores.
- C (server memory): the app's server no longer starts a terminal server at boot, so its machine has 123 MB more until a terminal is used.

## Pictures
Main moved under the branch twice; the commit names above are after the last rebase.
All headless, a sandbox vault. Nothing visible changed: each pair should look the same.
- `before-` and `after-terminal-opened-typed-desktop.png`: a new terminal, a command typed.
- `before-` and `after-terminal-reattached-after-reload-desktop.png`: the same terminal after a reload, its replay drawn.
- `before-` and `after-terminal-reattached-phone.png`: the same at phone size.

## Files changed
- New: `plugins/core/terminal/connection.ts`, `pagewire.ts`, `tools/test/web/terminal-connection.ts`.
- Changed in `plugins/core/terminal/`: `vt/term.ts`, `live.ts`, `Terminal.tsx`, `wire.ts`, `start.ts`, `list.ts`, `machines.ts`, `shared.ts`, `backends.ts`, `cli.ts`, `termd/termd.ts`, `termd/screenworker.ts`, `CLAUDE.md`.
- Changed elsewhere: `tools/test_web.ts`, `tools/test/web/index.ts`, `tools/test/vault/terminal-life.ts`, `tools/perf/terminal.ts`, `web/qa/termclient.mjs`, `CHANGELOG.md` (4 lines).
