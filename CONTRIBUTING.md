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

The rest of the rules are in [AGENTS.md](AGENTS.md) and the `CLAUDE.md` of each folder you touch. They're written for
AI agents and work for people too, but how a branch lands there is for maintainers.

## Translations

Vaultite's UI text goes through `t()` (`web/src/core/i18n.ts`), with its English in the source: `t("Close {name}", {
name })`. That English is the key in each language's catalog, `web/src/locales/<id>.json`, which maps it to the
translation. English needs no catalog, and what a language lacks shows in English. `node tools/i18n.ts --files` says
how far the app has come and which files still have text of their own.

**Add a language.** Copy a catalog (`de.json`) to `web/src/locales/<id>.json`, with `<id>` a BCP 47 tag (`fr`,
`pt-BR`), add it to `web/src/locales/languages.json` with its name in itself (`{ "id": "fr", "name": "Français" }`), and
translate each value, keeping the keys (the English) as they are. A right-to-left language sets the page's direction by
itself.

**Add text.** Write the English where it's drawn, `t("Delete {name}?", { name })`, never as a module loads; a table
built as a module loads marks its English with `phrase("…")` and `t()`s it where it's drawn. A plugin imports `t` from
`@vaultite` too; a vault plugin brings its own catalogs with `messages("<id>", catalogs)`.
- Whole sentences, with placeholders (`"Delete {name}?"`), never pieces joined in code: word order differs.
- Plurals give their English forms, with `count` a number: `t({ one: "{count} file", other: "{count} files" }, { count
  })`. A catalog keys them by the `other` form and gives every form its language has (`Intl.PluralRules`): German
  `one` and `other`, Portuguese also `many`.
- The same English meaning two things takes a context: `tc("indent", "Tab")`, keyed `indent::Tab` in the catalogs.
- Then add it to every language's catalog: `node tools/test_web.ts i18n` fails on English a language lacks, on a
  catalog entry the source no longer says (changed English orphans its translations), and on plural forms or
  placeholders that don't match. `node tools/i18n.ts --tidy` puts the catalogs in key order.
- A file whose text is all through `t()` is listed in `web/src/locales/converted.json`; the same test fails on new
  hardcoded text in it.

**Review a machine translation.** German, Brazilian Portuguese and Turkish started as machine translations, marked
`"review": "machine"` in `languages.json` (Settings shows them as needing review). Read a language in the app as you go
(Settings > Appearance > Language), fix what's wrong or unnatural in its catalog, keep the placeholders as they are, and
keep the words consistent: a vault, a note, a pane are the same word everywhere (`GLOSSARY.md` says what each means).
German uses "du", Portuguese "você". When a whole language has been read through, remove its `review`.

## License of contributions

Vaultite is under the [Apache License 2.0](LICENSE). By submitting a contribution you agree that it's under the same
license, with no additional terms (its section 5), and that you wrote it or otherwise have the right to submit it,
including your employer's permission where they have rights to your work. You keep your copyright.

Code or assets from elsewhere need a compatible license and an entry in [NOTICE](NOTICE).
