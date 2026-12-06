Not merged: ready to land on pass/J-browser (15 commits on origin/main 8c6561247; verify passes).
Stream J, the agents' browser. Agents' browser calls now get right 21 of 21 calls they got wrong on the live server (1 of 21 before).
- Main cause of the ~140 "desktop app didn't answer in 90 s" failures, measured: Electron's executeJavaScript waits for the page to finish loading; a page that never does (a chat, a stuck picture) hung every read, wait and evaluate. Agents' calls now run over CDP: read 90 s fail -> 0.0 s.
- A script stuck past 30 s is now stopped. Before, the next call on that page failed after 90 s. Now it answers in 0.1 s.
- act reads `press Enter`, `click Save`, `type e5 hi` and a wrong --role as meant. It acts on a control the page drew again (same role and name).
- evaluate says what the script threw and answers elements, Maps and bigints. It no longer refuses a page that's loading.
- wait takes --selector and a timeout in ms. A text wait that times out says what the page shows. go takes --reload.
- A gone tab says why (closed, or the app restarted) and gives `vau browser open <its address>`.
- Calls made while the desktop app restarts wait up to 45 s for it to come back, instead of failing with "none attached".
- Same tasks, same cost: probe's 44 old rows 58,120 -> 58,120 chars, 11,830 -> 11,812 ms. Model sample: 3 of 3 pass both ways, 88 -> 86 s, 18 -> 17 turns.
- App launch: the main process loads 220 -> 215 KB (budget 219); main is at 219.
- Needs a real Mac: the restart wait during an update, and WhatsApp-like pages.
- Proposals: a per-page state record in agent.ts (stream M's note); the ad-block list build moved to a utilityProcess (stream F's note).
- Notes for B, I, X, the lander: below. Full report: media/report.md on pass/J-media.

# Stream J: the agents' browser

Branch: `pass/J-browser` (15 commits, rebased onto origin/main 8c6561247, stream Q's 76adeb90b kept). Media: `pass/J-media`.
`npm run verify` passes (build, check, launch budget, test_web, test_vault all areas, QA of 11 scripts, smoke). The
three-OS try on the previous head failed only on companion-log, which failed on main then too and is fixed on main now.

## What the live server showed

From `vau activity --action failed` on the M1 (a read, 400 events, Nov 26 to Dec 5), grouped:

| Failure | Count | Cause found |
| --- | --- | --- |
| "the desktop app didn't answer agent:X in 90 s" | ~140 | Electron's `executeJavaScript*` waits for `did-stop-loading`. A page whose main frame never stops loading hangs every call. A script stuck in a loop blocks the page for every later call too. |
| "the expression took over 30 s" | 76 | Same days. The script went on running after the timeout and blocked the page. |
| "no tab N" | 35 | Tabs gone: the desktop app restarted (an update) or the tab closed. The error said neither. |
| "none is attached to this server" | 20 | The desktop app restarting. Calls failed during the seconds it was away. |
| "Unexpected token '<' ... not valid JSON" | 9 | The agent's own script (JSON.parse of an HTML page). It read like an error of the op. A script at 06:00 daily does it. |
| "the page is loading" (evaluate) | 10+ | evaluate refused a page that was loading. |
| act: "press needs a key", "no ref e27 heyvaulty.com", "no ref alice@..." | 5 | The CLI joins extra words into `ref`: `act 3 press Enter` sent Enter as the ref. |
| act: "no button named X" | 10 | A role guessed wrong, or a stale ref after the page drew again. |
| wait `--selector`, `--timeout 5000`; go `--reload` | 4 | Parameters agents guess. |
| "An object could not be cloned", "Script failed to execute" | 3 | evaluate answering a DOM node, or a throw with its message lost. |
| "the tab didn't close" | 7 | close waited 5 s; the page's own close takes up to ~4.5 s plus unload. |
| login: agents.kdbx isn't there | 1 | The error didn't give the next command. |
| Main process: "Object has been destroyed" (pagesteps.ts) | 1 | A step noted as its page closed. |
| Main process: "reading 'executeJavaScriptInIsolatedWorld'" | 23 | electron/webspot.ts, on build 3a2520d: already fixed on main (it guards a missing page). Not mine. |

## Changes, one commit each, with before and after

Measured with `tools/browser-evals/probe.mjs --slow` (no model, a sandbox vault, headless under Xvfb). Before:
origin/main. After: pass/J-browser. Raw outputs: `media/probe-before-origin-main.txt`, `media/probe-after-pass-J-browser.txt`.

![[agent-mistakes-before-after-wide.png]]
Each call agents got wrong live, what it answered before (left) and after (right), with its time.

| Commit | What changes | Before | After |
| --- | --- | --- | --- |
| test(browser-evals): probe tries the calls agents got wrong live | 21 cases from the live failures, plus 3 pages (a redrawn list, a slow page, a page whose picture never loads) | - | - |
| fix(browser): agents' acts read press enter, click save as meant | `press Enter`, `fill e5 bob@...`, `click Save settings`, a wrong --role; a ref drawn again acts on the one same control, else lists the ones like it | 0 of 5 work | 5 of 5 |
| fix(browser): agents' evaluate says what threw and answers any value | evaluate in its own CDP world, REPL mode (statements, await, const declared again) | throw: "Script failed to execute"; element: `{}`; bigint: error | "the expression threw Error: boom"; `"<h2>…</h2>"`; `{"n":"2"}` |
| feat(browser): agents wait for a css selector; go takes --reload | wait `--selector`, timeout over 600 read as ms; go `--reload/--back/--forward` | 3 errors | 3 work |
| fix(browser): a gone tab says why and how to open its page again | the engine remembers closed tabs and its start; the server remembers each tab's last address | "no tab 11: `vau browser tabs` lists them" | "no tab 11: it closed just now, at …/chats: open it again with `vau browser open …/chats`" |
| fix(server): browser calls wait for a restarting desktop app | core/desktopapp.ts `desktopBack`: within 45 s of a detach, a call waits for the app to attach again | fails at once | waits, answers once back (tools/test_desktophost.ts: under 10 s in the test) |
| fix(browser): a step noted as its page closes no longer throws | guard in pagesteps.ts | unhandled rejection | none |
| fix(browser): login without agents' passwords names browser ask | the error ends with `vau browser ask <tab> "Sign in, then click Done"` | no next step | next step |
| fix(browser): agents' calls work on pages that never finish loading | every agent snippet (read, wait, paste, pointer, text lookup, password check) runs over CDP `Runtime.evaluate` in a world of ours, not executeJavaScript; text and selector waits are met once shown; evaluate waits only while the document is parsed | read: fails after 90.0 s; wait text: fails after 5 s; evaluate: refused | read 0.0 s; wait 0.0 s; evaluate 0.0 s |
| fix(browser): a script stuck 30 s is stopped, so its page answers again | `Runtime.terminateExecution` at evaluate's 30 s; page calls give up at 80 s naming `vau browser go N reload` | next read: fails after 90.0 s | 0.1 s |
| fix(browser): read and snapshot try again when the page swaps mid-read | "Render frame was disposed", "target closed": read again once loaded | error | read |
| fix(browser): agents' close waits out a page's unload, then forces it | 6 s, then `wc.close()` | "the tab didn't close" after 5 s | closes |
| fix(server): none attached says when this machine's app left | "(its app here left 3 min ago, and hasn't come back)" | no reason for this machine | its reason |
| fix(browser): the live view reads a selection on a page still loading | live.ts on `inWorld` | hangs on such a page | answers |
| perf(desktop): the app loads only the server's protocol words at launch | DESKTOP_PROTOCOL and LISTENING moved to core/desktopwire.ts (every caller moved, no shim) | desktopMainKB 220 on this branch (219 on main, limit 219) | 215 |

