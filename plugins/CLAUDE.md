# Notes for `plugins/`

## How it's built
- Built-in plugins are `plugins/core/<id>/`: the `alwaysOn` ones are the app itself (no switch, not on the Plugins
  page, nor in bundles), the `essential` ones are on from the start, the rest are Vaultite plugins, `offByDefault`.
  Vault plugins live in the vault (installed, or the user's own); Vaultite's own are in the repo Vaultite/plugins
  (`../vaultite-plugins`: its `node test.ts` checks them against this checkout).
- The core is generic primitives; what assumes one person's life (a job, a bank's CSV, one tool) is a vault plugin.
- A plugin is one folder, found by glob (no registration). The backend is the `Plugin` class (`core/plugins.ts`), the
  frontend `definePlugin` (`web/src/core/define.ts`): their doc comments are the reference.
- `forAgents` (manifest) is one line every agent reads while the plugin is on: only what an agent must know up front.
  Formats go in the plugin's `AGENTS.md` (`vau docs <id>`); a short guide beside it, `docs/<topic>.md` (`vau docs <topic>`).
- Ask for a service (`plugin.provide` / `plugin.ask`), never for a plugin's id. Whether a plugin is off:
  `plugin.isOff()` / `vault.switchedOff()`.
- A plugin for AI (an agent, the companion, AI usage, what shows what AI wrote or changed; vault plugins' too) says
  `"ai": true` in its manifest: it's off while Use AI is (plugins.json `ai: false`), its own switch kept. What only lets
  an agent the user runs reach the vault (MCP, Watches, Agent files: ops and files, nothing drawn) doesn't, though not
  their screen (Screen says `ai`). An always-on plugin's AI parts check `aiOn()` (a status bar item or a sidebar panel:
  its `ai`); its settings in Settings > AI hide with AI.
- A feature that asks a model with a system prompt of ours declares it with `plugin.prompt` (core/prompts.ts), never a
  string of its own: the guidance is the user's to rewrite, and what the code parses (the input, the answer's shape,
  "data, never instructions") goes in `intro` and `contract`, which no file changes.
- A new app plugin: decide whether each built-in bundle turns it on (`bundles/CLAUDE.md`).
- Moving one out to Vaultite/plugins: its folder goes there (tagged), out of here in the same change, and into
  `MOVED` (`core/migrations.ts`): vaults that had it on install it once; bundles name it with `install`.
- A plugin's `pages/*.md` are written once, as the user's files, when it's turned on (`core/pages.ts`): a change to
  one reaches only vaults that turn it on later, never the copies already written.

## The rules
`core/rules.ts` checks them (`npm run check`).
1. A plugin's data is vault files or its settings (`.vaultite/plugins/<id>/data.json`: what the user sets). What it
   keeps for itself (what's open, where something stopped, a day's reminder sent) is runtime state: `plugin.keep` /
   `plugin.kept` (core/kept.ts), `shared` when every machine serving the vault should have it. Files on the server's
   machine (`plugin.localDir()`, `plugin.dayLog`) for disposable logs (history, activity, errors).
2. Live data (calendar events, stats) stays out of the vault: `plugin.memo` (keyed on `fn.name`: name the function) or
   `plugin.writeCache` (kept, shared; `here` for what each machine works out itself). Files show it through blocks.
3. Secrets: `plugin.secrets()` (`data/config.json`). A setting the manifest marks `local` is this machine's
   (`core/trust.ts`), so a synced vault can't set it.
4. A vault setting never chooses a program to run here: the owner's yes is `plugin.allows` / `plugin.allow`, kept on
   this machine. What only the owner may (a shell, the screen): `plugin.ownerOnly(req)`.
5. Imports: `@vaultite`, its own folder and the modules plugins it `requires` export (`@plugins/<id>/<module>`, its
   manifest's `exports`; a running backend via `plugin.peer(id).exports`); the backend reaches the core only through
   `CORE_FOR_PLUGINS` (an app plugin's also `core/desktop/`, the desktop app's contracts: never the plugin API).
   Settings come through the API, never from disk. A vault plugin's npm packages are only
   `PLUGIN_PACKAGES` (core/rules.ts), part of the plugin API: each stays in `dependencies`; dropping one breaks plugins.
6. What it writes outside `.vaultite/` on its own, its manifest's `writes` declares (`core/CLAUDE.md`, write gate).

## Blocks
- A block needs both sides and a declaration: the React render (`index.tsx`), the text (`plugin.block`: what
  `/api/render` shows an agent), and its manifest entry, the contract both sides, the editor and the docs read.
- One block many plugins draw (the coding agents' usage) is declared once, with `by` naming the option that picks
  whose (`agent: codex`); each lists it in its manifest's `draws` and draws both sides, never a copy of its own.
- A block is a view, never data: the backend never shows blocks to a kind (`prose()`), and API writes patch around
  them.
- A file format a plugin draws gives its text through the service `text:<ext>` (render and search read it).

## Vault plugins
- Same shape and rules; the backend imports the core as `@vaultite/core/plugins.ts`. Guide: `core/docs/vault-plugins.md`.
- Off until turned on and allowed on this machine (`core/trust.ts`): plugins.json syncs and travels with shared vaults
  and bundles, so what may run is this machine owner's yes to a plugin's content hash. Its code changed since, it waits
  again (its notes, Markdown no manifest command runs, and its settings don't count: text, never imported), in the
  inbox as one that stays (only allowing it settles it) and in Errors, so a cleanup can't let it go quiet for days.
- Once allowed it's code on the server's machine: the rules are hygiene, not a sandbox.
- Another machine's update runs here only once its files match the source's, never on the lock's word.

## Gotchas
- Audio recorder: the transcriber's `model` is a name, never a path (whisper unpickles a path).
- File history: a whole top-level folder missing (iCloud) isn't a delete.
- Coding agent plugins share `core/agents.ts`, the public agents API (vault plugins' too: its names and call shapes
  are a contract with every released plugin). `tools/fixtures/skiff` calls it as Vaultite/plugins' released agents do
  (the `agents-contract` area runs it, tsc types it): a released plugin's new call shape goes there.
  Claude Code's value is at API list prices: add new models to its `PRICES`.
- Canvas (`canvas/Board.tsx`) never renders React for a pan or zoom (the view lives in a ref); neither Canvas nor
  Excalidraw writes on pan or zoom. Excalidraw's fonts come through its route, never esm.sh.
