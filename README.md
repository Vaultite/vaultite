<h1 align="center">
  <img src="web/public/icon-512.png" width="128" alt="Vaultite icon"><br>
  <p>Vaultite</p>
</h1>

<p align="center">
  <b>Own your memories.</b> A local knowledge base you and your AI write together, in plain Markdown files.
  <br>
  <a href="https://github.com/Vaultite/vaultite/releases/latest/download/Vaultite-arm64.dmg">Download</a>
  (<a href="https://github.com/Vaultite/vaultite/releases/latest/download/Vaultite-x64.dmg">Intel</a>)
  · <a href="https://vaultite.com/demo">Try it in your browser</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-blue" alt="Platform: macOS, Windows and Linux">
  <img src="https://img.shields.io/github/v/release/Vaultite/vaultite?label=version" alt="Latest version">
  <img src="https://img.shields.io/badge/license-Apache%202.0-lightgrey" alt="License: Apache 2.0">
</p>

<p align="center">
  <img src="screenshots/today.webp" width="32%" alt="Today: routines ticked this week, tomorrow, the week's training, sleep and nutrition">
  <img src="screenshots/person.webp" width="32%" alt="A person: where they live, when you last talked, how often to keep in touch">
  <img src="screenshots/health.webp" width="32%" alt="Health: workouts by week, lifts, sleep and meals">
</p>

## What it is

A second brain for you and your AI: a folder of Markdown files (your vault) you both write in, which Vaultite draws as
pages and a knowledge graph of what links to what.

- **Plain files, no database.** Open the vault in another Markdown app, grep it, sync it with iCloud or keep it in git.
- **Your Obsidian vault, as is.** Open it and its notes, links, properties and hotkeys carry over; with the Obsidian
  plugins add-on (Plugins, Get), 105 of the 126 community plugins checked work: Dataview, Templater, Tasks, Excalidraw,
  Kanban...
- **Made for agents.** Claude Code, Codex and any MCP client share one set of operations (the `vau` CLI, MCP, HTTP).
- **Everything is a plugin**, even the file tree, hot-reloaded. People, logs and notes come with it, off until a bundle
  or you turn them on. Write your own in the vault.
- **A full editor and workspace**: live preview, tabs and splits, backlinks, graph and terminals for your agents, on the
  Mac, Linux, the web and Android. iPhone coming soon.

## Get started

