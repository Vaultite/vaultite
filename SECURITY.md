# Security

Vaultite has **no accounts and no login**: whoever can reach the server can read and write the vault.

- It listens on `127.0.0.1` by default. To use it from your phone, put it on a private network you control, such as a
  Tailscale tailnet with `tailscale serve`. Don't expose it to the internet.
- Terminal tabs run a real shell on the server's machine. The terminal socket only accepts this machine (loopback, no
  proxy headers) or, through Tailscale Serve, the machine owner's Tailscale login and logins listed in its
  settings on that machine (`allowUsers`, kept on the machine for every plugin, never in the vault). Other origins are always refused. Another machine's shell
  (Machines) is checked on the machine you asked, then again on the one that runs it.
- A sign-in proxy of your own (Pangolin, Authelia, oauth2-proxy) can stand where Tailscale Serve does. It's off until
  `signin` in `data/config.json` on that machine names it: `{"host": "vaultite.example.com", "header": "Remote-Email",
  "owner": "alice@example.com"}`. A request for that host from loopback (the proxy, or its tunnel's agent, runs on this
  machine and passes the Host on) whose header is the owner's is the owner's, as a Tailscale login is; from any other
  machine, for any other host, or through the guests' door, Connect or the Cloud relay (which drop the header) it's no
  one's. The proxy must remove that header from what a visitor sends and set it after their sign-in, or anyone is the
  owner. A machine reachable only through such a proxy is listed in Machines and synced with by its https address once
  this machine's `signin.peers` names it (`{"https://studio.example.com": "<token>"}`); the token, at least 32
  characters (`openssl rand -hex 32`), is one of `signin.tokens` on that machine, and is good there for sync only,
  never a shell, and only at the machines' own door, `/api/peer/`: let that path through the proxy without a sign-in
  (Pangolin: a rule allowing it), and nothing else, as Vaultite checks the token there itself. The app's own paths,
  the phone's sync among them, keep the proxy's sign-in, which a proxy skips (and sets no identity) where it lets a
  path through.
- The phone and desktop apps sign in through such a proxy themselves, adding no credential of Vaultite's: the proxy's
  session cookie is the app's, so the proxy stays the one gate, and the offline copy's sync rides on it too. A sign-in
  starts only where the server the user added sends the app on (a redirect away from its address, or the proxy's own
  401 or 403 page there), follows only https sites, at most 4 of them, and ends once the server's app answers; the
  window then follows nothing but the server again, and an http hop, an address with a login in it, or more sites stop
  it with a message. Its pages never get the app's privileges: the phone shows them in a sheet of their own, a web
  view without the app's bridge (on iOS that bridge answers any page in the app's own web view), and the desktop app
  in the server's window, which has none; the bar names the site you type into, and the page can't change it.
- Passkeys can't be used in these sign-ins: iOS and Android let an app's web view use them only for the app's own
  domains, and the desktop app's windows have no WebAuthn of their own (its Browser relays a phone's passkey; this
  window doesn't). Google's sign-in refuses app web views too. A passkey-only setup signs the apps in another way: the
  identity provider's (Pocket ID's Other ways to sign in: a login code from its admin or by email, or approving on a
  device that has the passkey), or the proxy's access link. An address typed with more than the server's (Pangolin's
  `https://vaultite.example.com/?p_token=...`) is asked once over https, on the server's own address only (redirects
  away aren't followed), with no page showing it, so the proxy sets its cookie; only the server's address is kept or
  shown, and the link is neither stored, logged nor synced. The proxy decides what the link is worth, so it stays the
  gate.
- The MCP server (`POST /api/mcp`) reads and writes the whole vault, so it answers like the terminal: this machine,
  or the owner's tailnet login through Tailscale Serve (and its `allowUsers`), never
  another site's page. `vau mcp` reaches the server like any `vau` command. The Inbox's events (which become toasts
  and notifications) are posted the same way: this machine or its owner only. The Web clipper fetches only public
  addresses (never this machine, the local network or the tailnet), checked again on every redirect and DNS answer;
  so do Canvas's link previews.
- AI apps that connect from their own servers (claude.ai, ChatGPT) reach the vault's tools on a separate MCP listener,
  made public by a tunnel of your own (`mcp.public` in `data/config.json`) or by Vaultite Cloud's relay, which reaches
  only that listener, never the app's port ([what the relay sees and keeps](#what-vaultite-clouds-relay-sees-and-keeps)).
  Each connection signs in with a code you type in Connections, where you can
  make it read only or end it. It never gets what only the owner may run (terminals, the screen), and what can run code
  on the machine (turning on or allowing a plugin, writing a hidden file or folder: `.vaultite/`, an agent's `.claude/`;
  settings) waits for your yes in the Inbox. In the desktop app's browser, its pages never open this machine, the local
  network or the tailnet.
- Vaultite Connect shows the app to its owner, signed in to Vaultite Cloud, at their handle's address. Without owner
  tools (Connections) it refuses what runs code: terminals, plugins, settings, palette commands, and writing
  `plugins.json` or `.vaultite/AGENTS.md`.
