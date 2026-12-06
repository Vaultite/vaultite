# Stream Q (security): report

Not merged: ready to land on pass/Q-security.

Branch `pass/Q-security`: 15 commits on origin/main 7739abd, one per finding, each with a test that fails without it
(21 new checks). `npm run verify` passes (build, check, test_web, test_vault all areas, qa 7/7, smoke);
`node tools/test_sync.ts` passes (172 checks). Not tried on macOS or Windows (no try branch pushed from this session).

Reviewed: 5 audits (file paths; XSS and CSP; what a vault can run; share, relay, MCP and Connect; secrets, SSRF,
updater, agents' browser). The request gate (CSRF, DNS rebinding, WebSocket origin, CORS) held: 0 findings.
Fixed: 2 critical, 7 high, 5 lower. Held back: 17 findings I did not fix (areas at the end of my last message).

## Changes (before -> after)

1. Files elsewhere on this machine (critical). `file`, `file/info`, `outside/list`, `outside/allow`, `ui.open` and the
   raw file route answered anyone who reached the server: 8 of 8 calls from a tailnet stranger or Connect without owner
   tools answered 200 -> 0 of 8 (403). The owner: 200 before and after.
2. Kept state (critical). `kept.set` over Connect could replace a coding thread's folder, where git then ran a program
   a planted config named: the kept ops (set, get, list) ran for a stranger -> all refused. An owner's op by its CLI name
   (`settings set`): ran -> refused. The machines list over Connect: written -> 403. A lookalike repository in the
   vault: its program ran -> did not (`safe.bareRepository=explicit`).
3. Links (high). A link in a synced vault to `.vaultite`, `.claude`, `.git` or out of the vault was followed by name:
   followed -> refused (3 new checks). Cost per path check: 4.74 us -> 9.89 us (existing file).
4. Device sync (high). A forged version naming `../`, `.GIT/`, an absolute path or a path as a blob id: 7 of 7
   received -> 0 of 7.
5. Books (high). A crafted EPUB page ran script in the app on a click: 3 of 4 crafted pages -> 0 of 4 (headless
   Chrome). Pictures: `book-page-drawing-runs-script-before.png`, `book-page-drawing-no-script-after.png`.
6. Owner-only tools through a note's `block-mcp-app` (high): 6 of 6 owner read tools ran for any reader -> 0 of 6.
7. Keys in events (high). `op.done` carried an op's key parameter in full to anyone listening: 1 of 1 -> 0
   (`"(given)"`).
8. Plugin updates by sync (high). A synced lock naming a branch or a git option was taken as a release: 2 of 2 taken
   -> 0 of 2. Rollback and folder update re-allow only from the allowed source.
9. Agents' browser download for an outside agent (high, suspected). A redirect or a public name to this machine was
   followed: 9 of 9 crafted addresses would be asked -> 0 of 9 (unit test with fakes).
10. Restore a setup (medium). `previous.json` naming a path out of `.vaultite`: written -> skipped (1 of 1).
11. File types that run when opened from a link: 19 more extensions shown in their folder, not opened.
12. A character reference past U+10FFFF threw in the sanitizer and blanked the note: 1 throw -> 0.
13. dompurify 3.4.17 -> 3.5.0: `npm audit` 12 (1 high) -> 11 (0 high). The 11 left are electron-builder's, dev only.

14. From stream M: Claude Code's `chats.json` was written over in place, so a write cut off left it unreadable and all
    open sessions (up to 300) were forgotten: written in place 1 of 1 saves -> 0 (replaced whole, `writeAtomic`).

## From stream M's notes

- Took: `claude-code/chat.ts:168-176`, the non-atomic `chats.json` (item 14). A real bug, durability more than security.
- Left: the 6 other hand-made stores (finding 7). None is a security boundary; folding 7 stores into one is M's
  refactor, and a cut-off write there loses a last session or a cache, not 300 sessions.
- Left: `electron/handle.ts:22` (`as never[]` over 146 handlers). The sender is checked first (`who`: only the app's own
  pages), so this is a typing gap, not a hole I could show. A typed IPC contract is a proposal for M or J.

## Needs a real device

- Item 9: the fix sits behind Electron's `session.fetch` and `resolveHost`. Tested with fakes only. Ask an outside
  agent to download a public PDF and one behind a redirect.
- Item 5: open 2 or 3 real EPUBs in the reader. Fixed-layout books and books with SVG cover pages are the risk: a
  drawing page is now wrapped in an HTML page.
- Item 3: the link tests ran on Linux only. Windows junctions and macOS case-insensitive names need the 3-OS try.
- Item 1: drag a folder into the desktop app and `vau open ~/Projects` on the owner's machine: both should still work.

## Proposals (Lucas's call)

1. A script CSP for the owner app. Recommend: yes, report-only first for a week. Today the server sets only
   `frame-ancestors`. Cost: plugins' inline scripts need a nonce.
2. Sign desktop updates on Windows and Linux, and stop the macOS fallback to ad hoc signing. Recommend: yes for macOS
   now (fail the build), Windows and Linux when certificates exist.
3. A confirm before the desktop opens a `file:` link outside the vault. Recommend: yes, once per folder. It changes a
   behaviour you designed, so it is not in the branch.
4. A trust step before a vault's own agent settings are used by chats on a new machine, as vault plugins have.
   Recommend: yes.
5. Add `plugin.grant`, `plugin.disable` and `ai.set` to the public MCP's asked-first list, and drop `dispatch.run`
   from it (no such op). Recommend: yes. One line each.

## Notes for other streams

- J (agents' browser): item 9 touches `electron/browser/agentrun.ts` and adds `electron/browser/outsidefetch.ts`.
  One more finding in your area is held back (medium).
- S (settings, where AI lives): two held-back findings are about settings that sync with the vault (high, medium).
- X (errors on the live server): the server log keeps query strings. Some carry one-time values. Low.
- M (structure): `SECURITY.md` says Browser pages have no preload. They have one.
- I (tests and CI): the ratchet counts every comment line in a touched file, so a fix cannot keep one new comment.
  `tools/test_sync.ts` is not in verify's stages for a `core/syncengine.ts` change.
- Companion (off limits, reported only): 2 findings held back (medium, low).

# Second round: the 17 held-back findings (`pass/Q2-security`)

Branch `pass/Q2-security`, 11 commits on main at `6458b67` (the first round landed as `76adeb9`). Not merged.
`npm run verify`: ok (build, check, budget, test_web, test_vault, qa 8 runs). `tools/test_sync.ts`: 172 checks
passed. `tools/test_machines.ts`: ok. Each fix has a test that I ran without the fix and saw fail.

Of 17: 9 fixed, 2 partly fixed, 4 proposals (not fixed), 2 off limits (reported only).

| # | Area | Severity | State | Commit | New checks |
| --- | --- | --- | --- | --- | --- |
| 1 | Machines' names from a synced vault | high | fixed | `8e64fd3` | 1 |
| 2 | Chats and a folder's own agent settings | high | proposal | | |
| 3 | Vault plugins' approval | medium | fixed | `69503ac` | 1 |
| 4 | Watches from a synced vault | medium | fixed | `54fc083` | 2 |
| 5 | `.html` pages | medium | partly fixed | `989ff7c` | 3 |
| 6 | Desktop `file:` links | medium | proposal | | |
| 7 | Agents' browser, requests inside | medium | fixed | `0c8305e` | 1 |
| 8 | Companion settings | medium | off limits | | |
| 9 | Served vault files, cross-site | low | proposal | | |
| 10 | Thumbnails | low | fixed | `dbf64fd` | 1 |
| 11 | `obsidian://` links and vimrc | low | partly fixed | `4dd759c` | 1 |
| 12 | Query regular expressions | low | fixed | `bd65bce` | 1 |
| 13 | Public MCP limits | low | fixed | `52f257f` | 1 |
| 14 | An ended share's open page | low | fixed | `5c03b3d` | 1 |
| 15 | One-time values in the server log | low | fixed | `51ef29b` | 1 |
| 16 | Updater's trust | low | proposal | | |
| 17 | Companion's git | low | off limits | | |

## What each fix changes, before and after

1. Machines. Before: any name ending `.ts.net` counted as a machine of the tailnet, 1 check (the suffix). After: 2
   checks, the suffix and where the name resolves; a name that resolves off the tailnet (another tailnet's Funnel)
   is shown offline, "its name leads off the tailnet", and sync skips it. The answer is cached 60 s. A name that
   does not resolve behaves as before, so your own machines reach each other as they did (0 changes to a tailnet
   address, MagicDNS name, or `--url`).
3. Vault plugins. Before: a yes covered the plugin's own files, 0 of the packages beside them. After: the folders
   and files a command loads from beside its code (`node_modules`, `.venv`, `.npmrc`, `.env` and the like) are
   part of the yes; a change there makes the command wait for a new yes. A run's own cache (`.cache`,
   `__pycache__`) does not count.
4. Watches. Before: a watch file that arrived by sync had its page opened on the next tick. After: a page is opened
   only for a watch asked for through this server (0 for one that arrived on disk or whose address changed there).
   Watches already in the vault on the first tick after the update are kept (adopted once).
5. `.html` pages. Before: the yes to "ask Claude" was kept by path, so new content at the same path had it. After:
   it is kept by content (a hash); the page's own save and a move keep it, a replacement on disk asks again. Not
   closed: a page's reads across the vault (proposal 3), and one outbound channel that the browser does not let a
   page's policy close (I measured it in headless Chrome: the policy line for it is ignored, 0 effect).
7. Agents' browser. Before: an outside agent's page was asked about for 1 kind of request (frames). After: every
   kind (scripts, pictures, fetches, sockets; http, https, ws, wss) is refused when it points inside.
10. Thumbnails. Before: ImageMagick chose a decoder by the file's content. After: by its extension, for the picture
    types only; a drawing (SVG) or an unknown type is never given to it (0 files).
11. `obsidian://new`. Before: a clicked link could name a hidden file. After: 0 hidden files and 0 paths outside the
    vault. The vimrc part is left: its commands are keymaps you designed.
12. Query. Before: a regular expression that backtracks without end held the server until it finished (no limit).
    After: stopped at 50 ms, said once for all its rows, and not run again.
13. Public MCP. Before: 50 pending sign-ins in all, any one address could hold all 50, and the caller's own header
    named the address. After: 5 per address (50 in all), and the relay's word counts first. Main has since gated
    the AI switch itself (`936ceac`), so my line for it was dropped in the rebase.
14. Shares. Before: a guest's open page kept its socket after the share expired or was taken back (no end). After:
    the next change they send is refused and the socket closed (code 4003); 0 changes land.
15. Server log. Before: a call's whole address was logged, 4 kinds of one-time value with it (`token`, `grant`,
    `code`, `key`). After: those 4 are written as `...`; the path and the other parameters stay.

## Needs a real device

- 1: on the real tailnet, check the Machines list shows every machine online as before (the test uses a fake
  resolver).
- 7: in the desktop app, an outside agent's page with a picture or script from a local address (tested with fakes).
- 10: thumbnails on Linux and Windows with the ImageMagick installed there (the 3-OS try).
- 3: a vault plugin with Python packages on macOS (the test covers `node_modules`).
- The branch is OS-sensitive by verify's word: `npm run verify -- --try` before it lands. I did not run it.

## Proposals from this round (Lucas's call)

1. (2) A trust step before a chat uses a folder's own agent settings on a machine that never saw the folder.
   Recommend: yes. Not done because it would change what chats load on your machines today.
2. (6) A confirm before the desktop opens a `file:` link outside the vault. Recommend: yes, once per folder.
3. (5) A page reads only its own folder unless you say so. Recommend: yes, with a prompt as for "ask Claude".
4. (9) A token per page for the vault files it is served. Recommend: later; it needs a design.
5. (16) Sign updates on Windows and Linux, and verify commits' signatures in the updater. Recommend: yes when the
   certificates exist. The macOS release already fails without a Developer ID (checked: `electron/sign.cjs`).

## Environment

The `bases` QA draws a map whose style comes from `tiles.openfreemap.org`. The cloud environment refused that host
(403), so the run failed with and without my changes (2 of 2 runs). The host was added to the environment's allowed
list and the run passes (1 of 1). A QA that needs the internet fails the same way for every cloud session: for
stream I.
