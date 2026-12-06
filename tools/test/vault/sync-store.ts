import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { mock } from "node:test"
import type { VaultTest } from "./harness.ts"
import { DiskStore } from "../../../plugins/core/sync/disk.ts"
import { sha256hex } from "../../../core/plugins.ts"

export default async ({ check }: VaultTest) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sync-store-")), store = new DiskStore(dir), bytes = new TextEncoder().encode("a blob\n"), h = sha256hex(bytes)
  const looks = () => { const m = mock.method(fs, "existsSync"); for (let i = 0; i < 50; i++) store.hasBlob(h); m.mock.restore(); return m.mock.callCount() }
  try {
    const absent = [store.hasBlob(h), looks()]
    fs.mkdirSync(path.dirname(store.blobPath(h)), { recursive: true })
    fs.writeFileSync(store.blobPath(h), bytes)
    const found = [store.hasBlob(h), looks()]
    check("sync store: a blob not here is looked for each time (another writer may bring it); found once, it isn't looked for again",
      JSON.stringify([absent, found]) === "[[false,50],[true,0]]", [absent, found])
    fs.writeFileSync(store.blobPath(h), "not those bytes\n")
    const broken = [store.blob(h), store.hasBlob(h)]
    store.putBlob(h, bytes)
    check("sync store: one found broken is gone, and here again once put back", JSON.stringify(broken) === "[null,false]" && looks() === 1 && store.hasBlob(h), broken)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