- A `vaultite://command/<id>` link, in a note or from another app, asks before running a command that does more than
  open something: whoever wrote the link may not be you.
- The desktop app's Browser shows pages in a session of their own (their logins kept apart from the app's, and by
  default each workspace's apart from the others'), with no preload, no Node and context isolation: a page can't reach
  the app, its bridge or the machine. Pages go only to http and https addresses (mailto: opens the mail app, any other
  scheme is refused), their permission requests are refused (but writing the clipboard and notifications, which come
  to the app's Inbox), and downloads go to the Downloads folder.
- HTML artifacts (the core plugin HTML pages) run in a sandboxed frame (opaque origin, no network, no access to the
  API) and read the vault only through a small bridge. With the plugin off, an .html file is only its text: it's never
  served to run.
- Vault plugins run code on the server with the app's access. They're off until you turn them on in the Plugins
  page; anyone who can write your vault's hidden files could add one, so treat write access to the vault as access to
  the machine.

## What Vaultite Cloud's relay sees and keeps

Vaultite Cloud's free relay gives your computer's MCP listener an address, `https://<handle>.vaultite.app`. Vaultite
runs it on Cloudflare (a Worker, with a Durable Object for each handle). Its code isn't public, so what follows
describes that code, which you can't check for yourself. If you'd rather not rely on it, use a tunnel of your own
(`mcp.public` in `data/config.json`): then nothing passes through Vaultite Cloud.

**What passes through.** Everything sent to your address, and everything your computer answers. When claude.ai reads
or writes a note, the note's text, its name and its path cross the relay. So do Vaultite Connect (your own app, at your
address) and your shared folders' guests. Both legs are encrypted in transit: HTTPS from the AI app to Cloudflare, and
a TLS WebSocket that your computer opens to the relay. It isn't end to end, though. TLS ends at the relay, which holds
each request and answer unencrypted in memory while it passes it on. So the relay's operator, and Cloudflare as its
host, could technically read what passes. The relay tells your computer the client's IP address (`cf-connecting-ip`,
`x-forwarded-for`).

**What it never keeps.** The relay doesn't write any of these to its database, its storage or its logs: request or
answer bodies, notes' contents, paths and query strings, file and folder names, client IP addresses, User-Agents, and
AI apps' tokens. Cloudflare's per-request logs, which would hold URLs and headers, are off for it.

**What it keeps.**

| What | How long |
| --- | --- |
| Your account: the Google or GitHub accounts you sign in with (their ids and emails), your handle, the connected computer's name (sent when it signs in), when that computer was last seen, and hashes of its token and of your browser sessions. Each session also keeps a short browser label ("Chrome on macOS") and the city and country it was last used from, never the IP address. | Until you delete the account. A session goes when it expires. A deleted account's handle is kept so that no one else can take it. |
| Counts for each handle and day: requests, bytes each way, errors, requests refused (computer offline or busy, over the free plan's limits), and connector sign-ins by app (Claude, ChatGPT, Cursor, Grok, Muse, other, judged from the sign-in's return address). Only counts, for the free plan's limits and for running the service. | 90 days |
| Requests that found your computer away: when the first and the last came, and how many came from each app. The relay notes only the app's name, taken from the User-Agent, never the User-Agent itself. | In your handle's own storage until your computer connects again and is told (the notice in Connections). Then it's deleted. |
| Vaultite Connect's own build files: the app's JavaScript and CSS, never your notes. They're kept per handle and account, for your own visits only. | Up to 30 days in Cloudflare's edge cache |
| New accounts per IP address and day, kept as a keyed hash of the day and the address, never the address. | 7 days |
| Log events by name: someone signed in, a computer connected, a tunnel opened or closed, a billing or email error. The events themselves carry no handle, email, IP address, path or content. An error's message is logged as the failing service gave it, cut to 200 characters. Cloudflare also logs errors the relay doesn't catch. | 7 days: Cloudflare's stated retention for Workers Logs |

The relay's rate limits count requests per IP address in Cloudflare's rate limiter, for a one-minute window. Cloudflare
also handles every request as the host: its firewall and its own systems. What Cloudflare keeps of that follows
Cloudflare's policies, not the relay's code.

**Does it need your computer?** Yes. The relay holds no copy of your vault. It reaches only the computer signed in to
Vaultite Cloud, while Vaultite runs on it and its tunnel is connected. While that computer is asleep, off or offline,
requests are answered "This Vaultite is offline." (503). The relay then keeps only the count of missed requests above.

**Sync and Publish are different.** These paid plans store content on purpose, and only once you turn them on. Sync
keeps your vault's files and their earlier versions on Vaultite Cloud (Cloudflare R2), encrypted at rest but not end to
end, so that your devices can reach them. Publish keeps the pages you publish, which anyone can read. The free relay
stores neither.

## Reporting a problem

Open a private security advisory on GitHub (Security > Report a vulnerability) rather than an issue.
