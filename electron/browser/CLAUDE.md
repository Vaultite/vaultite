# Notes for `electron/browser/`

The browser engine under the Browser's pages (`electron/web.ts` makes the pages and their sessions). Each feature is
a file here that adds itself through `engine.ts` and is imported by `index.ts`; web.ts never names a feature.
- It imports nothing of the app's (`npm run check`), so it could be a library: the app hands it its windows
  (`setEngineHost`), and what a feature needs of the app goes through that host, kept small.
- A feature sets up every session (`eachSession`: a profile's logins, a container's) and every page (`eachPage`), never
  one handed to it: containers make sessions at any time.
- The app reaches a feature as `webPages.engine("<feature>:<what>", ...)` (`handle`); a feature tells windows with
  `tell(win, { type: "engine:<feature>:<what>" })`. Check the arguments like any IPC.
- What a feature keeps is this Mac's (userData), never the vault's; what the user chooses is the web-viewer plugin's
  settings, which the app hands the engine.
- Pages are web content: no preload with Node, no `nodeIntegration`, scripts in isolated worlds. The one exception,
  passkeys-preload.cjs, replaces navigator.credentials in the main world holding only the bridge's two functions.
- Passkeys come from a phone over FIDO's hybrid transport (hybrid.ts): Electron has no WebAuthn UI and a Mac's own needs
  Apple's browser entitlement. The phone signs, the app only relays.
- Electron takes one `webRequest` listener per event and session, so the engine holds them and features add hooks
  (`onRequest`) in import order (Shields first: what it blocks, extensions never see). A hook whose `on` changes says
  `requestsChanged`. Hooks answering every request stay cheap and sync.
