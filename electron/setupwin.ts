import { app } from "electron"
import { AppWindow } from "./appwindow.ts"
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { sandboxPath } from "./sandbox.ts"
import * as Setup from "./setup.ts"
import { vauEntry } from "../core/appentry.ts"
import { DIST, PRELOAD, ROOT } from "./mainbase.ts"
import { prefetchCode } from "../core/prefetch.ts"
import { background, chrome } from "./titlebar.ts"
import { known, remotes } from "./vaultlist.ts"
import { guard } from "./guard.ts"

type SetupState = { done?: string }
const SETUP = () => path.join(app.getPath("userData"), "setup.json")
function setupState(): SetupState {
  try { const j = JSON.parse(fs.readFileSync(SETUP(), "utf8")); return j && typeof j === "object" ? j : {} } catch { return {} }
}
export const saveSetup = (st: SetupState) => { fs.mkdirSync(path.dirname(SETUP()), { recursive: true }); fs.writeFileSync(SETUP(), JSON.stringify(st, null, 2) + "\n") }
export const firstRun = () => !setupState().done && !known.some((v) => v.path !== sandboxPath()) && !remotes.length

export let setupWin: AppWindow | null = null

export const where = (): Setup.Where => {
  const home = process.env.VAULTITE_SETUP_HOME ? path.resolve(process.env.VAULTITE_SETUP_HOME) : app.getPath("home")
  return {
    home, exe: process.execPath, vau: vauEntry(), userData: app.getPath("userData"),
    env: process.env.VAULTITE_USER_DATA ? { VAULTITE_USER_DATA: app.getPath("userData") } : {},
    ...(process.env.VAULTITE_SETUP_HOME ? {} : { documents: app.getPath("documents") }),
    ...(!process.env.VAULTITE_SETUP_HOME && process.env.CLAUDE_CONFIG_DIR ? { claudeDir: path.resolve(process.env.CLAUDE_CONFIG_DIR) } : {}),
    ...(!process.env.VAULTITE_SETUP_HOME && process.env.CODEX_HOME ? { codexHome: path.resolve(process.env.CODEX_HOME) } : {}),
  }
}
let dirs: string[] | null = null
export const pathDirs = () => (dirs ??= process.env.VAULTITE_SETUP_HOME ? [] : Setup.shellPath(where()))
export const forgetDirs = () => { dirs = null }

export function showSetup() {
  if (setupWin && !setupWin.isDestroyed()) return setupWin.focus()
  setupWin = new AppWindow({
    // (useContentSize: a Linux window frame is outside it)
    width: 560, height: 520, useContentSize: true, resizable: false, maximizable: false, fullscreenable: false, show: false, title: "Set up Vaultite",
    ...chrome(), backgroundColor: background(),
    webPreferences: { preload: PRELOAD, sandbox: true, contextIsolation: true },
  })
  void setupWin.ready.then(() => { setupWin?.show(); prefetchCode(ROOT, ["electron"]) })
  const win = setupWin
  win.on("closed", () => {
    setupWin = null
    void import("./setupserve.ts").then((m) => m.dropChosen())
  })
  guard(win, pathToFileURL(DIST).href)
  void import("./setupserve.ts").then(() => { if (!win.isDestroyed()) void win.loadFile(path.join(DIST, "onboarding.html")) })
}

export function serverUrl(typed: string) {
  const t = typed.trim()
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(t) ? t : `https://${t}`)
    return /^https?:$/.test(u.protocol) && u.hostname ? u.origin : null
  } catch { return null }
}

