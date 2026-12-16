import fs from "node:fs"
import { serviceEnv } from "../core/service.ts"
import { answers, servingOf, type Serving } from "../core/serving.ts"

type Service = { vault: string; port: number }

const real = (p: string) => { try { return fs.realpathSync(p) } catch { return p } }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function serviceFor(vault: string): Service | null {
  const env = serviceEnv()
  return env.VAULTITE_VAULT && real(env.VAULTITE_VAULT) === real(vault) ? { vault: env.VAULTITE_VAULT, port: Number(env.PORT || 8793) } : null
}

export const attachable = (vault: string) => !!servingOf(vault) || !!serviceFor(vault)

const ANSWERING_UNCLAIMED_MS = 15_000

export async function servedHere(vault: string, service = serviceFor(vault), wait = 90_000): Promise<Serving | null> {
  const now = servingOf(vault)
  if (now || !service) return now
  let heard = 0
  for (const end = Date.now() + wait; Date.now() < end; await sleep(500)) {
    const s = servingOf(vault)
    if (s) return s
    if (!heard && await answers(service.port)) heard = Date.now()
    if (heard && Date.now() - heard > ANSWERING_UNCLAIMED_MS) break
  }
  throw new Error(heard
    ? `its service (vau service) answers on port ${service.port} but doesn't say it serves this vault: restart it (vau service install --vault <folder>)`
    : `its service (vau service) didn't start in ${Math.round(wait / 1000)} s: see ~/Library/Logs/vaultite.log`)
}
