import { looseRow } from "./ipcrow.ts"

export const DICTATION = {
  "dictation:engines": looseRow(),
  "dictation:start": looseRow(),
  "dictation:stop": looseRow(),
  "dictation:cancel": looseRow(),
  "dictation:roam": looseRow(),
  "dictation:free": looseRow(),
  "dictation:microphones": looseRow(),
}
export const HELPER_ANSWERS = {
  "vaultite:place": looseRow(),
  "vaultite:dictation-landed": looseRow(),
}
