import fs from "node:fs"
import path from "node:path"

const HOUR = 60 * 60_000

export type ShipItPlaces = { appId: string; caches: string; tmp: string; now: number }

const names = (dir: string) => { try { return fs.readdirSync(dir) } catch { return [] } }
const readOr = (file: string) => { try { return fs.readFileSync(file, "latin1") } catch { return "" } }
const isDir = (p: string) => { try { return fs.lstatSync(p).isDirectory() } catch { return false } }
const olderThanAnHour = (p: string, now: number) => { try { return now - fs.statSync(p).mtimeMs > HOUR } catch { return false } }

export function shipItLeftovers(p: ShipItPlaces): string[] {
  const own = path.join(p.caches, `${p.appId}.ShipIt`), stagedNow = readOr(path.join(own, "ShipItState.plist"))
  const failedUpdates = names(own).filter((n) => n.startsWith("update.") && !stagedNow.includes(`/${n}/`)).map((n) => path.join(own, n))
  const setAside = names(p.tmp).filter((n) => n.startsWith(`${p.appId}.ShipIt.`)).map((n) => path.join(p.tmp, n)).filter((d) => olderThanAnHour(d, p.now))
  return [...failedUpdates, ...setAside].filter(isDir)
}

export async function removeShipItLeftovers(p: ShipItPlaces): Promise<string[]> {
  const gone: string[] = []
  for (const d of shipItLeftovers(p)) {
    const removed = await writable(d).then(() => fs.promises.rm(d, { recursive: true, force: true })).then(() => true, () => false)
    if (removed) gone.push(d)
  }
  return gone
}

async function writable(dir: string) {
  await fs.promises.chmod(dir, 0o755)
  for (const e of await fs.promises.readdir(dir, { withFileTypes: true })) if (e.isDirectory()) await writable(path.join(dir, e.name))
}
