import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

const LOADED_BY_COMMANDS_UNHASHED = ["node_modules", ".venv", ".npmrc", ".env", ".yarnrc", ".yarnrc.yml", ".pnpmfile.cjs", ".python-version", ".node-version", ".nvmrc", ".tool-versions"]
const WRITTEN_BY_RUNS = new Set([".cache", "__pycache__"])

function stats(at: string, rel: string, out: string[]) {
  const st = fs.lstatSync(at, { throwIfNoEntry: false })
  if (!st) return
  if (st.isSymbolicLink()) { out.push(`${rel}\0->${fs.readlinkSync(at)}`); return }
  if (!st.isDirectory()) { out.push(`${rel}\0${st.size}\0${Math.floor(st.mtimeMs)}`); return }
  for (const name of fs.readdirSync(at).sort()) if (!WRITTEN_BY_RUNS.has(name)) stats(path.join(at, name), `${rel}/${name}`, out)
}

export function besideOf(dir: string) {
  const out: string[] = []
  for (const name of LOADED_BY_COMMANDS_UNHASHED) stats(path.join(dir, name), name, out)
  return out.length ? crypto.createHash("sha256").update(out.join("\n")).digest("hex").slice(0, 16) : ""
}
