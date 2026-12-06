import fs from "node:fs"
import path from "node:path"
import type { VaultTest } from "./harness.ts"
import { askedBy, ipcProblems, servedBy } from "../../check_ipc.ts"

const ROOT = path.resolve(import.meta.dirname, "../../..")
const PRELOAD = fs.readFileSync(path.join(ROOT, "electron/preload.cjs"), "utf8")

export default async ($: VaultTest) => {
  const now = await ipcProblems()
  $.check("desktop ipc: every channel the page asks is a row, served by the main process, and bound as the table says", !now.length, now)
  $.check("desktop ipc: the channels found are the page's whole bridge", askedBy(PRELOAD).size >= 105, askedBy(PRELOAD).size)
  const renamed = await ipcProblems(ROOT, PRELOAD.replace('call("vaults:list")', 'call("vaults:lists")'))
  $.check("desktop ipc: a channel renamed in the preload alone fails the check, naming both sides",
    renamed.some((p) => p.includes("'vaults:lists'") && p.includes("no row")) && renamed.some((p) => p.includes("'vaults:list' is a row")), renamed)
  const rebound = await ipcProblems(ROOT, PRELOAD.replace("openVault: call(", "openVaults: call("))
  $.check("desktop ipc: a member renamed in the preload alone fails the check", rebound.some((p) => p.includes("window.vaultite.openVaults")) && rebound.some((p) => p.includes("window.vaultite.openVault,")), rebound)
  const always = await ipcProblems(ROOT, PRELOAD.replace('ready: call("app:ready"),', 'ready: MAC ? call("app:ready") : undefined,'))
  $.check("desktop ipc: a member some platforms lack must be maybeMissing in the table", always.some((p) => p.includes("window.vaultite.ready is missing")), always)
  const served = servedBy(['serve(FILES, {', 'ipcMain.handle("app:loaded", f)', 'hear(ipcMain, "vaultite:place", f)'], new Map([["FILES", ["files:open"]], ["WEB", ["web:open"]]]))
  $.check("desktop ipc: a family handed to a serve function serves its rows, a channel handled by name serves itself", [...served].sort().join() === "app:loaded,files:open,vaultite:place", [...served])
}
