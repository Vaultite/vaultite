import { agentOfTerminal, appShortcut, askedAt, closeView, isMac, isWindows, mintedHere, offerPicture, onLook, pastedFiles, span, textSize, trackSoon, openSocket, type Socket } from "@vaultite"
import type { FindOptions } from "@plugins/find/tools"
import { copy, flushCopy, pasteClipboard } from "./clipboard"
import { fileLinks } from "./fileLinks"
import { linkAction } from "./linkAction"
import { closedJustNow, parkTerminal, touch, unparkTerminal } from "./sessions"
import { codeFont, cursor, fontSize, glassy, settings, theme } from "./theme"
import { Term } from "./vt/term"
import { answers, connName, stepConn, unopened, type Conn, type ConnEffect, type ConnEvent, type Status } from "./connection"

const ACK = 128 << 10
const PIECE = 1 << 20

const base64 = (f: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result).slice(String(r.result).indexOf(",") + 1))
  r.onerror = () => reject(r.error)
  r.readAsDataURL(f)
})

export const touchScreen = () => matchMedia("(pointer: coarse)").matches

const RESIZE_SETTLE = 120
const MOVES = 30


export type Live = {
  id: string; t: Term; box: HTMLDivElement
  find: { text: string } & FindOptions
  status: Status; mounted: boolean; ended: boolean
  connectionMoves: string[]
  view: { status: (s: Status) => void; close: () => void } | null
  open: () => void; refit: () => void; send: (data: string | Uint8Array<ArrayBuffer>) => void
  claim: () => void
  sendFiles: (files: File[]) => void; restart: () => void; dispose: () => void
}

const PARKED = 4
const parked = new Map<string, Live>()

function letGo(l: Live) {
  if (parked.get(l.id) === l) { parked.delete(l.id); unparkTerminal(l.id) }
  l.dispose()
}

export function acquire(id: string): Live {
  const l = parked.get(id)
  if (!l) return create(id)
  parked.delete(id)
  unparkTerminal(id)
  return l
}

export function release(l: Live) {
  l.mounted = false
  l.view = null
  if (l.ended || closedJustNow(l.id) || parked.has(l.id)) return l.dispose()
  parked.set(l.id, l)
  parkTerminal(l.id, () => letGo(l))
  for (const old of parked.values()) if (parked.size > PARKED) letGo(old)
}

function keepPlace(t: Term) {
  let back: { show: () => void; y: number } | null = null
  return {
    hold: () => { const v = t.viewport; back = { show: t.holdFrame(), y: v.y < v.base ? v.y : -1 } },
    settle: () => {
      if (!back) return
      if (back.y >= 0) t.scrollToRow(back.y)
      back.show(); back = null
    },
  }
}

