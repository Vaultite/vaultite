import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from "electron"
import { pathToFileURL } from "node:url"
import type { Channel } from "../core/desktop/ipc.ts"
import { argsUpToRow, channelsOf, type Rows, type Served } from "../core/desktop/ipcrow.ts"
import { appPage } from "./apppermissions.ts"
import { AppWindow } from "./appwindow.ts"
import { DIST } from "./mainbase.ts"
import { popouts, type Win, wins } from "./servers.ts"
import { manager } from "./vaultwindow.ts"

export function who(e: IpcMainInvokeEvent | IpcMainEvent): Win | null {
  const url = e.senderFrame?.url ?? ""
  for (const w of wins.values()) if (w.win.webContents === e.sender && appPage(url, `http://127.0.0.1:${w.port}`)) return w
  const pop = popouts.get(e.sender)
  if (pop && appPage(url, `http://127.0.0.1:${pop.port}`)) return pop
  if (manager && e.sender === manager.webContents && url.startsWith(pathToFileURL(DIST).href)) return null
  throw new Error("not a Vaultite window")
}
const MAIN_ONLY: ReadonlyMap<string, [] | undefined> = new Map<Channel, [] | undefined>([["app:ready", []], ["menu:sync", undefined]])

export type From = { w: Win | null; e: IpcMainInvokeEvent }
export function serve<F extends Rows>(rows: F, handlers: Served<F, From>) {
  const one = <C extends keyof F & string>(name: C) => ipcMain.handle(name, (e, ...args) => {
    const w = who(e)
    if (MAIN_ONLY.has(name) && popouts.has(e.sender)) return MAIN_ONLY.get(name)
    return handlers[name]({ w, e }, ...argsUpToRow(rows[name], args))
  })
  for (const name of channelsOf(rows)) one(name)
}
export function serveSync<F extends Rows>(rows: F, handlers: Served<F, { w: Win | null; e: IpcMainEvent }>) {
  const one = <C extends keyof F & string>(name: C) => ipcMain.on(name, (e, ...args) => {
    try { e.returnValue = handlers[name]({ w: who(e), e }, ...argsUpToRow(rows[name], args)) } catch { e.returnValue = null }
  })
  for (const name of channelsOf(rows)) one(name)
}
export function serveWindow<F extends Rows>(rows: F, handlers: Served<F, AppWindow>) {
  const one = <C extends keyof F & string>(name: C) => ipcMain.handle(name, (e, ...args) => {
    const w = who(e), win = AppWindow.fromWebContents(e.sender)
    if (!w || !win) throw new Error("no vault here")
    return handlers[name](win, ...argsUpToRow(rows[name], args))
  })
  for (const name of channelsOf(rows)) one(name)
}
export const str = (x: unknown) => { if (typeof x !== "string") throw new Error("expected text"); return x }
export const folderName = (x: unknown) => str(x).replace(/[/\\:*?"<>|]/g, " ").replace(/\s+/g, " ").trim()
