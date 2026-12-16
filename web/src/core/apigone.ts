import type { PluginDef } from "@/core/define"

const TAKEN_AWAY: Record<string, { since: number; use: string }> = {
  noteTop: { since: 11, use: `add: { "note.top": { ... } }` },
  noteEnd: { since: 11, use: `add: { "note.end": { ... } }` },
}

export const takenAwayKeys = (def: PluginDef) => Object.entries(TAKEN_AWAY).filter(([key]) => key in def)
  .map(([key, { since, use }]) => `\`${key}\` is gone since plugin API ${since}: use \`${use}\``)
