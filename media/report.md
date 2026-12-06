Not merged: ready to land on pass/N-first-run
Stream N, a new user's first hour. 10 commits on origin/main (6458b67), `npm run verify` ok. Pictures: branch `pass/N-media`, folder `media/`.
Changes (before -> after):
1. Layouts: trying 3 layouts in Settings left 3 dead guide tabs -> 0 (Undo and Back to Standard too). QA check in bundles.mjs.
2. Obsidian vault, first open: 2 bookmarks read, 0 pinned -> 2 pinned. Test in start.ts.
3. `vau write <path>` with empty stdin (an agent's shell): 227-byte file emptied, exit 0 -> nothing written, exit 1, says how.
4. `vau mcp` with the server down: 0 replies to initialize, a stack on stderr -> 1 JSON-RPC error saying how to start it.
5. `vau sandbox` on a non-empty folder: 6-line stack trace -> 1 line. `--duration-min` (vau's own help example): refused -> works.
6. Wrong text: graph "1 links" -> "1 link"; Files "1 files" -> "1 file"; empty People "caught up with everyone" -> "No people yet";
   Note dates' line now says what it does; Longform off no longer says "only one draws it"; README names "Settings, Get plugins".
#40 (Longform's folder item): fixed in code, NOT for users. Get plugins installs plugin-compat 1.3.3; the fix is in 1.3.4, untagged.
   Proof: 1.3.3 menu has 11 items, none Longform's; 1.3.4 shows "Create Longform Project", its modal, and writes Index.md. Tag 1.3.4.
Works as promised: 193 sandbox pages at wide dark and phone: 0 errors. Obsidian vault: 69/69 links, 6/6 plugins load, 0 of 69 files changed.
Needs Lucas's call: a new vault in a browser gets no welcome and no Start here (proposal 1); 5 more below.
Needs a real device: the desktop first run (no Electron here), phones (size only, no touch), macOS and Windows.

# Stream N: a new user's first hour

Date: 2026-12-06. Base: origin/main 6458b67. Branch: `pass/N-first-run` (10 commits). Built and verified on Linux (cloud VM, Node 26, headless Chrome).

## How it was walked

- A fresh empty folder served by `server.ts`, opened in a browser (the README's "Run it on a server" path).
- The sandbox (`vau sandbox`), with the repo's `vv` skill and Playwright scripts.
- An Obsidian-shaped vault: 39 notes, 10 daily notes, tasks, attachments, a canvas, `.obsidian/` settings, and 6 real community plugins from their GitHub releases (Longform 2.1.0, Dataview 0.5.68, Tasks 8.7.0, Kanban 2.0.51, Templater 2.27.0, Calendar 1.5.10).
- The CLI and docs as a first agent: 89 commands' `--help`, 249 subcommands, 84 `vau docs` topics, 70 help examples, MCP over stdio.
- Sizes: 1280x800 and 390x844. Light and dark.
- Two Opus finders ran the Obsidian and CLI parts. I checked each finding I fixed or rank high.

## Changes on the branch

| # | Commit | Before | After | Check |
| --- | --- | --- | --- | --- |
| 1 | fix(graph): one link and one file are counted in the singular | "3 files · 1 links", "1 files in your vault" | "10 files · 1 link", "1 file" | pictures 04 |
| 2 | fix(layouts): a layout's guide tab closes when the guide is taken back | 3 layouts tried: 3 tabs saying "This file isn't in the vault any more" | 0 | web/qa/bundles.mjs; pictures 03 |
| 3 | fix(cli): an empty piped vau write no longer empties the file | `vau write x </dev/null`: "Wrote (0 bytes)", exit 0. `vau sandbox <folder with files>`: stack trace | exit 1, one line each | tools/test/vault/coreops.ts |
| 4 | fix(cli): dashed flags reach underscored params | `--duration-min 30` (help's example): "no such parameter". `vau blocks query` (help's example): "no block" | both help examples run | coreops.ts |
| 5 | fix(plugins): Note dates' line says what it does | "A note made in the app, by you or an agent" | "Adds created and updated times to the properties of a note made in the app" | 38 plugin lines read, 1 was wrong |
| 6 | fix(obsidian): a vault's bookmarks stay pinned on its first open | 2 bookmarks, 0 pins (unpinned 28 ms after import) | 2 pins | tools/test/vault/start.ts; pictures 06 |
| 7 | fix(obsidian): turning a plugin off says nothing about two drawing it | toast "Longform: turned off the original, so only one draws it" | no toast | picture 12 |
| 8 | docs(readme): Get plugins is named as Settings names it | "(Plugins, Get)": no such place at desktop size | "(Settings, Get plugins)", in README and the sandbox's Start here | pictures 07 |
| 9 | fix(mcp): vau mcp answers its client when Vaultite isn't running | 0 replies, stack on stderr, exit 0 | 1 JSON-RPC error with the way to start it | coreops.ts |
| 10 | fix(people): an empty People page says there are no people yet | "You're caught up with everyone." with 0 people | "No people yet. Tell Claude about someone, or give a note the property type: person." | pictures 05 |

`npm run verify`: build, check, budget, test_web, test_vault, qa lint, qa (agents, bundles, notedates, onboarding, welcome), smoke: all ok. The 3-OS try (`verify -- --try`) was not run: commits 3, 4 and 9 touch the CLI, so the lander's gate will ask for it.

## Findings

### Blocker

**B1. #40 is still broken for users.** Steps: Settings, Get plugins, install Obsidian plugins, turn Longform on, right-click a folder. The menu has 11 items, none is Longform's (`08-issue40-compat-1.3.3-...png`). Cause: ad2c4b604 has two halves. The app's half is on main. The other half is plugin-compat 1.3.4 (`plugin-compat/index.tsx:555`, `folderMenu`). The newest tag on Vaultite/plugins is `plugin-compat/v1.3.3`. QA passes because it runs the pinned 1.3.4 checkout. With 1.3.4 swapped in: "Create Longform Project" shows, opens its modal, and writes `Projects/Writing/Novel/Harbour Lights/Index.md` (`08-issue40-compat-1.3.4-*.png`). Fix: tag and release plugin-compat 1.3.4, then answer the issue.

### Major

**M1. A new vault in a browser has no welcome and no Start here.** Steps: `VAULTITE_VAULT=<empty folder> npm start`, open it. You get an empty New tab (`01-new-empty-vault-...png`). `setUpNew` applies Standard, which ends the offer (`core/start.ts:94`, `core/bundles.ts:688`). CHANGELOG says "A new vault on the web gets the same card"; `web/qa/bundles.mjs` asserts the opposite. See proposal 1.

**M2. Obsidian bookmarks were unpinned on first open.** Fixed (commit 6).

**M3. What carried over from Obsidian is one 30-second toast.** It says "This vault has 6 plugins from another app: run them here?". It never names Obsidian. It is marked as offered when shown, not when acted on (`plugins/core/other-apps/index.tsx:10-16`), so it never returns (`09-obsidian-second-visit-offer-gone.png`). See proposal 2.

**M4. Kanban's "Create new board" writes the file and opens nothing.** Run twice, it made `Untitled Kanban.md` and `Untitled Kanban 1.md` (`10-kanban-new-board-made-not-opened.png`). Cause is in plugin-compat (`runtime/workspace.ts:244-269`, `:579-582`, `:715-731`): `setViewState` without `active` retargets the note leaf, then `place` no longer finds it. Vaultite/plugins' to fix.

**M5. "Allow it" gives an Obsidian plugin full access in one click.** No dialog, though the row discloses network `*`. Installing the add-on asks nothing either (`11-allow-it-one-click-no-warning.png`). For stream Q.

**M6. With a plugin off, an agent gets no hint to turn it on.** On an empty vault: `vau log` says "no command 'log'"; MCP says "Unknown tool: write_log"; `vau docs logs` still tells you to run `vau log`. After `vau plugin on logs` it works at once. Only the hint is missing (`core/cli.ts:777`). The README's first example ("log a 30 minute run") hits this on any new vault.

**M7. Logs, while off, still writes through `POST /api/logs`** and creates the off plugin's settings file (`plugins/core/logs/plugin.ts:100-112`). For stream M or C.

**M8. `vau` is not on PATH for a source or server install.** The README then says `vau plugin new` and `claude mcp add vaultite -- vau mcp`. Only the desktop app links it (`electron/setup.ts:162,244`). See proposal 3.

**M9. An absolute path becomes a vault path, silently.** `echo x | vau write /tmp/abs.md` wrote `tmp/abs.md` in the vault, exit 0 (`core/files.ts:53`). `vau open` treats the same path as outside the vault.

**M10. No CLI or MCP way to delete a plain file.** `item.delete` handles typed items only and prints "Nothing deleted", exit 0 (`core/coreops/items.ts:65-76`).

### Minor

- **m1.** At desktop size the Plugins page has no way to Get plugins (`07-plugins-page-wide-...png`). The phone has "Yours | Get" (`07-plugins-page-phone-...png`). `web/src/pages/Setup.tsx:42` always passes `view`, which hides the switcher (`Plugins.tsx:348`). For stream S.
- **m2.** Empty People page: no button to add a person; three cards say "tell Claude" even with AI off. Text fixed for the first card only (commit 10).
- **m3.** Obsidian's accent colour and font size are not carried over (`other-apps/settings.ts:205-215`). Dark theme is.
- **m4.** A canvas's file cards are not links: "Outgoing links 0".
- **m5.** A template with `date: {{date}}` in its properties shows in `vau errors` as a server error (`core/yaml.ts:91`). For stream X.
- **m6.** The palette lists two Calendars with the add-on on (Obsidian's and Vaultite's).
- **m7.** Phone: a Dataview table's last columns are cut with no sign it scrolls (`13-phone-dataview-table-cut.png`).
- **m8.** Palette: "light" ranks "Open links in right split" first and "Theme… Dark" last.
- **m9.** Docs name a tool that may not exist: `tasks_list` (`plugins/core/mcp-apps/manifest.json:10`, its AGENTS.md, `skills/vaultite-vault/SKILL.md:38`). It is the Tasks plugin's, which is not installed by default.
- **m10.** Exit codes: help says a wrong command line exits 2. These exit 1: `vau log` without `--area`, `vau service`, `vau sandbox` with no folder.
- **m11.** `vau write <path> "text"` joins the words into the path. The error says "or as an argument".
- **m12.** A wrong `--url` path gives "no command 'read'" (exit 2). `--url example` gives "isn't answering at example".
- **m13.** `vau activity --action failed`, which CLAUDE.md recommends, says "no command": Activity is off, even in the sandbox.
- **m14.** 13 of 70 help examples name files the sandbox lacks (Alice Park; the sandbox has Alice Martin). 54 of 70 ran as written; the two fixed here (commit 4) run now.
- **m15.** README: "node-pty builds with build-essential and python3" looks stale (`.npmrc` runs no scripts; prebuilds ship for linux-x64 and arm64). Not changed: unverified on musl.
- **m16.** README: `vau service install --vault ~/Vault` fails with "no folder" on a fresh machine. It prints "started it" even when systemd fails (`core/service.ts:151-161`, read, not run).
- **m17.** Node 23.6 is the stated minimum; CI runs 26 only, `flake.nix` 24. Untested here.
- **m18.** `vau write` adds `origin: ai` properties without saying so.

### Polish

- **p1.** Sidebar Buttons panel at default width cuts "Open command pal…" (`01-new-empty-vault-...png`).
- **p2.** Every server start prints Node 26's `ExperimentalWarning: localStorage is not available`. For stream C.
- **p3.** The server's start line lists all 81 plugins, off ones too.
- **p4.** Phone: the playground toast covers the Get plugins row while it shows (`15-sandbox-settings-phone.png`).
- **p5.** Screen ("On a Mac, agents can see…") is on by default on Linux.
- **p6.** The add-on's CSS shifts file tree rows about 4 px and adds a "canvas" badge.
- **p7.** Longform's panel leaves Files about 7 rows.
- **p8.** Hotkeys lists "Kanban: Create new board" twice.
- **p9.** `vau blocks <unknown>` printed "did you mean queue?." (fixed in commit 4).
- **p10.** Sandbox Start here: "Dave Kim … every 2 months … 16 d overdue" from Sep 20 on Dec 5. 60 days, not 2 calendar months. Fine, noted.

## Works as promised

- Sandbox: 193 pages opened at 1280 dark and 390 light. 0 page errors, 0 broken text, 0 sideways scroll. Only the People map's tiles failed (the VM's network).
- Empty vault: new note, `[[` link, following a link to a new note, today's daily note, search, quick switcher and palette empty states, split right, graph: all worked, 0 console errors.
- Layouts: Standard, Zen, Research and Browser each apply with one toast and Undo.
- Get plugins: the directory loads; the Obsidian add-on installed from GitHub in the VM.
- Obsidian vault: 69/69 links resolve, 5/5 embeds, 8/8 properties typed right, 4/4 callouts, canvas 4/4 nodes, daily notes follow 3/3 settings, hotkeys 3/3, attachments 2/2 in the right folder, 6/6 plugins load. Opening changed 0 of 69 files; `.obsidian/` 0 files.
- CLI: 89/89 commands' and 249/249 subcommands' `--help` exit 0. 84/84 docs topics. 17/17 repo links in the docs resolve. MCP: 55 tools on the sandbox, 33 on an empty vault. `vau plugin new demo` loads clean.
- README claims not checkable here: "105 of the 126 community plugins" has no source in the repo (6 of 6 tried load); the desktop apps; iCloud; Android.

## Proposals (Lucas's call)

1. **A new vault opened in a browser: show the welcome card and offer Start here.** Recommend yes. Today (`01-new-empty-vault-...png`) the first screen is "Connect your AI" and three buttons. The card exists (`02-welcome-card-from-palette-wide.png`, reached by Show welcome) and the changelog already promises it. Cost: `setUpNew` must not end the offer, and `bundles.mjs`' "opens on Standard, not the welcome" check flips.
2. **Obsidian vault, first open: say "Obsidian" and keep the offer until acted on.** Recommend: mark it offered on Review or dismiss, not on show; name the app in the toast. Before: `06-before-obsidian-...png`, `09-obsidian-second-visit-offer-gone.png`.
3. **Put `vau` on PATH for source and server installs,** or have the README say `node bin/vau` in those blocks. Recommend the README change now; `vau service install` linking it later.
4. **A hint when a command belongs to a plugin that is off:** "Logs is off: `vau plugin on logs`". Recommend yes; it needs the server to list off plugins' commands.
5. **Plugins page at desktop size: a "Get plugins" link.** Recommend the same "Your plugins | Get plugins" switcher the phone has. Stream S's page. Before: `07-plugins-page-wide-...png`; the phone's: `07-plugins-page-phone-...png`.
6. **Empty People page: an "Add a person" button.** Recommend yes. After today's text fix: `05-after-empty-people-no-people-yet.png`.

## Needs a real device

- The desktop first run (Set up Vaultite, the vault picker, permissions): Electron isn't installed in the VM. `web/qa/onboarding.mjs` passed in verify on its virtual display.
- Phone: sizes only (390x844, no touch, desktop Chrome). Commits 1, 2 and 10 change text and tabs a phone shows; untested on a phone.
- macOS and Windows: the CLI commits (3, 4, 9) want the 3-OS try.

## Notes for other streams

- **S:** m1 (no Get plugins from the Plugins page at desktop size); p4.
- **M:** M7 (an off plugin's routes still write); M9; M10; the dead offer path: `markNew` is always undone by `setUpNew` a moment later, so `onboarding.json` only exists when a test writes it.
- **C:** p2, p3.
- **I:** QA runs plugin-compat at a pinned commit newer than any release, so it passed on a fix users don't have (B1). A check that the pin is tagged would catch it. m14, m17.
- **Q:** M5 (one-click full access, no warning; turning a plugin off and on doesn't ask again).
- **X:** m5 (a template's `{{date}}` counted as a server error).
- **J:** none.
- **Vaultite/plugins:** B1 (tag 1.3.4), M4, m6, p6, p7, p8.
- **Off limits, seen only:** the companion is on by default in a new empty vault; the slash menu lists "Companion conversation".