- Extensions: Electron gives content scripts, runtime messaging, storage.local, scripting, alarms and part of tabs;
  extapi.ts answers the rest through extensions.preload.cjs (extensions' pages and workers only). Content scripts can't
  be reached by a preload: their storage shim is written into the extension at install (extstore.ts `prepare`). A
  preload touching a site's own service worker stalls its pages: workers ask their scope (`vaultite:ext:scope`) first.
- Service workers get session preloads only in the sandboxed renderer, which a windowless process under --no-sandbox
  (Playwright on Linux, an AppImage under AppArmor) gets only from main.ts adding `--enable-sandbox`. Never
  `app.enableSandbox()`: it drops --no-sandbox, which that AppImage needs.
- Chromium puts its API objects back on `chrome` whenever an extension loads: the preload adds to them, never replaces
  `chrome.<api>`.
- Session preloads reach frames only because websession.ts sets `nodeIntegrationInSubFrames` (sandboxed, no Node); Shields'
  cosmetic filtering relies on it too.
- Nothing heavy loads at launch (Ghostery, its lists, extensions): it's `later` in engine.ts, loaded before the first
  page (webhandlers.ts awaits `engineLoaded`) or when the app asks a name nothing answers yet. Names every window asks at start
  (`adblock:settings`, `lock:set`) stay cheap and eager.
- The user's hiding rules are an engine of their own per window, apart from the daily lists and from Shields being
  down, sent to frames again as they change (`adblock:rules`). Ghostery joins a sheet's selectors into one rule: ours
  are split (`apart`), so a typo hides only itself.
- Site styles (sitestyles.ts) are author CSS, which Chromium orders before the page's: they win only as !important in
  a layer (`vaultite-style`), which web-viewer's stylestate.ts `winning` makes them.
- Dark pages (darkmode.ts) are per page over the DevTools protocol (prefers-color-scheme, auto dark mode; frames of
  other sites are targets of their own, auto-attached), never `nativeTheme.themeSource` (the app's own light or dark
  follows the system through it) nor `--blink-settings` (every page, at launch only). Their sheet never sets
  `color-scheme: dark`: Chromium's auto dark skips what has it. A load's commit can undo the auto dark override (the same
  site's next page too) and a new process never had it: it's told again as each load commits. Auto dark works at paint time, so computed colours are still the site's. Remove the injected
  background rules before checking for native dark mode or the page sees its own theme as the site's.
- Agents' snapshots are made in the page (pagetree.ts): our own isolated world (Page.createIsolatedWorld, never
  Runtime.enable, which sites detect) runs axdom.ts and axLines, sent as source. Chromium's accessibility tree of a long
  page is tens of MB that Electron parses on the main thread, which carries the user's every key: main gets the lines
  only. Refs are the world's, so a document's own; axdom.ts follows Chromium's roles and names (HTML-AAM, accname).
- Agents' calls run code in the page over CDP (pagetree.ts `inWorld`: Runtime.evaluate in a world of ours), never
  `executeJavaScript*`: Electron's waits for the main frame to stop loading, which a chat's or a feed's page may never
  do, so the call hung till the server's 90 s (`tools/browser-evals/probe.mjs`, the page whose picture never loads).
- browser evaluate runs in a world of its own (evaluate.ts, `vaultite-evaluate`), never the snapshot's: a script there
  could rewrite the code that hides filled secrets from snapshots.
- The element picker (picker-page.js) is an overlay in an isolated world, styled only through the CSSOM, so no CSP or
  Trusted Types refuse it.
- Managed extensions (extpolicy.ts) are named only in a policy file on this Mac: nothing in the app, a vault or the
  server turns one off or removes it (extstore.ts refuses too).
- With a session `webRequest` listener Electron gives extensions' `chrome.webRequest` no events, so the preload
  replaces it and extwebrequest.ts relays the engine's hooks. onAuthRequired is Electron's `login` (engine.ts `onLogin`), matched by the 401
  before it; extensions answer first, then the user is asked (httpauth.ts). Extensions never see the app's own
  requests, nor extensions'.
- Another browser's settings for an extension (extsettings.ts) are copied by a stand-in extension with its key, never
  the extension itself (its worker would act mid-copy): each chrome.storage area is a LevelDB folder a session of its
  own reads, written through the storage shim so the sync area lands where the extension reads it.
- Pages claim a plain Chrome (websession.ts strips Electron from the user agent: Google's sign-in refuses Electron), but
  Cloudflare's check finds Electron in the page, so its requests say Electron (challenges.ts) and pass.
- Google's sign-in still finds Electron by its client hints (Chromium's brands, no Google Chrome's): accounts.google.com
  alone sees Firefox, its requests and its frames' navigator (googlesignin.ts), which sends none; only in Google's own tab
  or popup: its frames in another site ("Sign in with Google") talk to that site's script and must see what it sees.
- A profile Google hasn't seen (a new container) can still be refused ("This browser or app may not be secure") for some
  accounts, whatever it claims: Firefox, Chrome's own brands and no disguise were all refused alike (2026-11). That's its
  risk check, so the way through is a login of the same account it trusts copied in from another container
  (web-viewer's googlerefused.ts), never another disguise, nor another account's login.
- FedCM is off (main.ts): Electron has no account chooser for it, so a request never settled; sites open popups instead.
- Chromium drops session cookies at every launch (Electron never sets persist_session_cookies): sessioncookies.ts
  keeps each persistent session's, encrypted (safeStorage), in its partition's folder and sets them as it's made.
- Cookies are encrypted (the EnableCookieEncryption fuse, electron/sign.cjs) with the "<app name> Safe Storage" key;
  plain rows from before load, encrypted when set again. Chromium deletes every cookie of a site with one it can't
  decrypt: never run a build without the fuse on a profile. A session setup returning a promise holds its pages and
  cookie reads (`sessionReady`); an update restart awaits `engineFlush`.
- Agents never read a secret the app filled (logins.ts, agents.kdbx): every agent answer goes through `serve`, which
  scrubs it (pagesecrets.ts), and page text is scrubbed at its source too, since `run` composes calls without `serve`.
  After an agent's script runs in a site's page the app fills nothing there till it loads again (sound only because
  Electron has no back/forward cache, not even with Chromium's BackForwardCache feature on: web/qa/agentlogins.mjs).
- KeePass files are kdbx/ (kdbxweb, ours now: PROVENANCE.md says what we changed from upstream; a change there goes in
  it too). Node's crypto in Electron is BoringSSL, without ChaCha20 or Argon2: test a crypto change in the app too.
  Argon2 is argon2.ts (hash-wasm in a worker, each key kept while unlocked): kdbxfile.ts reads the file for every call,
  so a derivation per read would cost seconds each.
- KeePass files open only in the passwords process (kdbxproc.ts, a utilityProcess; kdbxwire.ts is all it's asked): never
  in main, whose imports reach none of it (tools/test/web/passwords.ts). A lock zeroes its keys and ends it, as a
  JavaScript string is cleared only so. The page gets an entry without its password or one-time code's seed: each is asked
  for alone, shown or edited, and copied here without it (`copy-password`). Strength and generating are its too
  (strength.ts, zxcvbn-ts): never in INDEX_ROW, which locked calls read. A code on screen keeps nothing unlocked.
  Electron ignores Node's `--permission` there, so its imports are what's checked.
- The file's password is masterkey.ts': on a Mac, sealed to a Secure Enclave key only a finger enrolled now uses
  (`biometryCurrentSet`: the file's own password is the fallback, so the login password isn't one). Not a Keychain item:
  one with an access control needs an entitlement and a provisioning profile our builds lack (-34018), and the file
  Keychain takes one and ignores it. The app's own key (safeStorage) goes over it, so another program's Touch ID question
  doesn't open it. So while locked nothing reads the file without a finger: calls that take no unlock
  go by passwordsindex.ts, and a save asks for the finger. A test never asks for one (`finger`, `quiet`).
- A login its entry's tag doesn't free waits for the user's passkey, verified here (presence.ts), never for a yes an
  agent could give. A passkey is added only by a code the app shows, then Touch ID: agents have computer use, so a
  click proves nothing. The list is encrypted with the Keychain's key.
- Electron leaves several of Chrome's questions to the app, doing nothing without one: a page asking to stay (weblife.ts
  `mayLeave`, else the navigation's silently dropped), prompt() and a site's sign-in (sheet.ts), sharing the screen
  (screenshare.ts). Input events never come from a frame of another site: web-preload.cjs tells its presses.
- A page in a pane without the focus is shaded as the app fades the pane (shade.ts, told by web-viewer's pageshade.ts
  from index.css `--pane-fade`): the page is native, over the window's page, out of the fade's reach, and macOS draws no
  plain Electron `View` over a page. Chromium draws the shade as DevTools' highlight (Overlay.highlightRect, which needs
  the DOM domain on), over the top layer too, taking no input and seen by no script; a commit takes it away, so it's
  drawn again at each. It's in the page's pictures: one shown in a pane, under the app's fade (web:shot, a kept frame),
  or an agent's screenshot lifts it two frames (`pictureOf`); ones taken again and again (agents' steps, live views)
  keep it, as lifting would flicker the pane.
