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
