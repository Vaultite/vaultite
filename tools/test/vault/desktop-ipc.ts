// The page's channels into the desktop app's main process (electron/preload.cjs), held equal on both sides.
import fs from "node:fs"
import path from "node:path"
import type { VaultTest } from "./harness.ts"

const ROOT = path.resolve(import.meta.dirname, "../../..")
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), "utf8")

/** What preload.cjs asks the main process: invoked, sent or sent and waited on. */
export function pageChannels(text = read("electron/preload.cjs")) {
  return new Set([...text.matchAll(/\b(?:call|invoke|ipcRenderer\.(?:invoke|send|sendSync))\(\s*"([^"]+)"/g)].map((m) => m[1]!))
}

// Other pages' channels the main process serves too: the web pages' preload, the player bar, the companion's windows.
const ELSEWHERE = /^(vaultite:web:|vaultite:(darkmode|adblock|sitestyles|logins|passkey|ext|sheet|google-agent)\b|player:|screen:|panel:|island:|overlay:)/

/** What the main process serves (electron/, the browser engine's own features apart), by how each is registered. */
export function mainChannels() {
  const dir = path.join(ROOT, "electron"), got = new Set<string>()
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
    const text = fs.readFileSync(path.join(dir, name), "utf8")
    const own = new Set(["setupHandle", ...[...text.matchAll(/import \{([^}]*)\} from "\.\/handle\.ts"/g)].flatMap((m) => m[1]!.split(",").map((s) => s.trim())), ...(name === "handle.ts" ? ["handle"] : [])])
    for (const m of text.matchAll(/\b(\w+)\(\s*"([^"]+)"/g)) if (own.has(m[1]!) && m[1] !== "str" && m[1] !== "folderName") got.add(m[2]!)
    for (const m of text.matchAll(/\b(?:ipcMain\.(?:handle|on)|hear\(ipcMain,)\(?\s*"([^"]+)"/g)) got.add(m[1]!)
    if (/Handlers: Record<string/.test(text)) for (const m of text.matchAll(/^\s*"([a-z]+:[\w-]+)":\s*(?:async\s*)?\(/gm)) got.add(m[1]!)
  }
  for (const c of got) if (ELSEWHERE.test(c)) got.delete(c)
  return got
}

export default ($: VaultTest) => {
  const page = pageChannels(), main = mainChannels()
  const unserved = [...page].filter((c) => !main.has(c)).sort(), unasked = [...main].filter((c) => !page.has(c)).sort()
  $.check("desktop ipc: every channel the page asks is served by the main process, and every one it serves is asked", !unserved.length && !unasked.length, { unserved, unasked })
  $.check("desktop ipc: the channels found are the page's whole bridge", page.size >= 100, page.size)
}
