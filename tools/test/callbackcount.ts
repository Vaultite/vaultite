// A QA server's preload (tools/qa.ts, for web/qa/wakeups.mjs): on SIGUSR2, the callbacks its loop ran so far, by kind, to VAULTITE_CALLBACKS_FILE.
import { createHook } from "node:async_hooks"
import fs from "node:fs"

const file = process.env.VAULTITE_CALLBACKS_FILE
if (file) {
  const kindOf = new Map<number, string>(), ran: Record<string, number> = {}
  createHook({
    init(id, type) { if (type !== "PROMISE") kindOf.set(id, type) },
    before(id) { const kind = kindOf.get(id); if (kind) ran[kind] = (ran[kind] ?? 0) + 1 },
    destroy(id) { kindOf.delete(id) },
  }).enable()
  process.on("SIGUSR2", () => {
    fs.writeFileSync(`${file}.${process.pid}`, JSON.stringify(ran))
    fs.renameSync(`${file}.${process.pid}`, file)
  })
}