function create(id: string): Live {
  const asked = askedAt(id), opening = span("terminal.open", { agent: agentOfTerminal(id)?.name ?? "shell", how: asked === undefined ? "shown" : "asked" }, asked)
  if (asked !== undefined) opening.mark("tab")
  const c = cursor()
  // WebGL draws text on a see-through ground thin and ragged: Canvas2D under translucent pages.
  const t = new Term({
    fontFamily: codeFont(), fontSize: fontSize(textSize("terminal")), lineHeight: 1.15, mac: isMac,
    cursorStyle: c.style, cursorInactiveStyle: c.inactive, cursorBlink: c.blink, scrollback: 10000, theme: theme(), webgl: !glassy(),
    linkAction: (uri) => linkAction(uri, id),
    onCopy: copy,
  })
  const files = t.registerLinkProvider({ provideLinks: (y, done) => done(fileLinks(t, y)) })
  const box = document.createElement("div")
  box.style.width = box.style.height = "100%"
  // ⇧↩ is ESC + return, as a terminal set up for Claude Code sends it.
  t.attachCustomKeyEventHandler((e) => {
    if (e.key === "Enter" && e.shiftKey && !(e.ctrlKey || e.metaKey || e.altKey)) {
      if (e.type === "keydown") { e.preventDefault(); if (answers(conn)) send(enc.encode("\x1b\r")) }
      return false
    }
    // Off a Mac, ⌃⇧C copies and ⌃⇧V pastes (the browser's paste event, which the terminal takes), as terminals there do.
    if (!isMac && e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && (e.code === "KeyC" || e.code === "KeyV")) {
      if (e.type === "keydown") {
        e.stopPropagation()
        if (e.code === "KeyC") { e.preventDefault(); if (t.hasSelection()) copy(t.getSelection()) }
      }
      return false
    }
    // Windows, as Windows Terminal: Ctrl+C copies a selection (else it's ^C) and Ctrl+V pastes.
    if (isWindows && e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && (e.code === "KeyV" || (e.code === "KeyC" && t.hasSelection()))) {
      if (e.type === "keydown") {
        e.stopPropagation()
        if (e.code === "KeyC") { e.preventDefault(); copy(t.getSelection()); t.clearSelection() }
      }
      return false
    }
    // Off a Mac ⌃⇧ + a letter types nothing in a shell, so the app may have it (⌃⇧F finds in the terminal).
    return e.type !== "keydown" || !(e.ctrlKey || e.metaKey || e.altKey)
      || (e.ctrlKey && !e.metaKey && /^Key[A-Z]$/.test(e.code) && (isMac || !e.shiftKey)) || !appShortcut(e)
  })
  const offLook = onLook(() => {
    t.setTheme(theme())
    t.setFont(codeFont(), t.o.fontSize)
    if (opened) t.setWebgl(!glassy())
  })
  const offSettings = settings.onChange(() => t.setCursor(cursor()))

  let ws: Socket | null = null, timer = 0, opened = false
  let conn: Conn = unopened(!mintedHere(id))
  const enc = new TextEncoder()
  const setStatus = (st: Status) => { l.status = st; l.view?.status(st) }
  const over = () => { l.ended = true; if (!l.mounted) letGo(l) }
  const closeIt = () => { l.ended = true; if (l.view) return l.view.close(); closeView(`terminal/${id}`); over() }
  let shell = { cols: 0, rows: 0 }

  let shown = false
  const place = keepPlace(t)
  const firstOutput = () => { if (shown) return; shown = true; opening.mark("first output"); opening.end() }

  const run = (e: ConnEffect, bytes?: Uint8Array<ArrayBuffer>) => {
    switch (e.do) {
      case "connect": return connect(e.sock, e.attachOnly)
      case "close": return ws?.close()
      case "status": return setStatus(e.status)
      case "retry": timer = window.setTimeout(() => move({ type: "retry" }), e.ms); return
      case "cancel retry": return clearTimeout(timer)
      case "over": return over()
      case "close tab": return closeIt()
      case "reset": return t.reset()
      case "hold": return place.hold()
      case "settle": return place.settle()
      case "write": if (bytes) draw(bytes, e.replay); return
      default: { const never: never = e; return never }
    }
  }
  function move(e: ConnEvent, bytes?: Uint8Array<ArrayBuffer>) {
    const was = conn, next = stepConn(conn, e)
    conn = next.state
    if (was.at !== conn.at) l.connectionMoves = [...l.connectionMoves.slice(-MOVES + 1), `${connName(was)} --${e.type}--> ${connName(conn)}`]
    for (const x of next.effects) run(x, bytes)
  }

  let drawn = 0
  const draw = (bytes: Uint8Array<ArrayBuffer>, replay: boolean) => {
    const sock = conn.socketsAsked, n = bytes.length
    t.write(bytes, () => {
      if (replay) move({ type: "replayed", sock })
      firstOutput()
      if (sock !== conn.socketsAsked || (drawn += n) < ACK) return
      send(JSON.stringify({ t: "ack", n: drawn }))
      drawn = 0
    })
  }

  const connect = (n: number, attachOnly: boolean) => {
    l.ended = false; drawn = 0
    const path = `terminal/${encodeURIComponent(id)}?cols=${t.cols}&rows=${t.rows}&cw=${t.cellPixels.cw}&ch=${t.cellPixels.ch}&dark=${document.documentElement.classList.contains("dark") ? 1 : 0}${attachOnly ? "&attach=1" : ""}`
    const sock = openSocket(path)
    sock.binaryType = "arraybuffer"
    ws = sock
    sock.onopen = () => opening.mark("socket")
    sock.onmessage = (e) => {
      if (ws !== sock) return
      if (e.data instanceof ArrayBuffer) return move({ type: "bytes", sock: n }, new Uint8Array(e.data))
      let msg: { t?: string; fresh?: boolean; started?: string; code?: number; signal?: number; reason?: string; path?: string; machine?: string; label?: string; backend?: string; cols?: number; rows?: number; ended?: boolean; lost?: boolean
        scrollback?: number }
      try { msg = JSON.parse(e.data) } catch { return }
      if (msg.t === "size") {
        shell = { cols: msg.cols ?? 0, rows: msg.rows ?? 0 }
      } else if (msg.t === "uploaded" && msg.path) {
        t.paste(`${msg.path} `)
      } else if (msg.t === "attached") {
        opening.mark("attached")
        if (msg.started) opening.tags.server = msg.started
        if (msg.scrollback && msg.scrollback !== t.o.scrollback) t.setScrollback(msg.scrollback)
        move({ type: "attached", sock: n, fresh: !!msg.fresh, drawn: shown })
      } else if (msg.t === "blocked") {
        move({ type: "blocked", sock: n })
      } else if (msg.t === "unreachable") {
        move({ type: "unreachable", sock: n, away: { label: msg.label || msg.machine || "another machine", reason: msg.reason || "isn't answering", in: !!msg.backend } })
      } else if (msg.t === "refused") {
        move({ type: "refused", sock: n, reason: msg.reason ?? "" })
      } else if (msg.t === "gone") {
        move({ type: "gone", sock: n, ended: !!msg.ended })
      } else if (msg.t === "exit") {
        move({ type: "exit", sock: n, code: msg.code ?? 0, signal: msg.signal ?? 0, lost: !!msg.lost, ended: !!msg.ended, agent: !!agentOfTerminal(id) })
      }
    }
    sock.onclose = (e) => {
      if (ws !== sock) return
      ws = null
      move({ type: "closed", sock: n, code: e.code })
    }
  }

  const send = (data: string | Uint8Array<ArrayBuffer>) => { if (ws?.readyState === WebSocket.OPEN) ws.send(data) }
  const onBytes = t.onBytes((d, reply) => { if (!reply || answers(conn)) send(typeof d === "string" ? enc.encode(d) : d) })
  // A program redraws its whole screen for every size it's given: a run of sizes (a window dragged) is told once it settles.
  let resizing = 0, lastResize = -Infinity
  const onResize = t.onResize(() => {
    clearTimeout(resizing)
    const tell = () => { resizing = 0; send(JSON.stringify({ t: "resize", cols: t.cols, rows: t.rows, ...t.cellPixels })) }
    const now = performance.now(), lone = now - lastResize > RESIZE_SETTLE
    lastResize = now
    if (lone) tell(); else resizing = window.setTimeout(tell, RESIZE_SETTLE)
  })
  const offResizing = trackSoon("a terminal's resize", () => resizing !== 0)

  let sending = Promise.resolve()
  const sendFiles = (files: File[]) => {
    for (const f of files) sending = sending.then(async () => {
      const id = Math.random().toString(36).slice(2), name = f.name || `pasted.${f.type.split("/")[1] || "png"}`
      for (let at = 0; at < f.size || at === 0; at += PIECE) {
        while (ws?.readyState === WebSocket.OPEN && ws.bufferedAmount > PIECE * 4) await new Promise((r) => setTimeout(r, 50))
        if (ws?.readyState !== WebSocket.OPEN) { t.write(`\r\n${name}: not sent (the connection dropped)\r\n`); return }
        send(JSON.stringify({ t: "upload", id, name, data: await base64(f.slice(at, at + PIECE)), last: at + PIECE >= f.size }))
      }
    }, () => {})
  }
  const onPaste = (e: ClipboardEvent) => {
    const files = pastedFiles(e.clipboardData)
    if (!files.length) return
    e.preventDefault(); e.stopImmediatePropagation()
    sendFiles(files)
  }
  const onDragOver = (e: DragEvent) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault() }
  const onDrop = (e: DragEvent) => {
    const files = Array.from(e.dataTransfer?.files ?? [])
    if (!files.length) return
    e.preventDefault()
    sendFiles(files)
    t.focus()
  }
  const claim = () => {
    if (!l.mounted || !box.clientWidth || ws?.readyState !== WebSocket.OPEN) return
    l.refit()
    if (shell.cols && (shell.cols !== t.cols || shell.rows !== t.rows)) send(JSON.stringify({ t: "resize", cols: t.cols, rows: t.rows, ...t.cellPixels }))
  }
  // Measuring the box on every key forced a layout of the page per keystroke.
  const claimIfTaken = () => { if (shell.cols && (shell.cols !== t.cols || shell.rows !== t.rows)) claim() }
  const onFocus = () => { touch(id); claim() }
  box.addEventListener("paste", onPaste, true)
  box.dataset.fileDrop = ""
  // Windows: a right-click copies the selection, else pastes, as Windows Terminal's does.
  const onRightClick = (e: MouseEvent) => {
    if (!isWindows || touchScreen()) return
    e.preventDefault(); e.stopPropagation()
    if (t.hasSelection()) { copy(t.getSelection()); t.clearSelection() } else pasteClipboard(t, sendFiles)
    t.focus()
  }
  box.addEventListener("contextmenu", onRightClick, true)
  box.addEventListener("dragover", onDragOver)
  box.addEventListener("drop", onDrop)
  box.addEventListener("pointerdown", flushCopy, true)
  box.addEventListener("keydown", flushCopy, true)
  box.addEventListener("pointerdown", claimIfTaken, true)
  box.addEventListener("keydown", claimIfTaken, true)
  const onShown = () => { if (document.visibilityState === "visible") { move({ type: "shown" }); claim() } }
  window.addEventListener("focus", onShown)
  document.addEventListener("visibilitychange", onShown)

  const l: Live = {
    id, t, box, find: { text: "", caseSensitive: false, wholeWord: false, regexp: false }, status: { kind: "connecting", tries: 0 }, mounted: false, ended: false, connectionMoves: [], view: null, send, sendFiles, claim,
    open: () => {
      if (opened) return
      opened = true
      opening.mark("view")
      t.open(box)
      offerPicture(t.screenEl, () => t.picture())
      t.textarea.addEventListener("focus", onFocus)
      l.refit()
      opening.mark("terminal")
      move({ type: "open" })
    },
    refit: () => { t.fit() },
    restart: () => { move({ type: "restart" }); t.focus() },
    dispose: () => {
      if (conn.at.kind === "disposed") return
      move({ type: "dispose" })
      clearTimeout(resizing)
      offLook(); offSettings(); offResizing(); files.dispose(); onBytes.dispose(); onResize.dispose()
      t.textarea?.removeEventListener("focus", onFocus)
      window.removeEventListener("focus", onShown)
      document.removeEventListener("visibilitychange", onShown)
      t.dispose()
      box.remove()
    },
  }
  return l
}
