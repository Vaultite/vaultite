import type { Act } from "./agentwire.ts"

const REF = /^\[?(?:ref=)?@?(e\d+)\]?$/i
const LEAD = /^\[?(?:ref=)?@?(e\d+)\]?\s+([\s\S]+)$/i
const VALUED = new Set(["fill", "type", "paste", "select"])
const valueFree = (a: Act) => a.value === undefined && (a.action !== "press" || a.key === undefined)

function textAfterRef(a: Act, ref: string, rest: string): Act {
  if (!valueFree(a)) return { ...a, ref }
  return a.action === "press" ? { ...a, ref, key: rest } : VALUED.has(a.action) ? { ...a, ref, value: rest } : { ...a, ref }
}
function wordAsRef(a: Act, given: string): Act {
  if (a.action === "press" && valueFree(a)) return { ...a, key: given }
  if (a.action === "scroll" && /^(up|down)$/i.test(given)) return { ...a, direction: a.direction ?? given.toLowerCase() }
  if (VALUED.has(a.action) && valueFree(a)) return { ...a, value: given }
  return { ...a, name: a.name ?? given }
}

export function meant(a: Act): Act {
  const given = a.ref?.trim()
  if (!given) return a
  const exact = REF.exec(given), lead = LEAD.exec(given), out = { ...a, ref: undefined }
  if (exact) return { ...out, ref: exact[1].toLowerCase() }
  return lead ? textAfterRef(out, lead[1].toLowerCase(), lead[2]) : wordAsRef(out, given)
}

export type Control = { role: string; name: string; ref: string }
export const controlsIn = (lines: string[]): Control[] => lines.flatMap((l) => [...l.matchAll(/(?:^\s*- |: | \| )(\S+) "([^"]*)"[^|]*?\[ref=(e\d+)\]/g)]
  .map((m) => ({ role: m[1], name: m[2], ref: m[3] })))

export function redrawn(was: { role: string; name: string } | undefined, now: Control[], ref: string) {
  if (!was?.name) return null
  const same = now.filter((c) => c.role === was.role && c.name === was.name && c.ref !== ref)
  return same.length === 1 ? same[0] : null
}
