import fs from "node:fs"
import path from "node:path"
import { z } from "zod"
import { type Mode, modeOf } from "./chatprotocol.ts"

export type Account = { id: string; dir: string; label: string; private: boolean }

const Settings = z.looseObject({
  permissions: z.looseObject({ defaultMode: z.string().optional().catch(undefined) }).optional().catch(undefined), model: z.unknown().optional(),
  effortLevel: z.unknown().optional(), modelSettings: z.record(z.string(), z.looseObject({ effortLevel: z.unknown().optional() }).catch({})).optional().catch(undefined),
}).catch({})

export function accountDefaults(accounts: () => Account[]) {
  function settingsOf(account: string) {
    const a = accounts().find((x) => x.id === account)
    if (!a) return null
    try { return Settings.parse(JSON.parse(fs.readFileSync(path.join(a.dir, "settings.json"), "utf8"))) } catch { return null }
  }
  return {
    modeDefault: (account: string): Mode => modeOf(settingsOf(account)?.permissions?.defaultMode) ?? "auto",
    modelDefault(account: string) {
      const m = settingsOf(account)?.model
      return typeof m === "string" ? m : ""
    },
    effortDefault(account: string, model = "") {
      const st = settingsOf(account), v = st?.modelSettings?.[model]?.effortLevel ?? st?.effortLevel
      return typeof v === "string" ? v : ""
    },
  }
}
