import { app, dialog, ipcMain, nativeImage, Notification, type OpenDialogOptions, shell, systemPreferences } from "electron"
import { AppWindow } from "./appwindow.ts"
import fs from "node:fs"
import path from "node:path"
import { MENU } from "./callwire.ts"
import { stripKit, webHandlers } from "./web.ts"
import { modeChanged, pageSafe, restartToUpdate, updatable, windowReady } from "./updates.ts"
import { appHandlers } from "./apps.ts"
import { dictationHandlers } from "./dictation.ts"
import { setTranslucent } from "./translucency.ts"
import { hideGhost, showGhost } from "./dragghost.ts"
import { sandboxPath } from "./sandbox.ts"
import { plainText } from "../core/plainerror.ts"
import * as Setup from "./setup.ts"
import { MAC, WIN } from "./mainbase.ts"
import { applyLights, bare, BUTTONS, CONTROLS_HEIGHT, LIGHTS, setLights } from "./titlebar.ts"
import { buildMenu, find, helperPrefs, known, learnNames, listedNames, remotes, save, setHelperPrefs, setKnown, setRemotes, setUpdates, updates, zoom } from "./vaultlist.ts"
import { macPermissions, popouts, wins } from "./servers.ts"
import { shellReady } from "./shellready.ts"
import { focusedVault, manager, openVault, sandbox, showManager, waiting } from "./vaultwindow.ts"
import { openRemote, probe, remoteWins } from "./remotewin.ts"
import { folderName, serve, serveSync, serveWindow, who } from "./handle.ts"
import { DIALOGS, FILES } from "../core/desktop/ipcfiles.ts"
import { WINDOWS } from "../core/desktop/ipcwindows.ts"
import { UPDATES } from "../core/desktop/ipcupdates.ts"
import { APP } from "../core/desktop/ipcapp.ts"
import { VAULTS } from "../core/desktop/ipcvaults.ts"
import { APPS, APPS_REOPEN } from "../core/desktop/ipcapps.ts"
import { WEB } from "../core/desktop/ipcweb.ts"
import { pathDirs, serverUrl, showSetup, where } from "./setupwin.ts"
import { copyIn, openFiles, pathKind, pickOutside, showFolder } from "./fromoutside.ts"
import { IMAGE_TYPES, zoomBy } from "./appmenu.ts"
import { applyDockIcon, DOCK_ICON } from "./dockicon.ts"
import { pageDrawn } from "./lastscreen.ts"
import { logger } from "../core/log.ts"

const log = logger("desktop")

