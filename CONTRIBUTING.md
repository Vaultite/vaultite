# Contributing to Vaultite

Thanks for your interest. Bug reports, ideas and pull requests are all welcome.

## Reporting issues

Open a [GitHub issue](https://github.com/Vaultite/vaultite/issues) with your Vaultite version, your system, steps to
reproduce, and what you expected. For security problems, follow [SECURITY.md](SECURITY.md) instead of opening a public
issue.

## Setup

Needs Node.js 23.6 or later. On Linux, also `build-essential` and `python3`.

```sh
npm ci
npm run prepare                                  # the git hooks
npx playwright-core install chromium             # for the browser checks
npm run build
node bin/vau sandbox /tmp/vaultite-dev           # a made-up vault
VAULTITE_VAULT=/tmp/vaultite-dev VAULTITE_LOCAL=/tmp/vaultite-local PORT=8799 npm start
```

Then open http://127.0.0.1:8799. Use a made-up vault, never your own: the server writes into the vault it serves.

The desktop app is `npm run app`, the iPhone app `npm run ios` (needs Xcode, and your `DEVELOPMENT_TEAM` in
`ios/App/Local.xcconfig`), and the Android app `npm run android` (needs JDK 21 and the Android SDK). On Windows, npm's
scripts need a POSIX shell: `npm config set script-shell` to Git Bash's `bash.exe`.

A change to `package-lock.json` makes `npmDepsHash` in `flake.nix` stale: set it to the hash `nix build .#server`, or
the Nix job on CI, says it got.

## Pull requests

Small fixes are fine to send directly. For anything larger, open an issue first so we can agree on the approach before
you spend time on it. Many features are better as a plugin of your own, which needs no pull request:
[vault plugins](core/docs/vault-plugins.md).

Before sending a pull request:

```sh
npm run build
npm run check
npm test
npm run smoke
```

CI runs them on Linux, macOS and Windows. If you can only test on one, say so.

- **One change per pull request**, rebased on `main`. It lands as one squashed commit.
- **The title is a Conventional Commit**, at most 72 characters, saying what changed for the user:
  `fix(phone): tab list no longer stretches the page`.
- **Say what changed and how you tested it**, in a few lines. A UI change has before and after screenshots.
- **A change users notice** has a test and one line under Unreleased in [CHANGELOG.md](CHANGELOG.md).

Three hard rules:

- **The vault is the user's.** Their data is plain files, with no database, and opening a vault changes none of them.
- **Features are plugins.** The core indexes files and loads plugins, and never imports one.
- **Made-up data only**, in code, docs, tests and screenshots.

The rest of the rules are in [CLAUDE.md](CLAUDE.md) and the `CLAUDE.md` of each folder you touch. They're written for
AI agents and work for people too, but how a branch lands there is for maintainers.

## Translations

Vaultite's UI text goes through `t()` (`web/src/core/i18n.ts`), from catalogs in `web/src/locales/<language>/`, one
file per area of the app (`settings.json`, `sidebar.json`…), and each plugin's own in `plugins/core/<id>/locales/`.
English is the source: a key missing from a language shows in English. `node tools/i18n.ts --files` says how far the
app has come and which files still have text of their own.

**Add a language.** Copy `web/src/locales/en/` (the `.json` files) to `web/src/locales/<id>/`, with `<id>` a BCP 47 tag
(`fr`, `pt-BR`), add it to `web/src/locales/languages.json` with its name in itself (`{ "id": "fr", "name":
"Français" }`), and translate each file, then the plugins' `locales/en.json` beside them as `<id>.json`. Leave a key
out rather than copy the English. A right-to-left language sets the page's direction by itself.

**Add a key.** Put the English in `web/src/locales/en/<area>.json` (a new area: a file there and a line in
`en/index.ts`), then call `t("<area>.<key>", { name })` where the text is drawn, never as a module loads. A plugin:
`const t = messages("<id>")` from `@vaultite`, and its keys in `plugins/core/<id>/locales/en.json`.
- Whole sentences, with placeholders (`"Delete {name}?"`), never pieces joined in code: word order differs.
- Plurals give their forms: `{ "one": "{count} file", "other": "{count} files" }`, with `count` a number.
- Add the key to the other languages when you can; when you can't, English shows there until someone does.
- A file whose text is all through `t()` is listed in `web/src/locales/converted.json`, and `node tools/test_web.ts
  i18n` fails on new hardcoded text in it. The same test checks every translation's keys, plural forms and
  placeholders against English.

**Review a machine translation.** German, Brazilian Portuguese and Turkish started as machine translations, marked
`"review": "machine"` in `languages.json` (Settings shows them as needing review). Read each file of a language in the
app as you go (Settings > Appearance > Language), fix what's wrong or unnatural in its JSON, keep the placeholders as
they are, and keep the words consistent: a vault, a note, a pane are the same word everywhere (`GLOSSARY.md` says what
each means). German uses "du", Portuguese "você". When a whole language has been read through, remove its `review`.

## License of contributions

Vaultite is under the [Apache License 2.0](LICENSE). By submitting a contribution you agree that it's under the same
license, with no additional terms (its section 5), and that you wrote it or otherwise have the right to submit it,
including your employer's permission where they have rights to your work. You keep your copyright.

Code or assets from elsewhere need a compatible license and an entry in [NOTICE](NOTICE).
