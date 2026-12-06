import type { PluginsConfig } from "./contracts/plugins.ts"

export type Switches = Pick<PluginsConfig, "disabled" | "enabled" | "ai">

export type Switchable = { id: string; optIn: boolean; alwaysOn?: boolean; ai?: boolean; requires?: readonly string[] }

type WhereAnswersStillDiffer<P extends Switchable = Switchable> = {
  optInListedBothWays?: "off"
  requiringInACircle?: "on"
  requires?: "unasked"
  own?: (p: P, switched: boolean) => boolean
}

type Described = { id: string; tier?: string; manifest: { offByDefault?: boolean; alwaysOn?: boolean; ai?: boolean; requires?: string[] } }

export const optsIn = (tier: string | undefined, offByDefault: boolean | undefined) => tier === "vault" || offByDefault === true

export function switchableOf(p: Described, o: { aVaultPluginOptsIn: boolean } = { aVaultPluginOptsIn: true }): Switchable {
  const m = p.manifest
  return { id: p.id, optIn: optsIn(o.aVaultPluginOptsIn ? p.tier : undefined, m.offByDefault), alwaysOn: m.alwaysOn === true, ai: m.ai === true, requires: m.requires ?? [] }
}

export function switchedOn(p: Switchable, conf: Switches, o: Pick<WhereAnswersStillDiffer, "optInListedBothWays"> = {}): boolean {
  if (p.alwaysOn) return true
  if (!p.optIn) return !conf.disabled.includes(p.id)
  return conf.enabled.includes(p.id) && !(o.optInListedBothWays === "off" && conf.disabled.includes(p.id))
}

export function isOn<P extends Switchable>(p: P | undefined, conf: Switches, all: { get(id: string): P | undefined }, o: WhereAnswersStillDiffer<P> = {}, asking: readonly string[] = []): boolean {
  if (!p) return false
  if (asking.includes(p.id)) return o.requiringInACircle === "on"
  if (p.ai && !conf.ai) return false
  const switched = switchedOn(p, conf, o)
  if (!(o.own ? o.own(p, switched) : switched)) return false
  return o.requires === "unasked" || (p.requires ?? []).every((r) => isOn(all.get(r), conf, all, o, [...asking, p.id]))
}
