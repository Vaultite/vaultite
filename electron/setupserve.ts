import { dialog, ipcMain } from "electron"
import type { AppWindow } from "./appwindow.ts"
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { argsUpToRow, channelsOf, type Rows, type Served } from "../core/desktop/ipcrow.ts"
import { SETUP } from "../core/desktop/ipcsetup.ts"
import { servedHere } from "./host.ts"
import * as Setup from "./setup.ts"
import { DIST, MAC, WIN } from "./mainbase.ts"
import { buildMenu, find, known, remember, save, setKnown } from "./vaultlist.ts"
import { booting, serverFor, wins } from "./servers.ts"
import { openVault, sandbox, send, showManager } from "./vaultwindow.ts"
import { folderName } from "./handle.ts"
import { forgetDirs, pathDirs, saveSetup, setupWin, where } from "./setupwin.ts"
import { logger } from "../core/log.ts"

const log = logger("setup")
const START_HERE = "Start here.md"
let chosen: { path: string; made: boolean; added: boolean } | null = null

export function dropChosen() {
  const p = chosen?.path
  if (p && !wins.has(p)) {
    booting.get(p)?.then(([child]) => child.kill(), () => {})
    booting.delete(p)
    if (chosen!.added) { setKnown(known.filter((v) => v.path !== p)); save(); buildMenu() }
  }
  chosen = null
}

function serveSetup<F extends Rows>(rows: F, handlers: Served<F, AppWindow>) {
  const one = <C extends keyof F & string>(name: C) => ipcMain.handle(name, (e, ...args) => {
    if (!setupWin || e.sender !== setupWin.webContents || !(e.senderFrame?.url ?? "").startsWith(pathToFileURL(DIST).href)) throw new Error("not the setup window")
    return handlers[name](setupWin, ...argsUpToRow(rows[name], args))
  })
  for (const name of channelsOf(rows)) one(name)
}

serveSetup(SETUP, {
  "setup:info": () => {
    const w = where()
    return { places: Setup.places(w), obsidian: Setup.obsidianVaults(w), vau: Setup.vauStatus(w, pathDirs()), vauHome: Setup.vauHome(w), mac: MAC }
  },
  "setup:pick": async (win) => {
    const r = await dialog.showOpenDialog(win, { properties: ["openDirectory", "createDirectory"] })
    return r.canceled ? null : r.filePaths[0] ?? null
  },
  "setup:choose": async (_, c) => {
    dropChosen()
    if (!c) return null
    let p: string, made = false
    if (c.kind === "new") {
      const clean = folderName(c.name)
      if (!clean || clean.startsWith(".")) throw new Error("The vault needs a name")
      p = path.join(c.parent, clean)
      if (fs.existsSync(p) && fs.readdirSync(p).some((f) => f !== ".DS_Store")) throw new Error(`${p} already exists and isn't empty`)
      fs.mkdirSync(p, { recursive: true })
      made = true
    } else {
      p = path.resolve(c.path)
      if (!fs.statSync(p, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`${p} isn't a folder`)
    }
    chosen = { path: p, made, added: !find(p) }
    const fresh = !fs.existsSync(path.join(p, ".vaultite"))
    const port = (await servedHere(p))?.port ?? (await serverFor(remember(p)))[1]
    const call = async (opId: string, body: object, what: string) => {
      const r = await fetch(`http://127.0.0.1:${port}/api/ops/${opId}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Vaultite-Client": "app/desktop" }, body: JSON.stringify(body) })
      if (!r.ok) log.error(`${what}: ${r.status} ${await r.text()}`)
    }
    if (fresh) await call("ai.set", { on: "off" }, "AI off until asked")
    if (c.kind === "new" && c.starter) await call("vault.starter", {}, "starter content")
    return chosen
  },
  "setup:vau": async (_, system) => {
    const r = Setup.installVau(where())
    if (WIN) forgetDirs()
    if (system) await Setup.linkSystem(r.path)
    return { did: system ? `Linked /usr/local/bin/vau to ${r.path}` : r.did, vau: Setup.vauStatus(where(), pathDirs()) }
  },
  "setup:sandbox": async () => {
    await sandbox()
    setupWin?.close()
  },
  "setup:finish": async () => {
    saveSetup({ done: new Date().toISOString() })
    forgetDirs()
    const c = chosen
    chosen = null
    if (c) {
      const w = await openVault(c.path)
      w.welcome = true
      if (c.made && fs.existsSync(path.join(c.path, START_HERE))) send(w, START_HERE)
    } else showManager()
    setupWin?.close()
  },
})