serve(VAULTS, {
  "vaults:list": async ({ w }) => {
    await learnNames()
    const local = [...known].sort((a, b) => (b.last ?? 0) - (a.last ?? 0)), names = listedNames(local.map((v) => v.path))
    return {
      current: w?.vault.path ?? null, home: app.getPath("home"),
      vaults: [...local.map((v, i) => ({ path: v.path, name: names[i], nickname: v.nickname, open: wins.has(v.path), sandbox: v.path === sandboxPath() || undefined })),
        ...remotes.map((r) => ({ path: r.url, name: r.name, open: remoteWins.has(r.url), remote: true }))],
    }
  },
  "vaults:open": async (_, p) => {
    if (remotes.some((r) => r.url === p)) return openRemote(p)
    await openVault(p)
    for (const f of waiting.splice(0)) await openFiles([f], null)
  },
  "vaults:create": async (_, parent, name) => {
    const clean = folderName(name)
    if (!clean || clean.startsWith(".")) throw new Error("the vault needs a name")
    const p = path.join(parent, clean)
    if (fs.existsSync(p) && fs.readdirSync(p).length) throw new Error(`${p} already exists and isn't empty`)
    fs.mkdirSync(p, { recursive: true })
    await openVault(p)
  },
  "vaults:sandbox": async () => { await sandbox() },
  "vaults:connect": async (_, typed) => {
    const url = serverUrl(typed)
    if (!url) throw new Error("That isn't a web address")
    const r = await probe(url)
    if (!r.ok) throw new Error(`${r.error}. Is it on, and is Tailscale on here?`)
    openRemote(url)
  },
  "vaults:remove": (_, p) => {
    setKnown(known.filter((v) => v.path !== p))
    setRemotes(remotes.filter((r) => r.url !== p))
    save()
    buildMenu()
  },
  "vaults:nickname": (_, p, nickname) => import("./nicknames.ts").then((n) => n.setNickname(p, nickname)),
  "vaults:pick": async ({ w }) => {
    const opts = { properties: ["openDirectory", "createDirectory"] } satisfies OpenDialogOptions
    const parent = w?.win ?? manager
    const r = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts)
    return r.canceled ? null : r.filePaths[0] ?? null
  },
  "vaults:reveal": (_, p) => { if (find(p)) shell.showItemInFolder(p) },
  "vaults:manage": () => showManager(),
  "app:setup": () => showSetup(),
  "app:welcome": ({ w }) => {
    if (!w?.welcome) return false
    w.welcome = false
    return true
  },
  "app:computer-use": async ({ w }) => {
    if (!w || !MAC) return {}
    const at = where(), vault = w.vault.path, failed: Record<string, string> = {}
    for (const h of Setup.harnesses(at, pathDirs(), vault)) {
      if (!h.path || h.extra?.kind !== "computer-use" || h.extra.state !== "off") continue
      try { await (h.id === "codex" ? Setup.setCodexComputerUse(at, h.path) : Setup.setClaudeComputerUse(at, vault)) } catch (e) { failed[h.id] = plainText(e, "Couldn't turn on computer use") }
    }
    return failed
  },
})
serve(FILES, {
  "files:copy-in": ({ w }, paths, folder, move) => {
    if (!w) throw new Error("no vault here")
    return copyIn(w, paths, folder, move)
  },
  "files:open": ({ w }, paths) => openFiles(paths, w),
  "files:pick": async ({ w }) => pickOutside(w),
  "files:kind": (_, p) => pathKind(p),
  "files:show": (_, p) => showFolder(p),
  "print:pdf": async ({ w }, name) => {
    if (!w) throw new Error("no vault here")
    const file = `${name.replace(/[/\\:*?"<>|]/g, " ").trim() || "Untitled"}.pdf`
    const r = await dialog.showSaveDialog(w.win, { defaultPath: path.join(app.getPath("downloads"), file), filters: [{ name: "PDF", extensions: ["pdf"] }] })
    if (r.canceled || !r.filePath) return null
    const letter = ["US", "CA", "MX", "PH"].includes(app.getLocaleCountryCode())
    const pdf = await w.win.webContents.printToPDF({ printBackground: true, pageSize: letter ? "Letter" : "A4", preferCSSPageSize: true })
    fs.writeFileSync(r.filePath, pdf)
    return r.filePath
  },
  "print:reveal": (_, p) => { if (p.endsWith(".pdf")) shell.showItemInFolder(p) },
})
const DIALOG_KEYS = ["title", "defaultPath", "buttonLabel", "filters", "properties", "message", "detail", "nameFieldLabel", "showsTagField", "buttons", "type", "defaultId", "cancelId", "checkboxLabel", "noLink"]
serveSync(DIALOGS, {
  "dialog:sync": ({ w, e }, kind, options) => {
    const o = Object.fromEntries(Object.entries(options ?? {}).filter(([k]) => DIALOG_KEYS.includes(k)))
    const parent = w?.win ?? AppWindow.fromWebContents(e.sender)
    if (!parent) throw new Error("no window")
    return kind === "open" ? dialog.showOpenDialogSync(parent, o) ?? null
      : kind === "save" ? dialog.showSaveDialogSync(parent, o) || null
        : dialog.showMessageBoxSync(parent, { message: "", ...o })
  },
})
serve(UPDATES, {
  "app:update-restart": () => restartToUpdate(true),
  "app:updates": () => ({ mode: updates, available: updatable() }),
  "app:updates-set": (_, mode) => {
    if (mode === updates) return
    setUpdates(mode)
    save()
    modeChanged()
  },
  "app:update-safe": ({ w, e }, safe) => { if (w) pageSafe(e.sender, safe) },
  "app:login": () => ({ on: app.getLoginItemSettings().openAtLogin }),
  "app:login-set": (_, on) => {
    if (app.getLoginItemSettings().openAtLogin !== on) app.setLoginItemSettings({ openAtLogin: on })
    setHelperPrefs({ ...helperPrefs, login: on })
    save()
  },
})
const CONTROLS_WIDTH = 138 // (three caption buttons of 46 DIP)
serve(WINDOWS, {
  "text:look-up": ({ e }) => { e.sender.showDefinitionForSelection() },
  "text:learn": ({ e }, word) => { e.sender.session.addWordToSpellCheckerDictionary(word) },
  "window:lights": ({ e }, at) => {
    const w = AppWindow.fromWebContents(e.sender)
    if (!MAC || !w) return
    if (at && typeof at === "object" && Number.isFinite(at.x) && Number.isFinite(at.mid)) {
      const z = e.sender.getZoomFactor()
      setLights(w, { x: Math.round(LIGHTS.x + at.x * z), y: Math.round(at.mid * z - BUTTONS.height / 2) })
    } else if (at) w.setWindowButtonVisibility(true)
    else setLights(w, null)
    const v = [...wins.values()].find((x) => x.win === w)?.vault
    if (v && !!v.lightsOff !== !at) { if (at) delete v.lightsOff; else v.lightsOff = true; save() }
    return { zoom: e.sender.getZoomFactor(), inset: LIGHTS.x, ...BUTTONS }
  },
  "window:bare": async ({ e }, on) => {
    const w = AppWindow.fromWebContents(e.sender)
    if (!MAC || !w || !popouts.has(e.sender)) return false
    const k = await stripKit()
    if (!on) { k.noStrip(w); bare.delete(w) }
    else if (!k.hasStrip(w)) {
      bare.set(w, k)
      const run = (id: string) => () => { if (!w.isDestroyed()) w.webContents.send("vaultite", { type: "command", id }) }
      k.topStrip(w, () => applyLights(w), { page: w.webContents, pin: run("window:on-top"),
        menu: () => [{ label: "Show window bars", click: run("window:bars") }, { label: "Keep window on top", type: "checkbox", checked: w.isAlwaysOnTop(), click: run("window:on-top") }] })
    }
    applyLights(w)
    return on
  },
  "window:on-top": async ({ e }, on) => {
    const w = AppWindow.fromWebContents(e.sender)
    if (w && typeof on === "boolean") (await import("./ontop.ts")).setOnTop(w, on)
    return !!w?.isAlwaysOnTop()
  },
  "window:raise": ({ w }, popout, focus) => {
    const pages = w ? [w.win.webContents, ...[...popouts].filter(([, of]) => of === w).map(([wc]) => wc)] : []
    return import("./raise.ts").then((m) => m.raise(pages, popout, focus === true))
  },
  "window:translucent": ({ e }, on) => {
    const w = AppWindow.fromWebContents(e.sender)
    return w ? setTranslucent(w, on) : { on: false }
  },
  "window:controls": ({ e }, o) => {
    const w = AppWindow.fromWebContents(e.sender)
    if (!WIN || !w) return null
    const z = e.sender.getZoomFactor()
    const color = (x: unknown) => (typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x) ? x : undefined)
    const height = typeof o.height === "number" && Number.isFinite(o.height) ? Math.round(Math.min(64, Math.max(28, o.height * z))) : CONTROLS_HEIGHT
    w.setTitleBarOverlay({ color: color(o.color), symbolColor: color(o.symbol), height })
    return { width: Math.ceil(CONTROLS_WIDTH / z) }
  },
  "page:capture": async ({ e }, rect) => {
    const r = rect && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) && rect.width >= 1 && rect.height >= 1
      ? { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) } : undefined
    let img = await e.sender.capturePage(r)
    while (img.toPNG().length > 20 << 20 && img.getSize().width > 200) img = img.resize({ width: Math.round(img.getSize().width / 2) })
    return { png: img.toPNG().toString("base64"), ...img.getSize() }
  },
  "drag:ghost": ({ e }, look) => {
    const n = (x: unknown) => typeof x === "number" && Number.isFinite(x)
    if (look && [look.x, look.y, look.width, look.height, look.radius, look.grab.x, look.grab.y].every(n)) return showGhost(e.sender, look)
    hideGhost()
    return false
  },
  "pdf:zoom": async ({ w }, src, step) => {
    if (!w) throw new Error("no vault here")
    return (await import("./pdfzoom.ts")).zoomPdf(w.win.webContents, src, step)
  },
  "window:zoom": () => zoom,
  "window:zoom-step": (_, step) => zoomBy(step),
})