No regression on what already worked: the probe's 44 old rows answer the same 58,120 chars, in 11,830 ms before and
11,812 ms after (same run conditions; under load 25 to 30 the runs ranged 12.6 to 17.4 s both ways).

Model sample (`tools/browser-evals/run.mjs`, personal login, Sonnet medium, mail-find, doc-edit, settings-form, one
run each; `media/evals-*.json`): 3 of 3 pass before and after; 88 -> 86 s; 18 -> 17 turns; 11 -> 11 browser calls;
cost $0.32 -> $0.20 (doc-edit took one turn less). One run each: read it as "not worse", not as a gain.

## The question in the brief: stale refs

When a ref is gone because the page drew its control again, the act now uses the one control on the page with the same
role and name, and says so in its answer ("e19 was drawn again: acted on e26, the same button …"). If several match,
it guesses nothing: the error lists their refs. If none match, it lists the controls with similar names. So no extra
snapshot call either way.

## Needs a real device

- The restart wait during a real update on the M1: whether the app comes back within 45 s (the test uses a fake app).
- WhatsApp Web, the site most failures came from: whether its pages never finish loading (the likely cause) and whether
  read, wait and act are now quick there. The Digest task's `wait --text "Chats"` failures should now either pass or say
  what the page shows (a sign-in page, likely).

## Proposals for Lucas (my recommendation first)

1. Keep agent.ts's per-page state in one record (stream M's note: 9 parallel maps, cleaned by hand at page close).
   Recommend: yes, as its own refactor with a test pinning each map's lifetime. I took no action: every map is cleared
   at page close or is a WeakMap, so there's no leak to fix now.
2. Build the ad-block lists in a utilityProcess (stream F's note: 150 MB for 35 s in the main process, once a day).
   adblock-lists.ts already runs in a worker thread, but a thread shares the main process's memory. Recommend: yes, like
   the passwords process (kdbxproc.ts), so the memory goes back to the system when it ends. Not started here (too big for the time left).
3. An `out` parameter for `browser screenshot` (agents guessed `--out` once). Recommend: no. Writing to a path on the
   server's machine from a read op needs a decision on where it may write.

No UI changed, so there are no before and after screenshots of the app. The table above is the picture.

## Notes for other streams

- B (web rendering): electron/webspot.ts `askPage` uses `executeJavaScriptInIsolatedWorld`, which waits for the main frame
  to stop loading. On a page that never does, `frameIn` always times out, so `drawing()` takes the page for one that
  stopped drawing and hides and shows it. Worth checking for flicker on such pages. `inWorld` (pagetree.ts) is the
  way around it.
- I (tests): web/qa/liveask.mjs:103 `clickIn` reads the frame's box before it's drawn: null under load (failed once in
  verify at load ~20, passed alone in 41 s). It should wait for the frame. companion-log failed on main for a while
  (Dec 5 evening); it passes now.
- X (live errors): the 23 "executeJavaScriptInIsolatedWorld of undefined" are fixed on main already (build 3a2520d is
  old). A daily 06:00 vau script's evaluate fails on JSON.parse of an HTML page (it's signed out, likely); its message
  now says "the expression threw …".
- Q (security): your outsidefetch.ts change is kept as it is; your test and mine sit side by side in
  tools/test/web/browser-agents.ts (a merge conflict, resolved by keeping both).
- M: took nothing from your J note (see proposal 1); `LEGEND` was already gone.
- F: see proposal 2.
- Picture: taken (headless Chromium of the table above). Nothing hung.
