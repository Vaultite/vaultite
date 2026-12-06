Not merged: ready to land on pass/O-ison
Stream O: one answer to "is this plugin on", and a ratchet on exports no other file names. 6 commits on origin/main 00fffac.
- "Is this plugin on": 6 copies -> 1 (`core/pluginson.ts` `isOn`), pinned by a table of 56 answers taken from the old copies first; all 56 unchanged.
- `config("plugins")` reads: 24 -> 2 by my count, the audit said 25 (one inside `Vault.pluginsConfig()`, one in bundles that rewrites the raw lists).
- `Vault.switchedOff()` on an unchanged config: 1,400 ns -> 37 ns a call (it parsed plugins.json every call); after a config change 11 us -> 23 us, once.
- Exports no other file names: 419 on main -> 178; the ratchet in `npm run check` fails on a new one and names the two fixes.
- Truly dead among the 241 dropped: 2 types, deleted. The rest were used in their own file.
- Launch JS: +820 bytes (3,126,753 -> 3,127,573). Main sits 31 bytes under its limit, so commit 6 raises it by 1 KB. Your call (proposal 1).
- No user-visible change: Plugins page pixel-identical before and after, wide and phone; `plugin.list` says 66 of 81 on both.
- verify: build, check, budget, test_web, test_lint, test_vault, smoke pass. QA 65 of 66 scripts pass; `bases` (map pins) fails on untouched main in this VM too (no WebGL).
- Five places still answer differently, each behind a named option: questions 1 to 5 below, my recommendation first.
- Needs a real device: nothing.
- Not tried on Windows or macOS (`verify --try` pushes a try/ branch; I pushed only the two pass/ branches).
- Full detail below.

## The branch

`pass/O-ison`, rebased onto origin/main 00fffac, six commits, each droppable from the end:

1. `test(plugins): pin the six answers` - the table, run against the old copies. Its casts go in commit 2.
2. `refactor(plugins): one isOn ... on the server` - `core/pluginson.ts`, `core/contracts/plugins.ts`, five copies and 22 config reads moved.
3. `chore(check): the ratchet refuses a new export no other file names` - `tools/ratchet/exports.ts`, 6 tests in `tools/test_lint.ts`, one row in CLAUDE.md's table.
4. `refactor: 241 names only their own file uses are no longer exported`.
5. `refactor(plugins): the web asks the server's isOn` - the sixth copy.
6. `perf(budget): 1 KB of launch JS` - `webEagerJsKB` 3053 -> 3054. Goes with commit 5: drop both or neither.

No CHANGELOG line: nothing a user sees changed.

## What was built

