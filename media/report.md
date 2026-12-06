Not merged: ready to land on pass/K-plugin-api

Stream K, plugin API, pass of 2026-12-05. Six commits on main at 3657ad74, one per change, each droppable.
`npm run verify` passes (5,303 tests, 0 failed). Verify marks the branch OS-sensitive: it was not tried on macOS or Windows.

1. fix(plugins) bd6c3471: `parseJson(text)` with no schema works again. Released Cursor, Hermes, OpenClaw and OpenCode crashed: now they run. A contract test (a made-up agent, Skiff, calling the API as they do) fails on the old code: 5 type errors, 4 of 12 checks.
2. perf(plugins) 999e0d3b: a plugin's stylesheet loads with the part that imports it. Excalidraw's start file: 248.8 KB to 0.5 KB (98.2 to 0.2 KB br). Its CSS in the page at start: 248.6 KB to 0.4 KB.
3. perf(claude-code) 49a754ed: the plan limits block never waits on the claude program. First read with a claude that takes 6 s: 9,008 ms to 2 ms.
4. fix(plugins) daa7007c: `core/htmlmd.ts` and `web/src/core/mock.ts` typecheck from the plugins repo: 24 errors to 0.
5. feat(plugins) ac365fec: `Selectable.order`. A list drawing 12 of 300 rows: Select all takes 300 (was 12), a shift-click run 201.
6. fix(editor) 4cf48c34: a plugin's editor key beats an app command's default key (Org's Alt+Right). This one changes behaviour: read the proposal note below before landing it.

Needs a real device: Windows and the Mac desktop app for item 6; a real claude login for item 3.

## Each change

### 1. parseJson
- `core/agents.ts`: one signature, schema optional. With no schema it returns the JSON's value, or null when the text isn't JSON, as 1.0 did.
- New: `tools/fixtures/skiff/` (a made-up coding agent using the four released plugins' imports and call shapes) and `tools/test/vault/agents-contract.ts` (12 checks). It is typechecked with the server and run as a vault test area.
- Proof it catches the class: on the old signature `tsc` gives 5 errors in the fixture and 4 checks fail.

### 2. Lazy CSS
- `core/vaultplugins.ts`: a `.css` import becomes a small module that calls the page's `style("<plugin>:<sheet>", css)`. So the CSS sits in the chunk that imports it. Before, every sheet was joined into the plugin's start file.
- Numbers (Excalidraw from Vaultite/plugins at P's branch, sandbox vault, headless Chromium, median of 7 loads each, taken in turn):
  - start `bundle.js`: 248.8 KB to 0.5 KB; brotli 98.2 KB to 0.2 KB.
  - Excalidraw CSS in the page at start: 248.6 KB to 0.4 KB.
  - style recalculation at start: 47.2 ms to 45.3 ms. Script: 325 to 323 ms. All tasks: 527 to 515 ms. These three are inside this machine's noise. I did not reproduce the 18.5 ms P measured; the sure win is the bytes.
  - With a drawing open the two sheets load then (246.9 KB and 1.3 KB).
- Pictures: `excalidraw-drawing-open-{wide,phone}-{before,after}.png`. Before and after differ by 0 pixels.
- A check in `tools/test/vault/vault-plugins.ts` pins it (fixture Lighthouse: `lamp.css` at start, `logbook.css` with its part).

### 3. Plan limits
- `plugins/core/claude-code/limits.ts`: a render takes the last answer and asks claude in the background. The answer is kept as runtime state (`plugin.keep`), so the first render after a restart has one too.
- A kept answer from an earlier run competes by its time with the status line's and the app's; one from this run wins as before.
- `vau limits` (the op) still waits for claude: it chooses an account by it.
- Number: scratch script, a fake claude that sleeps 6 s. First `limits()`: 9,008 ms before, 2 ms after.
- Test: `tools/test/vault/claude-limits.ts` (4 checks).
- On the very first run on a machine, with no status line and no app data, the block is empty until claude answers. Needs a look on a real login.

### 4. Type errors
- `core/htmlmd.ts`: its own small types for turndown's nodes and rules, every callback typed. 23 errors.
- `web/src/core/mock.ts` held the Me plugin's mock (a plugin's type in the core). Moved to `plugins/core/me/index.tsx`. 1 error.
- Number: the plugins repo's typecheck against this checkout: 24 errors to 0.

### 5. Selectable.order
- `web/src/core/select.ts`: optional `order?: () => string[]`, every row's key in the order shown. Select all and shift-click runs use it; without it, the drawn rows, as before.
- Documented in `core/docs/vault-plugins.md` and the generated plugin API docs.
- QA `web/qa/selectorder.mjs` (a vault plugin drawing 12 of 300 rows): Select all 300; a run from row 5 to row 205 is 201; without `order`, 12. Pictures: `windowed-list-*.png`.

### 6. Alt+Right in an editor
- Before: `Editor.tsx` ran app shortcuts ahead of every CodeMirror keymap, so Org's Alt+Right (demote) went to "Navigate forward" off a Mac.
- Now: when the key is only an app command's default (not one the user set in `.vaultite/hotkeys.json`) and a plugin's editor extension binds it and handles it, the plugin gets it. If the plugin's binding declines, the app command runs.
- Tests: 3 checks in `tools/test/web/editor.ts`; QA `web/qa/editorkeys.mjs` (3 checks).

## Proposals: Lucas's call

1. Item 6 is a rule, so it is its own commit. Recommendation: land it. It only moves keys where a plugin's editor binding meets an app default. Among official plugins that is Org, off a Mac: Alt+Left/Right (back/forward) and Alt+Shift+Left/Right (focus split left/right) now do Org's thing while the cursor is in an Org heading or list. A key the user set always wins. To refuse it, drop 4cf48c34: nothing else depends on it.
2. The desktop app's menu accelerators may still take the key before the page. Not tested here (no desktop app on this machine).

## Not done, or not sure

- Not tried on macOS or Windows. `npm run verify -- --try` pushes a try branch, which I held back from. `core/vaultplugins.ts` names a sheet from a path, the part most likely to differ on Windows.
- The first `npm run verify` after the rebase exited 1 in the vault tests; I lost its output. The next run and a third run of the vault tests alone passed (0 failed). Treat as a possible flake not found.
- The People map's pin for the Me mock move was not looked at in a browser.

## Notes for other streams

- P (plugins repo): `plugin-compat/modules.d.ts:2` declares `turndown` as any; that hid 23 of the 24 errors' cause. Delete the line. The navigator can now pass `order` to its `Selectable`.
- P or the core plugins' owner: Codex's limits (`plugins/core/codex/plugin.ts`, about line 235, `plugin.memo(60, chatgptAccount)`) waits on `codex app-server` in a render: the same class as item 3.
- O: typechecking `web/src` alone leaves 2 errors at `web/src/components/Properties.tsx:199` (the core reads the properties plugin's `store.properties`). A tsconfig project of `web/src` alone would enforce "the core never relies on a plugin's types".
- Tools owner: a QA script's optional out dir is never passed by `tools/qa.ts`.

## Files changed (29, +547 −68)

core/agents.ts, core/htmlmd.ts, core/vaultplugins.ts, core/docs/vault-plugins.md, core/docs/plugin-api-names.md, plugins/CLAUDE.md, plugins/core/claude-code/{limits,plugin}.ts, plugins/core/me/index.tsx, web/src/core/{commands,define,mock,select}.ts, web/src/editor/{Editor.tsx,boundKeys.ts}, tools/fixtures/{skiff,lighthouse}/, tools/test/vault/{agents-contract,claude-limits,index,vault-plugins}.ts, tools/test/web/editor.ts, web/qa/{editorkeys,selectorder}.mjs, CHANGELOG.md.
