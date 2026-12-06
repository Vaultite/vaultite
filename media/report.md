Not merged: ready to land on pass/B-rendering
Stream B, web rendering and memory. Branch `pass/B-rendering` (69ebafc): 3 commits on main at 2766c8b, `npm run verify` ok. Pictures and scripts: `pass/B-media`, folder `media/`.
1. fix(editor): every note opened left 5 CSS rules in the page for good. After 1,500 opens: 9,456 rules before, 1,707 now (start 1,451). A note open then: 89 ms before, 75 ms now.
2. perf(tabs): a vault change redrew every tab chip. 60 tabs, 8,000 files: 680 components before, 200 now; script 28.5 ms before, 19.0 ms now. Tab switch script 52.6 to 39.5 ms.
3. perf(files): 7 linear searches of the file list by path now use the existing index (`fileAt`). Its share is inside change 2's numbers.
Measured clean, no change needed: a closed tab leaves 0 nodes, 0 listeners, 0 timers, 0 sockets, for every kind. Idle with 29 tabs: 0.75 s of main thread a minute. JS heap with 29 tabs: 35 MB.
Where the memory is (process level, not JS heap): a terminal tab holds 75 MB (37 renderer + 38 GPU), a PDF tab 70 MB, hidden or shown. Up to 9 terminals and 5 PDFs stay live: about 1 GB.
Hidden sidebar and `content-visibility`: does not measure out. Show or hide is 37 ms in all, 9.3 ms of it style (6.3 ms after change 1). Left as is.
96% CPU for 8 minutes: not reproduced. Closest: a chat's cost per streamed word grows with its length (2.5 ms at 300 entries, 10 ms at 4,000). Plugin code, for its owner.
Real device needed: the 75 MB a terminal and 70 MB a PDF (headless Chrome with software GL here; Electron on a Mac's GPU will differ), and that tabs feel the same in the desktop app.
Proposals for Lucas: (a) hidden terminals drop their WebGL renderer: I recommend yes. (b) keep at most 1 hidden PDF alive: I recommend no. Details below.
Notes: terminal's owner (75 MB each), claude-code's (chat stream cost), dictation and companion (themes built per editor), M (took nothing: all in plugins), I (soak.ts cannot run in a cloud session).
Not done: zoom and the settings sheet could not be driven through `ui.command` in my harness after a palette; zoom in and reset alone leaves 0 nodes.
Stopped here because the next wins measured under 5 ms each.

# Full report

## How it was measured
- A sandbox vault from `tools/perf/vault.ts` (scale 3: 832 notes; scale 30: 8,131 files), plus made-up PDFs and pictures. Never a real vault.
- `web/qa/latency.mjs` before and after (`numbers/latency-*.txt`). `npm run qa -- counts` for the new ratchet.
- `tools/perf/soak.ts` needs Electron and refuses root: neither works in a cloud session. I wrote browser versions of its steps (`scripts/`): `soak.mjs` (open and close tabs by kind), `idle.mjs` (many tabs open, timers and frames by call site), `rss.mjs` (process memory), `flows.mjs` (repeated interactions), `manytabs.mjs`, `chat.mjs`, heap snapshots with `heapdiff.mjs`.
- Headless Chromium, 1440x900, reduced motion, 4 cores. Times are CDP `Performance.getMetrics`.

## Changes

### 1. Opening a note no longer leaves style rules behind (`web/src/editor/sheets.ts`)
- Cause: a plugin's `editor(ctx)` runs per editor. Dictation (`plugins/core/dictation/editor.ts:53`) and the companion's Do it line (`plugins/core/companion/doitline.ts:59`) build `EditorView.baseTheme` inside it. CodeMirror mounts each new object and style-mod never removes one. With a `<style>` tag it also rewrites and reparses the whole sheet on each.
- Fix on the core's side: the editor mounts modules with the same rules as one. It covers vault plugins too. No plugin was touched.
- Rules after 40 opens: 1,646 before, 1,451 now (flat from the 10th open).
- After 1,500 opens: 9,456 rules before, 1,707 now (the 256 extra are KaTeX's sheet, loaded once). Note open: 88.8 ms before, 74.7 ms now. At the start: 68.2 ms before, 63.7 ms now.
- `latency.mjs`, style ms per step, before to after: open 14.1 to 11.2, open again 14.8 to 9.7, tabs 9.0 to 6.9, sidebar 9.3 to 6.3, folder 11.8 to 8.8, palette 11.2 to 7.1.
- Pinned: `web/qa/counts.mjs` has `opens.cssRulesPerNote`, limit 0. Without the fix it reads 5 and fails (I checked).
- Not covered: `EditorView.theme()` built per editor gets a fresh class name each time, so its rules differ and cannot be shared. None in the repo today.

### 2. A vault change redraws only the tabs it changes (`web/src/components/Tabs.tsx`)
- Cause: `TabStrip` gets a new `info` function on every store change, so every `TabChip` and its 7 children drew again.
- Fix: the strip gives each chip what it shows as values (`own`, `shows`); the chip is a `memo` that compares them. A chip with a mark (a page playing sound) or hover buttons (an inbox item) always redraws, so nothing can go stale. The comparer is a `Record<keyof ChipProps, boolean>`: a prop added later without its comparison does not compile.
- Small vault (832 notes), per action, before to after:

| tabs | vault change: rendered | script ms | tab switch: task ms | script ms | new tab + close: rendered | task ms |
| --- | --- | --- | --- | --- | --- | --- |
| 5 | 240 to 200 | 13.7 to 11.5 | 72.9 to 65.8 | 32.7 to 29.6 | 532 to 471 | 81 to 83 |
| 40 | 520 to 200 | 12.8 to 11.8 | 105 to 92 | 41.9 to 40.9 | 1,204 to 578 | 193 to 129 |
| 120 | 1,160 to 200 | 15.6 to 13.2 | 124 to 100 | 51.1 to 39.5 | 2,498 to 594 | 222 to 193 |

- Big vault (8,131 files), 60 tabs: vault change 680 to 200 rendered, script 28.5 to 19.0 ms (5 tabs: 18.1). Tab switch script 52.6 to 39.5 ms. New tab + close script 73.6 to 60.2 ms.
- Look: unchanged. `tab-bar-24-tabs-one-split-wide-bar-only` and `tab-bar-hover-card-on-a-tab-wide` are byte-identical before and after.
- QA that passed on it: tabclose, tabnames, tabpin, reopentab, panetabs, dragmotion, dragsteady, closepane, inboxtabs, counts.
- This file is where tab groups live. I changed only `TabChip`'s props and the one call in `TabStrip`. It is its own commit, so it can be dropped.

### 3. A file looked up by path uses the index (`Blocks.tsx`, `DockedFile.tsx`, `RecentFiles.tsx`, `Tabs.tsx`)
- `fileAt` (`web/src/core/pages.ts:61`) already indexed the list. Seven callers still ran `files.files.find` over every file: a tab's icon did it per tab on every change.
- No number of its own: it is the last 2 ms of change 2 on the big vault (21.2 to 19.0 ms script at 60 tabs).

## Measured, nothing to fix

### What a closed tab leaves (10 opened and closed per kind, after 2 to warm)
| kind | heap a tab | nodes | listeners | timers | sockets |
| --- | --- | --- | --- | --- | --- |
| note | 246 KB (169 KB over 40) | 0 | 0 | 0 | 0 |
| person | 61 KB | 0 | 0 | 0 | 0 |
| PDF | 31 KB | 0 | 0 | 0 | 0 |
| picture | 20 KB | 0 | 0 | 0 | 0 |
| canvas | 41 KB | 0 | 0 | 0 | 0 |
| base (table) | 41 KB | 0 | 0 | 0 | 0 |
| CSV | 31 KB | 0 | 0 | 0 | 0 |
| graph | 31 KB | 0 | 0 | 0 | 0 |
| terminal | under 0 | 0 | 0 | 0 | 0 |
- The notes' heap is compiled code: of 7 MB made over 40 opens, 5.3 MB is `code` in the snapshot. Detached DOM after 40: 199 nodes, not growing in the flows.
- Chats: measured open, not closed (see below).

### Idle
- One tab: 0.07 s of main thread a minute. 29 tabs (10 notes, 5 people, 3 PDFs, 3 pictures, canvas, base, CSV, graph, 3 terminals): 0.75 s a minute, all of it the shown terminal's cursor blink (50 frames in 30 s). With an agent writing every 3 s: 1.0 s a minute.
- Timers alive: 3 (25 s socket watch, 120 s, the terminal's blink). Sockets: 1, with 3 terminals open: the one-websocket change holds.
- Graph shown: 0.15 s a minute. Graph hidden behind a note: 0.4 s a minute.
- Hidden tabs draw nothing: DOM nodes go down as tabs open (a pane keeps its last 5).

### Repeated interactions (12 to 30 cycles each, per cycle)
| flow | heap | nodes | listeners |
| --- | --- | --- | --- |
| palette open, type, close | 74 KB | 0 | 0 |
| switcher open, type, close | 21 KB | 0 | 0 |
| sidebar hide, show | 13 to 35 KB | 0 | 0 |
| split right, close | 22 to 43 KB | 0 | 0 |
| zoom in, reset | 36 KB | 0 | 0 |
| picture viewer zoom, fit | 15 KB | 0 | 0 |
| an agent writes 5 notes | 11 KB | 0 | 0 |
| socket drops, comes back | 8 KB | 0 | 0 |
| hover 6 links | 1 KB | 0 | 0 |
- Heap per cycle is mostly code warming; none grows DOM or listeners.

### Latency (`web/qa/latency.mjs`, 3 runs)
- Before: every step under 105 ms, no long task outside load. Typing 10.3 ms a key, 4.5 components a key.
- After: typing 8.4 ms, open 100 ms (102), tabs 87 ms (90), palette 44 ms (52). `paletteType` read 102 ms (36): its script fell (55.1 to 48.8 ms), so I take it as noise in one run; worth one more look on a quiet machine.

### Left from the last pass
- Hidden sidebar shown again: 37 ms, 362 components, 9.3 ms of style. `content-visibility` and moving the "is it shown" checks would save a few ms at best. Not done.
- The companion's pointer layer per key: the ratchet holds `companion.renderedPerKey` at 8.1 against 7.6 for plain typing, so it costs at most 0.5 components a key now. Nothing for the core to do.

## Where the 1.6 GB can come from
Process memory, 6 tabs of a kind (`scripts/rss.mjs`):
| kind | renderer | GPU | after closing all |
| --- | --- | --- | --- |
| terminal, 30,000 lines each | +222 MB | +231 MB | back to start (+8 MB, +35 MB) |
| PDF, 38 KB files | +459 MB | +33 MB | back to start |
| picture, 2 MB PNGs | +63 MB | +7 MB | +112 MB renderer, not explained |
- A terminal stays live while its tab is one of a pane's last 5, and 4 more are parked (`plugins/core/terminal/live.ts:41`). Ten live terminals are about 750 MB.
- A PDF is an iframe kept while its tab is one of the last 5 (`Workspace.tsx` `TABS_KEPT`). Five are 350 MB.
- Pictures: the renderer was 112 MB higher after closing 6 than before opening them. One run. The JS heap and DOM were back. Likely Chrome's decoded image cache; I did not confirm it.

## Proposals (Lucas's call)
a. Hidden terminals let go of their WebGL renderer and keep their buffer. Recommend: yes. It is half of each terminal's 75 MB (38 MB GPU), and browsers cap WebGL contexts near 16. Cost: a redraw when shown again. Terminal plugin's code, not mine. No picture: nothing changes on screen.
b. Keep at most one hidden PDF alive. Recommend: no. It saves up to 280 MB in the rare case of 5 PDFs in a row, and a PDF shown again would reload at page 1 (the frame's place cannot be read). If memory on a small machine matters more than the place, drop them after 10 minutes hidden.
c. The plugin API could give the editor's file path as a facet, so `editor` extensions need no function per editor. Recommend: later. Change 1 already removes the cost.

## Notes for other streams and owners
- Terminal (plugin): 37 MB renderer + 38 MB GPU per live terminal with 30,000 lines; freed on close. See proposal a.
- claude-code chat (plugin): `useChat.ts:30` builds a new entries array on every message and `Entries.tsx` regroups all of them. Script per streamed update: 2.5 ms at 300 entries, 5.5 at 1,500, 10.0 at 4,000 (task 5.7, 10.0, 15.7 ms). At 30 updates a second and 4,000 entries that is half a core. Entries arrive without limit during a session; only history is paged (300).
- Dictation (`dictation/editor.ts:53`) and companion (`companion/doitline.ts:59`): the theme belongs in a module constant. Harmless now, but each call still builds a module.
- M: your line for B. `FileView.tsx` `Loaded` (526 lines): no measured cost, and a refactor of it needs its own job with tests first; left. The `toLocale*String` and collator sites are in the inbox and properties plugins, none per row in a long list (`Properties.tsx:85` is inside a `useMemo`); left for their owners.
- I: `web/qa/inboxtabs.mjs` failed once in verify ("the last one settled: the sheet closes", line 128) while QA waited 12 s for slots; 6 of 6 passed when repeated alone. Not from this branch: the check is the inbox's session sheet.
- I: `tools/perf/soak.ts` cannot run in a cloud session (no Electron binary, runs as root). A `--browser` mode over Playwright would let cloud jobs use it; `scripts/soak.mjs` is a start.
- J or the ops' owner: `ui.command` with 120 tabs spends 15 ms in one forced layout (`useVirtual`'s `look`, called in a layout effect, `web/src/core/virtual.ts:47`). It is the commit's own layout done early, so I left it.
- X: I could not reproduce 96% CPU for 8 minutes. Ruled out: idle tabs, hidden tabs, live updates, socket reconnects. Not ruled out: a long chat streaming, a terminal flooding, a web page in the browser.

## Pictures (`media/`)
- `note-after-40-opens-hovering-a-task-wide-{before,after}.png`: a plugin's style (Do it) still applies after 40 opens.
- `tab-bar-24-tabs-one-split-wide-{before,after}.png`, `...-bar-only-...`, `tab-bar-hover-card-on-a-tab-wide-...`: the tab bar, identical.
- `note-with-tasks-phone-{before,after}.png`: iPhone 14 size, identical. Not tried on a real phone.