- `core/pluginson.ts`: `isOn(plugin, conf, all, options)`, `switchedOn`, `optsIn`, `switchableOf`. No Node, no zod: the web imports it.
- `core/contracts/plugins.ts`: the zod `PluginsConfig`. It lives apart from `pluginson.ts`, not in it as the brief said: the launch budget checks that zod isn't loaded before drawing, and a schema beside `isOn` would have pulled it in.
- `Vault.pluginsConfig()`: plugins.json parsed once per change, typed. The lists are always string arrays, `ai` always a boolean.
- The pin: `tools/test/web/plugins-on.ts` and `plugins-on.json`. 14 made-up plugins, 7 plugins.json files, 7 askers, plus 6 rows only the web answers (approval, problems, safe mode, a shared page, a preview, a host's plugins). The web's functions run from their source text, as Node can't load that module.

## Questions for Lucas: where the copies differ

Each is kept as it was, behind a named option of `WhereAnswersStillDiffer`. Deciding one means deleting its name.

1. An opt-in plugin listed in both `enabled` and `disabled` (`optInListedBothWays: "off"`).
   Today: the server's `switchedOff` and the pages key say off; `vau plugins`, the app, the vault plugin loader and bundles say on.
   Recommend: on everywhere. `tidyPluginLists` already resolves it that way at start, so this is only a hand edit or a sync while running.
   Change for a user: in that state the plugin's server half runs, matching the switch they see.
2. Two plugins that require each other (`requiringInACircle: "on"`).
   Today: `switchedOff` keeps both on; `vau plugins` and the app say both off.
   Recommend: off everywhere, and a rule in `npm run check` that refuses a circle. 0 of the 81 shipped manifests have one, so nothing changes today.
3. A vault plugin not in `enabled` (`aVaultPluginOptsIn: false`, in `Vault.switchedOff`).
   Today: `switchedOff` treats a vault plugin as on by default; it is right only because one that isn't enabled is never loaded. Between the switch going off and the unload, the server says on and the app says off.
   Recommend: opt-in on the server too. Change: its routes and services stop at the switch, not a moment later.
4. What a vault plugin requires (`requires: "unasked"`, in `VaultPlugins.enabled`).
   Today: a vault plugin loads and its hooks run though a plugin it requires is off; the app and `vau plugins` show it off.
   Recommend: follow `requires`. Change: its code no longer runs while what it needs is off.
5. Approval on this machine: only the app checks it.
   Today: `plugin.list` subtracts `waiting` by hand; the other six ops that ask (`context`, `ai` twice, `which`, `panels`, `newtab`) call a vault plugin on while it still waits to be allowed.
   Recommend: pass `waiting` as `isOn`'s `own` in `onOff`, one place. Change: `vau which`, panels and new-tab sections stop listing a plugin that isn't allowed yet.

Smaller, same kind: bundles and the pages key ask the switch without `alwaysOn`, so an always-on plugin left in `disabled` reads as off in a bundle's comparison. Recommend passing it; no user would see it today.

## Proposals

1. The 1 KB (commits 5 and 6). Recommend: take it. It buys one function and one table for both sides; the web's own copy is where "only the web checks approval" came from. If not: drop 5 and 6, the server keeps its one answer and the web its copy, still pinned by the table. Before and after pictures are identical by design: `plugins-page-wide-before.png`, `plugins-page-wide-after.png`, `plugins-page-phone-before.png`, `plugins-page-phone-after.png`.
2. The launch limit has 31 bytes of room on main. Any stream that adds a line to the web's start fails verify. Recommend a deliberate trim or a deliberate raise, by whoever owns the budget.

## The ratchet, as built

- It counts by text: an export is flagged when no other code file contains its name as a word. So a name another file mentions only in a comment passes; that errs toward silence.
- Whole tree, against the merge base, like the lint ratchet: no baseline file, so two streams lowering it never conflict.
- Left alone: `web/src/api.ts`, `core/{plugins,vault,client,timeline,agents,layout}.ts`, a plugin's `plugin|index|import|cli` entry, modules a manifest lists in `exports`, `tools/fixtures/`, `tools/test/agentkit.ts`, vendored code, `.d.ts`.
- Costs 1.2 s a side, 3.3 s for the whole ratchet (was about 1 s).
- It sees only the first name of `export const A = 1, B = 2`.
- The audit's 430 was 435 by this count before the `.d.ts`, vendored and manifest fixes, 419 after.

The 178 left, by owner: companion 67, electron/browser 26, core/desktop 24, terminal 21, web-viewer 19, claude-code 11, the rest 10. Each is a one-word fix: run `node tools/ratchet.ts` after dropping one to see the count.

## Notes for other streams

- I (tests, CI): `web/qa/bases.mjs` "map: a pin per place" fails in a cloud session on untouched main (505b8f1 and 27f3406): the VM's Chrome draws no WebGL with `qa.mjs`'s swiftshader flags. `tools/test/vault/requests.ts` "owner's machines" failed once in a full verify and passes alone (0.7 s). `inboxtabs` QA failed once under load, passed on rerun. verify's QA stage ran out of its 478 s twice here with 46 scripts unrun; I ran them by hand (43 of 43 pass).
- I: `tools/try.ts:15` `JOB_MIN` and `SURFACES_JOB_MIN` are exported and read nowhere.
- T, D, J, H and the companion's owners: the ratchet now fails a new export no other file names. Your folders hold 168 of the 178 left; I didn't touch them.
- P (official plugins): a module another repository imports must be in its manifest's `exports`, or the ratchet will ask for its `export` to go.
- S (settings): untouched. `web/src/pages` `PluginRow` lost its `export` (only its own file uses it).

## How the numbers were made

- Copies and answers: `node tools/test_web.ts plugins-on`, 56 checks, first on main's code (commit 1), then after each move.
- `switchedOff`: 81 made-up plugins, 200,000 calls on a warm memo, 2,000 cold; main in a spare worktree, two runs each (1,455 and 1,333 ns; 36.8 and 37.5 ns).
- Exports: `exportsNoOtherFileNames` over `git ls-tree` of origin/main and of the branch.
- Launch JS: `tools/perf/startup.ts` and the summed bytes of index.html's eager scripts, main built in a spare worktree.
- Pictures: `vau sandbox` vaults, one server per side on ports 8811 and 8812, headless Chrome at 1440x900 and 390x844, `cmp` on the PNGs.
