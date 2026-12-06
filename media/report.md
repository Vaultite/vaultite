Not merged: ready to land on pass/Z-settled
Stream Z, the small settled ones. 8 commits on origin/main e116c6c. The first 5 land without Lucas's word; the last 3 (A3, A4, A5) are his call.
- A1 an opt-in plugin in both lists: 2 of 7 askers said off (the server's `switchedOff`, the pages key) -> 0. On everywhere.
- A2 two that require each other: 2 of 7 askers said on -> 0. `npm run check` refuses a circle: 0 in the 81 shipped manifests.
- Always-on in bundles and the pages key: a bundle saved with an always-on plugin in `disabled` lost its settings (0 kept -> kept).
- B asked-first list: 11 names, 0 checked -> 14 names, 14 checked. `plugin.disable`, `plugin.grant`, `ai.set` added.
- B, not as briefed: `dispatch.run` stays. The op exists (Vaultite/plugins `dispatch/plugin.ts:70`). Dropping it removed the feature: QA `mcppublic` went 3 checks red.
- Dry run for A3 to A5: `vau plugins --json | node tools/plugins_dryrun.ts`, or `node tools/plugins_dryrun.ts <vault>`. Healthy sandbox with 8 official plugins on: "none" for all three.
- A4 on a made-unhealthy sandbox (Logs, Daily notes, Cursor off): 4 vault plugins ran while shown off (Health, Learning, Today, Grok Bot) -> 0.
- A5 same sandbox: `vau context` called a plugin not yet allowed on -> off. A3: nothing changes at rest (the 2 it names were already unloaded).
- `WhereAnswersStillDiffer`: 4 options -> 2 after the first part -> 0 and the type gone after A5.
- Cost: launch JS 2995 KB -> 2995 KB. `VaultPlugins.heard` 0.50 us -> 1.58 us a vault event with 12 vault plugins (A4 only).
- Plugins page pixel-identical before and after, wide and phone (`cmp`). verify passes at the tip and at the first part's tip (3d9a015).
- Not tried on Windows or macOS: `verify --try` pushes a try/ branch, and I pushed only the two pass/ branches. Needs a real device: nothing.
- Full detail below.

## The branch

`pass/Z-settled`, rebased onto origin/main e116c6c. Each commit has its failing-first test and can be dropped from the end.

Lands without Lucas's word:
1. `0529fbf fix(plugins): an opt-in plugin listed on and off is on everywhere` (A1). Deletes `optInListedBothWays`.
2. `c03cd52 fix(plugins): two that require each other are off everywhere` (A2). Deletes `requiringInACircle`; adds `requiringInACircle()` in `core/rules.ts` and its rule in `tools/check_plugins.ts`.
3. `bac585b fix(bundles): an always-on plugin left in disabled reads as on`.
4. `ba1759d fix(mcp): turning a plugin off, grants and Use AI ask first` (B).
5. `3d9a015 chore(tools): a dry run of three changes to which plugins are on`. The decision aid. Land it or not; nothing ships with it.

Lucas's call, in this order:
6. `9b410f0 fix(plugins): a vault plugin not in enabled is off on the server too` (A3). Deletes `aVaultPluginOptsIn`.
7. `2758c88 fix(plugins): a vault plugin stops while one it requires is off` (A4). Deletes `requires: "unasked"`.
8. `4d4d67b fix(plugins): one not yet allowed is off for every op that asks` (A5). `own` becomes a plain argument of `isOn`; the type is gone.

CHANGELOG: one line for 1 to 3 together, one for B, one each for A3, A4, A5 (so a dropped commit drops its line).

## Each change, with numbers

- A1. Pinned table `tools/test/web/plugins-on.json`, row "opt-ins in both lists": `Vault.switchedOff` and `App.onKey` now agree with the other five askers. 2 answers changed, 54 unchanged.
- A1 found two tests that turned an opt-in plugin off by adding it to `disabled` (`pages`, `note-dates`). That is the hand-edit case, now read as on. Both now take it out of `enabled`, as the switch does.
- A2. 14 answers changed (both loop plugins leave `switchedOff` and the key in all 7 rows). 3 new checks on the circle finder. A vault with two plugins requiring each other: `check_plugins <vault>` exit 0 -> exit 1, naming `aa > bb > aa`.
- Always-on. 1 new check in `tools/test/vault/bundles.ts`: `errors` in `disabled`, `keep_days: 7`, save a bundle: the setting was dropped, now kept. 1 pinned answer changed.
- B. 3 new checks in `tools/test/vault/mcp.ts` (487 -> 490 in the area). The rule runs in `npm run check` and, with a Vaultite/plugins checkout beside, reads the plugin's source for the op's name.
- Dry run. 5 checks. Output is 7 lines.
- A3. 10 pinned answers changed: `switchedOff` now equals the ops' answer in all 7 rows.
- A4. 3 new checks. `VaultPlugins.enabled()` 11.5 us -> 15.0 us a call (mean of 2 runs each).
- A5. 2 new checks. `plugin.list` no longer subtracts `waiting` by hand; `plugin.enable` re-reads the list after allowing.
- Pinned checks in `plugins-on`: 56 on main -> 64 after the first part -> 69 at the tip.

## B: why dispatch.run stays (for Lucas and stream Q)

- Q's report said "no such op". True of this repo only. Dispatch moved to Vaultite/plugins (`core/migrations.ts` MOVED) and still defines `dispatch.run`.
- The list does two jobs in `plugins/core/mcp/public.ts`: it asks first, and it is what offers an owner-only op to an internet app after the yes. Off the list, `dispatch.run` answers "only for this machine's owner".
- So dropping it is safe but removes a shipped feature (CHANGELOG: "ChatGPT and Claude can hand a note to Claude Code on your Mac"). `web/qa/mcppublic.mjs` holds it: 3 checks failed when my first cut missed the offer.
- What I did: `dispatch.run` sits in `GATED_IN_MOVED_PLUGINS`, one lookup (`askedFirst`) serves the gate and the offer, and the check accepts a name there only if its plugin is in MOVED.
- If Lucas does want Dispatch off the public MCP, that is one line, and a CHANGELOG line saying so.

## A3, A4, A5: what lets Lucas decide

Run on the real server: `vau plugins --json | node tools/plugins_dryrun.ts`. It changes nothing. From files only (approval unknown): `node tools/plugins_dryrun.ts <vault folder>`.

Recommendation first: take all three. Each makes the server agree with what the app already shows.

- A3. Recommend yes. At rest nothing changes: a vault plugin that isn't on isn't loaded. The change is the moment between the switch and the unload. The dry run lists switched-off vault plugins for completeness.
- A4. Recommend yes, and it is the one with a real effect. Today a vault plugin whose required plugin is off still loads: its hooks, jobs, routes and ops run, while its switch shows off with "needs Logs". After: it doesn't load, and isn't auto-updated, until what it needs is on.
- A5. Recommend yes. Only agents see it: `vau context`, `vau which`, `vau panels`, new-tab sections stop calling a not-yet-allowed plugin on. `vau plugins` already said it waits.

What the official plugins (Vaultite/plugins at QA's pin d0d5de2) would see. 7 of them require another plugin:
- Dispatch requires Terminal. Terminal is always on. Never affected.
- Quick add and Templater require Templates. Always on. Never affected.
- Health and Learning require Logs. Affected by A4 only while Logs is off and they are on.
- Today requires Daily notes. Affected only while Daily notes is off.
- Grok Bot requires Cursor (also official). Affected only while Cursor is off.
- The other official plugins require nothing. A3 and A5 treat them like any vault plugin.

What the example vault (`examples/vault`) would see: nothing. From its files: 0 vault plugins present (its `enabled` names official ones, installed at first start), dry run "none" for all three. Served, as a sandbox with Health, Learning, Today, Quick add, Templater, Dispatch, Cursor and Grok Bot installed and on: "none" for all three (Logs and Daily notes are on there).

The made-unhealthy sandbox (`scenario-before.txt`, `scenario-after.txt`, `scenario2-*.txt`): Logs, Daily notes and Cursor turned off, one plugin dropped in by hand and listed in `enabled` (Harbor), one never turned on (Garden).
- Dry run: A3 cursor, garden. A4 health, learning (need logs), today (needs daily-notes), grok-bot (needs cursor). A5 harbor.
- `vau plugins check --json`, loaded: main health, learning, today, grok-bot true -> branch all four false.
- `vau context`: main `harbor:on` -> branch `harbor:off`.
- `vau plugins`: the same 11 lines on both. It already said off, "needs logs", "waits to be allowed".
- `vau which harbor` and `vau panels`: no difference here, because the plugin made by `vau plugin new` has no panel or command. The unit check covers them through `onOff`.

Pictures (`cmp` says identical, as intended: the app already showed these off):
- `plugins-page-health-and-learning-need-logs-wide-before.png`, `...-wide-after.png` (1440x900)
- `plugins-page-health-and-learning-need-logs-phone-before.png`, `...-phone-after.png` (390x844)

## Proposals that need Lucas's call

1. A3, A4, A5 above. Recommend yes to all three.
2. After he decides, delete `tools/plugins_dryrun.ts` and its 5 checks. Recommend yes: it describes a difference that is then gone.
3. Dispatch on the public MCP. Recommend keeping it as it is (asked first, each time).

## Needs a real device

Nothing. No pixel changes.

## Not done

- No try on Windows or macOS. verify marks the change OS-sensitive and asks for `npm run verify -- --try` before it lands.
- `VaultPlugins.heard` costs 1.1 us more a vault event after A4. I left it: a memo would need to know when a manifest changed.

## Notes for other streams

- Q (security): proposal 5's "no such op" was wrong, see above. `tools/test/vault/mcp.ts:268` names `/api/ops/dispatch.run` as owner-only by path; still right.
- O (one isOn): all five questions and the smaller one are answered in code. `isOn(p, conf, all, own?)` is the whole signature now.
- P (official plugins): A4 means a plugin with `requires` gets no hook, job or route while that plugin is off. Health, Learning, Today and Grok Bot are the four it can reach.
- I (tests, CI): `jobs-e2e` threw once in 5 full runs, `ENOTEMPTY ... Projects/vaultite` on a temp folder's removal; 3 of 3 alone pass. The anti-slop ratchet refused a typed `Record` constant and a `filter().map()` in a tools script; both rewritten.
- S (settings): untouched.
- Companion (off limits): untouched. `plugins/core/companion/settings.ts:70` reads `switchedOff()`, so A3 reaches its memo key; no behaviour change seen in its areas.

## How the numbers were made

- Answers: `node tools/test_web.ts plugins-on`, each expectation written and seen failing before its code.
- Scenario: `vau sandbox`, one server per side (branch 8811, origin/main 8812), each side's own `vau`, official plugins from `node tools/qa_plugins.ts`.
- `heard` and `enabled`: 81 made-up app plugins, 12 vault plugins each requiring one, 100,000 and 3,000 calls after warm-up, two runs a side (483, 520 ns; 1671, 1484 ns).
- Launch JS: `node tools/perf/startup.ts` on each side's build.
- Pictures: headless Chrome, device scale 2, the list searched for "logs".
- verify: `npm run verify` at 4d4d67b (ok) and at 3d9a015 (ok on the second run; the first hit the `jobs-e2e` flake).