1. **Download** [Vaultite for Mac](https://github.com/Vaultite/vaultite/releases/latest/download/Vaultite-arm64.dmg)
   ([Intel](https://github.com/Vaultite/vaultite/releases/latest/download/Vaultite-x64.dmg); macOS 13 or later) and drag
   it to Applications. On Windows, the [installer](https://github.com/Vaultite/vaultite/releases/latest) (x64 or ARM64;
   not signed yet, so Windows asks: More info, Run anyway). On Linux, the
   [AppImage or the .deb](https://github.com/Vaultite/vaultite/releases/latest)
   (`sudo apt install ./vaultite_*.deb` also sets up Chromium's sandbox on Ubuntu 24.04+), or with Nix,
   `nix run github:Vaultite/vaultite`.
2. **Make a vault**, or open a folder of Markdown you already have: Vaultite changes none of it. Or try the playground,
   a made-up vault, first.
3. **Connect your AI** in Settings, AI: Claude, ChatGPT, Muse or Grok Bot, on the web and your phone (they
   reach Vaultite through Vaultite Cloud's relay or a tunnel of your own: [SECURITY.md](SECURITY.md); what the relay
   sees and keeps: [its section](SECURITY.md#what-vaultite-clouds-relay-sees-and-keeps)). Claude Code and
   Codex in Vaultite's terminals already know the vault.

Then try "log a 30 minute run this morning" or "what did I tell you about Alice?". Layouts and packs add more: the Browser
layout (Settings, Appearance) makes it a web browser first; in Plugins' Get, Life OS for your days, people and health,
and Agents for your coding agents.

Agents outside Vaultite: `claude mcp add vaultite -- vau mcp`. Skills that teach any agent the vault's rules and how to
write a plugin: `npx skills add Vaultite/vaultite`, or in Claude Code `/plugin marketplace add Vaultite/vaultite` and
`/plugin install vaultite@vaultite`.

## Run from source

```sh
npm ci && npm run build                              # Node.js 23.6 or later
node bin/vau sandbox /tmp/vaultite-sandbox           # a made-up vault, dated as of today
VAULTITE_VAULT=/tmp/vaultite-sandbox npm start       # http://127.0.0.1:8793
```

No accounts: keep it on `127.0.0.1` or a private network like Tailscale ([SECURITY.md](SECURITY.md)). The desktop,
iPhone and Android apps and the tests: [CONTRIBUTING.md](CONTRIBUTING.md). Your own plugin: `vau plugin new <id>`
([vault plugins](core/docs/vault-plugins.md)).

## Run with Docker

The published image is `ghcr.io/vaultite/vaultite`, for `linux/amd64` and `linux/arm64`. Compose runs it on a Linux
host's network, listening on `127.0.0.1:8793`, persists the vault and machine-local state in separate volumes, and
restarts it on failure:

```sh
docker compose up -d
```

Open <http://127.0.0.1:8793>; the first start creates a new vault. To use a folder you already have, put this in a
`.env` file beside `docker-compose.yml` and start again:

```dotenv
VAULTITE_VAULT_DIR=/srv/vaultite/vault
VAULTITE_LOCAL_DIR=/srv/vaultite/local
```

The container runs as UID 1000, so let that user write to those folders (`sudo chown -R 1000:1000 /srv/vaultite`).
Relative paths such as `./vault` work too. The vault is all your data, as plain Markdown — back it up. Keep the local
folder private: it holds this server's secrets.

Upgrade with `docker compose pull && docker compose up -d`; build this checkout instead with
`docker compose up --build -d`. `docker compose exec vaultite vau --help` runs the CLI in the container, and
`docker compose logs -f vaultite` follows the server log.

Tags: `edge` tracks `main`; `latest` and version tags track releases; `sha-<commit>` marks each build. Until the first
release is published, `docker compose up -d` builds this checkout instead.

Vaultite has no accounts, and its owner's tools (terminals, machines, other vaults) answer only from loopback: that is
why Compose uses the host's network rather than a published port, whose connections come from Docker's bridge. To
reach it from another machine, keep it on `127.0.0.1` and put a sign-in proxy on the same host in front (`signin` in
the local folder's `config.json`). Tailscale Serve reaches it too, but knows you as the owner only from a bare install,
which can ask Tailscale who you are. Do not expose port 8793 directly to the internet ([SECURITY.md](SECURITY.md)).

## Run it on a server without Docker

On a box at home or a VPS (Linux, a Mac or Windows), next to your agents. Open it from the desktop app (Connect to a server) or
a browser on your tailnet. Behind a sign-in proxy of your own, the phone and desktop apps take its https address and
sign in through it ([SECURITY.md](SECURITY.md)).

```sh
git clone https://github.com/Vaultite/vaultite && cd vaultite
npm ci && npm run build                          # on Linux, node-pty builds with build-essential and python3
node bin/vau service install --vault ~/Vault     # a systemd user unit (launchd on a Mac, a scheduled task on Windows), running now and at boot
tailscale serve --bg --https=8447 http://127.0.0.1:8793
```

Then add `https://<machine>.<tailnet>.ts.net:8447` in the app.

## Contributing

Bug reports, ideas and pull requests are welcome: [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[Apache 2.0](LICENSE). Copyright 2026 Lucas Takayasu / Vaultite. The third-party code and assets in it, and their
licenses: [NOTICE](NOTICE).

Obsidian is a trademark of Dynalist Inc. Vaultite is not affiliated with or endorsed by it; the name is used only to
say what Vaultite is compatible with.
