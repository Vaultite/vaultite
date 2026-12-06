import type { z } from "zod"
import { APP } from "./ipcapp.ts"
import { DIALOGS, FILES } from "./ipcfiles.ts"
import type { Call, Row } from "./ipcrow.ts"
import { VAULTS } from "./ipcvaults.ts"
import { APPS, APPS_REOPEN } from "./ipcapps.ts"
import { SETUP } from "./ipcsetup.ts"
import { BOOT } from "./ipcboot.ts"
import { UPDATES } from "./ipcupdates.ts"
import { WINDOWS } from "./ipcwindows.ts"

export const IPC = { ...BOOT, ...SETUP, ...VAULTS, ...FILES, ...DIALOGS, ...WINDOWS, ...UPDATES, ...APP, ...APPS, ...APPS_REOPEN }
export type Channel = keyof typeof IPC

type Leaf = Channel | { sync: Channel }
type Bridge = { [member: string]: Leaf | Bridge | { maybe: Leaf | Bridge } }
const maybeMissing = <T extends Leaf | Bridge>(of: T) => ({ maybe: of })
const sync = <C extends Channel>(channel: C) => ({ sync: channel })

export const BRIDGE = {
  vaults: "vaults:list",
  openVault: "vaults:open",
  createVault: "vaults:create",
  removeVault: "vaults:remove",
  setNickname: maybeMissing("vaults:nickname"),
  pickFolder: "vaults:pick",
  revealVault: "vaults:reveal",
  manageVaults: "vaults:manage",
  openSandbox: maybeMissing("vaults:sandbox"),
  connectServer: maybeMissing("vaults:connect"),
  setup: maybeMissing("app:setup"),
  welcome: maybeMissing("app:welcome"),
  computerUse: maybeMissing("app:computer-use"),
  onboarding: maybeMissing({ info: "setup:info", pick: "setup:pick", choose: "setup:choose", vau: "setup:vau", sandbox: "setup:sandbox", finish: "setup:finish" }),
  copyIn: "files:copy-in",
  openOutside: "files:open",
  pickOutside: "files:pick",
  pathKind: maybeMissing("files:kind"),
  showFolder: maybeMissing("files:show"),
  dialogSync: maybeMissing(sync("dialog:sync")),
  printToPDF: maybeMissing("print:pdf"),
  revealPdf: maybeMissing("print:reveal"),
  raiseWindow: maybeMissing("window:raise"),
  lights: maybeMissing("window:lights"),
  bare: maybeMissing("window:bare"),
  onTop: maybeMissing("window:on-top"),
  translucent: maybeMissing({ set: "window:translucent" }),
  interfaceSize: maybeMissing({ get: "window:zoom", step: "window:zoom-step" }),
  capture: maybeMissing("page:capture"),
  dragGhost: maybeMissing("drag:ghost"),
  pdfZoom: maybeMissing("pdf:zoom"),
  lookUp: maybeMissing("text:look-up"),
  learnWord: maybeMissing("text:learn"),
  restartToUpdate: "app:update-restart",
  updates: maybeMissing({ get: "app:updates", set: "app:updates-set", safe: "app:update-safe" }),
  ready: "app:ready",
  drawn: maybeMissing("app:drawn"),
  notify: maybeMissing("app:notify"),
  permission: maybeMissing("app:permission"),
  microphone: maybeMissing("media:microphone"),
  syncMenu: maybeMissing("menu:sync"),
  dock: maybeMissing({ set: "dock:set", custom: "dock:custom", pick: "dock:pick" }),
  apps: maybeMissing({ list: "apps:list", trusted: "apps:trusted", show: "apps:show", open: maybeMissing("apps:open"), release: "apps:release",
    close: maybeMissing("apps:close"), icons: maybeMissing("apps:icons"), focus: "apps:focus", through: "apps:through", reopen: maybeMissing("apps:reopen") }),
  login: maybeMissing({ get: "app:login", set: "app:login-set" }),
} satisfies Bridge

type Sync<R extends Row> = (...args: z.input<R["args"]>) => z.output<R["result"]>
type Member<L> = L extends Channel ? Call<(typeof IPC)[L]> : L extends { sync: infer C extends Channel } ? Sync<(typeof IPC)[C]> : Bridged<L>
export type Bridged<B> = { [K in keyof B as B[K] extends { maybe: unknown } ? never : K]: Member<B[K]> }
  & { [K in keyof B as B[K] extends { maybe: unknown } ? K : never]?: B[K] extends { maybe: infer L } ? Member<L> : never }
