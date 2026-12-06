import fs from "node:fs"
import path from "node:path"
import type { VaultTest } from "./harness.ts"
import { askedBy, ipcProblems, servedBy } from "../../check_ipc.ts"
import { IPC } from "../../../core/desktop/ipc.ts"
import { argsUpToRow } from "../../../core/desktop/ipcrow.ts"

const ROOT = path.resolve(import.meta.dirname, "../../..")
const PRELOAD = fs.readFileSync(path.join(ROOT, "electron/preload.cjs"), "utf8")

export default async ($: VaultTest) => {
  const now = await ipcProblems()
  $.check("desktop ipc: every channel the page asks is a row, served by the main process, and bound as the table says", !now.length, now)
  $.check("desktop ipc: the channels found are the page's whole bridge", askedBy(PRELOAD).size >= 104, askedBy(PRELOAD).size)
  const renamed = await ipcProblems(ROOT, PRELOAD.replace('call("vaults:list")', 'call("vaults:lists")'))
  $.check("desktop ipc: a channel renamed in the preload alone fails the check, naming both sides",
    renamed.some((p) => p.includes("'vaults:lists'") && p.includes("no row")) && renamed.some((p) => p.includes("'vaults:list' is a row")), renamed)
  const rebound = await ipcProblems(ROOT, PRELOAD.replace("openVault: call(", "openVaults: call("))
  $.check("desktop ipc: a member renamed in the preload alone fails the check", rebound.some((p) => p.includes("window.vaultite.openVaults")) && rebound.some((p) => p.includes("window.vaultite.openVault,")), rebound)
  const always = await ipcProblems(ROOT, PRELOAD.replace('ready: call("app:ready"),', 'ready: MAC ? call("app:ready") : undefined,'))
  $.check("desktop ipc: a member some platforms lack must be maybeMissing in the table", always.some((p) => p.includes("window.vaultite.ready is missing")), always)
  const served = servedBy(['serve(FILES, {', 'ipcMain.handle("app:loaded", f)', 'hear(ipcMain, "vaultite:place", f)'], new Map([["FILES", ["files:open"]], ["WEB", ["web:open"]]]))
  $.check("desktop ipc: a family handed to a serve function serves its rows, a channel handled by name serves itself", [...served].sort().join() === "app:loaded,files:open,vaultite:place", [...served])
  const args = (channel: keyof typeof IPC, given: unknown[]) => { try { return argsUpToRow(channel, IPC[channel], given) } catch (e) { return e instanceof Error ? e.message : String(e) } }
  $.check("desktop ipc: optional arguments left out, given as undefined, or extra ones a newer page sends, are taken",
    JSON.stringify([args("window:on-top", []), args("window:on-top", [undefined]), args("window:raise", [null]), args("apps:release", [3, true, "more"])]) === JSON.stringify([[], [null], [null], [3, true]]),
    [args("window:on-top", []), args("window:raise", [null]), args("apps:release", [3, true, "more"])])
  $.check("desktop ipc: a refused call names its channel and the argument", String(args("window:zoom-step", [2])).startsWith("window:zoom-step refused argument 1: ") && args("window:raise", []) === "window:raise refused the call: argument 1 is missing", [args("window:zoom-step", [2]), args("window:raise", [])])
  $.check("desktop ipc: …and a field inside one", String(args("drag:ghost", [{ x: 1, y: 1, width: 1, height: 1, radius: 0 }])).startsWith("drag:ghost refused argument 1 (grab): "), args("drag:ghost", [{ x: 1, y: 1, width: 1, height: 1, radius: 0 }]))
}
