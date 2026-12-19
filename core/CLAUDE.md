# Notes for `core/`

## The vault
- The only store. The server indexes every Markdown file in memory (`vault.ts`), re-reads changed files before each
  request, and API writes go straight to the files. Back it up before bulk changes.
- A file an agent wrote straight to disk is in the index by its next request: never weaken that. The app's own
  requests trust the watcher between walks (`Vault.vouched`: 10 s, or 50 walks' time on a vault whose walk is slow);
  any other waits for the watcher's word that it told of everything written so far (`Vault.drain`: at once on Linux, an
  echo file heard on macOS and Windows, `Live.echo`), and walks the vault only when that word doesn't come. A symlink
  the walk followed has a watcher of its own (`linkwatch.ts`). An op that reads and writes no vault file says
  `sync: false`: no look at the vault, never held. A read op never calls `vault.sync()` itself: its request synced it.
- What changes the index's right answer with no file event the watcher tells (kinds, a watcher that can't say which
  file) says so through one door, `Vault.stale(why)`: the next request walks. Never a walk of your own where it
  changed; `tools/test/vault/stale.ts` has a check per way, and a new way gets one.
- Folders are the user's: reorganizing must break nothing. A file's kind is its `type:` wherever it is
  (`Vault.kindFor`); a kind's `folder` is only where new files go by default. Find files by type, plugin, id or
  `homeOf`, never by a hard-coded path like `People/...`.
- Caches key on `vault.version` (files) and `vault.settingsVersion` (`.vaultite/`). A cache that depends on anything else
  (the clock, live data) keys on that too.
- The server runs in a browser too (`web/demo/CLAUDE.md`): a new `node:` module or native package needs an alias in
  `vite.demo.config.ts`, or the demo build breaks.

## Writes
- Small edits, never rewrites (`textedit.ts`, shared with the editor): `Vault.save` applies only the difference
  (changed frontmatter lines, the body as a 3-way merge) and writes nothing when nothing changed. What can't apply as a
  small edit is a 409 (`ConflictError`). A cleared value keeps its key, empty, as Obsidian does.
- Reading never writes: a kind's `fill` (ids, dates) runs only on the app's own writes (`Vault.fillIn`), so two servers
  on one iCloud vault can't loop.
- A kind's `render` is faithful: render(parse(file)) == file (People keeps each timeline line's source, `_src`, and lines
  it can't read, `_raw`). Keys starting with `_` are private: the API strips them.
- Parse leniently, write canonically: people edit by hand. Frontmatter is read and written like PyYAML (YAML 1.1:
  `23:15` is a number, `07:15` text; `yaml.ts`), so files look the same whoever wrote them.
- The app writes nothing outside `.vaultite/` on its own (`writegate.ts`). A request (the app, the CLI, an agent) is
  the user's. A plugin acting on its own (jobs, hooks, timers, a vault plugin's hook commands) writes outside only where
  its manifest's `writes` declares and the user allowed (`grants.ts`). A new background writer declares `writes`, and
  goes through the gate, never around it with `byUser`.

## Operations
- Everything an agent, a script or a plugin can do is an op (`ops.ts`, the `Op` type; the core's in `coreops/`). From
  the one catalog come `POST /api/ops/<id>`, `vau`, the MCP tools and the docs. Defaults (ids, slugs, `source`) live in
  the op, never in a client.
- An op's error names a parameter in backticks ("say which with `from`"): `vau` shows only those, and a check's
  problems' leading names, as flags.
- An op keeps its request (`{http}`) so the routes it calls apply their owner checks: pass it whenever calling a route
  in-process. Every API call (HTTP, ops' `ctx.api`, `plugin.host.api`, bundles) goes through one path (`App.respond`), and
  writes run under `App.hold` (reentrant): call `run`, `callOp` and the API outside any raw `vault.lock`, or they wait
  on themselves.
- What only the app's source knows (palette commands, panels, page icons) is read in `appsource.ts`: keep it greppable.
- `API_VERSION` (`version.ts`) goes up when the plugin API gains what a plugin may need: one using it says that
  `apiVersion`, and an older app tells the user to update (note it in CHANGELOG.md). Plugins written for older ones keep
  running: a renamed definition key stays readable by its earlier name (`withEarlierNames`, web/src/core/regions.ts).
  `MIN_API_VERSION` goes up only when old ones can't load.

## Files
- Binary formats a plugin draws are untrusted: a Word document draws in a shadow root, a book's pages are cleaned of
  scripts and get a CSP, a deck's renderer escapes its text. Keep it so when updating those libraries.
- Moves through the API update `[[links]]` and what plugins keep (`plugin.onMove`); renames by hand don't.
- The vault's own AGENTS.md and CLAUDE.md are the user's: Agent files adds one pointer line, only when allowed.
- `POST /api/file/open` answers only this machine (loopback, no proxy headers, the app's Origin).

## Updates
- `update/` is the one update engine, with no Electron in it: the service's hosts (`update/servicestore.ts` on its
  root store, run through `bin/vaultite-server`, macOS and Linux (a shim that never changes in its checkout: the
  launcher it runs, `bin/vaultite-launch.mjs`, is the current root's); `selfupdate.ts`, its checkout in place, Windows and
  older installs) and the desktop app's (`electron/storehost.ts`, on the root store where its marker is) drive it.
  What only one host needs goes in that host. A server run from a root keeps its LOCAL in the checkout (data/).
- A store root (`update/store.ts`) is read-only once made, and its `node_modules` is a deps set shared by every root
  of the same package-lock.json: never install or write in a root (a new lock makes a new set). Only builds' caches in
  a set (`.tmp`, `.vite`) stay writable.
- The store's layout and pointers are what `electron/shell/roots.mjs` reads and enforces (in the store, the user's,
  0555, the same fingerprint): change them together, and know a change to roots.mjs is a new shell.
- A commit is marked bad only for what its own code did: a build stopped, timed out or cut by the machine's sleep, or an
  install offline, is tried again at the next look (`prepare`, store.ts). Limits count time awake (`update/awake.ts`).
- `update/plan.ts` decides what a new root restarts: whatever isn't known (a commit's changes, the graph, a fingerprint)
  takes the heavier action.
- The service's launcher (`bin/vaultite-launch.mjs`) runs current; once its server stopped as it started 3 times, good,
  to tell its code from this machine's: current is bad once good starts fine after it. When good fails too (the vault
  unreadable, the load), it's the machine's trouble: none is marked bad, and each start waits longer, never past a
  watchdog's 3 missed minutes. VAULTITE_SERVICE tells the server a service manager restarts it (`core/watchdog.ts`).
- A guard outside a service reads `GET /api/health` (it answers before the vault is read), sends a hung server SIGUSR2,
  gives it 10 s to write its report, and waits longer than `core/watchdog.ts`' own limits before restarting it.
- The store's gc keeps current, good, a root made in the last 10 minutes (about to be current) and every root a live
  process leased (`update/lease.ts`: the keepers, the app's servers and main): whatever runs from a root leases it.
- A server following a branch restarts for updates at most every `RESTART_EVERY` (updater.ts): a commit that restarts
  waits unbuilt, and goes in with what landed meanwhile. `vau update` waits the same.
- A host's own CI gate (`ci`: the desktop app's, storepolicy.ts) needs no GitHub origin; the default asks GitHub.