// A Notification nothing refers to is collected, and its click lost.
const shown = new Set<Notification>()
serve(APP, {
  "app:ready": ({ w }) => {
    if (!w) return []
    w.ready = true
    windowReady(w)
    shellReady(w)
    return w.queue.splice(0)
  },
  "app:drawn": ({ w }) => { if (w) pageDrawn(w.win) },
  "app:notify": ({ w }, title, body) => new Promise<boolean>((resolve) => {
    if (!w || !Notification.isSupported()) return resolve(false)
    const n = new Notification({ title: title.slice(0, 120), body: body.slice(0, 300) })
    const done = (clicked: boolean) => { shown.delete(n); resolve(clicked) }
    n.on("click", () => {
      if (w.win.isMinimized()) w.win.restore()
      w.win.show()
      w.win.focus()
      app.focus({ steal: true })
      done(true)
    })
    n.on("close", () => done(false))
    n.on("failed", () => done(false))
    shown.add(n)
    n.show()
  }),
  "app:permission": async (_, id) => { if (MAC) await (await macPermissions()).permissionAct(id) },
  // macOS asks once whether Vaultite may use the microphone; the page's getUserMedia works only after.
  "media:microphone": async () => !MAC || systemPreferences.askForMediaAccess("microphone"),
  "menu:sync": ({ w }, snap) => {
    const menu = MENU.safeParse(snap).data
    if (!w || !menu) return
    w.menu = menu
    if (focusedVault() === w) buildMenu()
  },
  "dock:set": (_, png) => {
    if (png === null) fs.rmSync(DOCK_ICON(), { force: true })
    else {
      const img = nativeImage.createFromDataURL(png)
      if (img.isEmpty()) throw new Error("not an image")
      fs.writeFileSync(DOCK_ICON(), img.toPNG())
    }
    applyDockIcon()
  },
  "dock:custom": () => fs.existsSync(DOCK_ICON()),
  "dock:pick": async ({ w }) => {
    const opts = { properties: ["openFile"], filters: [{ name: "Images", extensions: Object.keys(IMAGE_TYPES) }] } satisfies OpenDialogOptions
    const r = w ? await dialog.showOpenDialog(w.win, opts) : await dialog.showOpenDialog(opts)
    const file = r.canceled ? null : r.filePaths[0]
    const type = file && IMAGE_TYPES[path.extname(file).slice(1).toLowerCase()]
    return file && type ? `data:${type};base64,${fs.readFileSync(file).toString("base64")}` : null
  },
})
serve(APPS_REOPEN, {
  "apps:reopen": ({ w }) => {
    if (!w) throw new Error("no vault here")
    const p = w.vault.path, server = w.server
    w.ending = true
    const gone = new Promise<void>((ok) => { if (!server || server.exitCode !== null || server.signalCode) ok(); else server.once("exit", () => ok()) })
    w.win.once("closed", () => void gone.then(() => openVault(p)).catch((e) => log.error("the vault didn't open again", e, { path: p })))
    w.win.close()
  },
})
serveWindow(APPS, appHandlers)
serveWindow(WEB, webHandlers)
for (const [name, fn] of Object.entries(MAC ? dictationHandlers : {})) {
  ipcMain.handle(name, (e, ...args) => {
    const w = who(e), win = AppWindow.fromWebContents(e.sender)
    if (!w || !win) throw new Error("no vault here")
    return fn(win, ...args)
  })
}
