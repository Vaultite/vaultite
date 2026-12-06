import { z } from "zod"

export type MenuSnapshot = {
  /** Its commands now, named as they are now ("Hide left sidebar"): keys in effect (`custom`: set in hotkeys.json, so
   *  none means none), `on`: available now, `checked`: a setting's state (web/src/core/switches.ts). */
  commands: { id: string; name: string; keys: string[]; custom?: boolean; on: boolean; checked?: boolean }[]
  /** The current workspace's pinned pages and its files opened lately (vault paths, with a title). */
  pinned: { path: string; title: string }[]
  recent: { path: string; title: string }[]
}

export const APP = {
  "app:ready": { args: z.tuple([]), result: z.array(z.string()) },
  "app:drawn": { args: z.tuple([]), result: z.void() },
  "app:notify": { args: z.tuple([z.string(), z.string()]), result: z.boolean() },
  "app:permission": { args: z.tuple([z.string()]), result: z.void() },
  /** macOS asks for the microphone once; later answers come from System Settings. */
  "media:microphone": { args: z.tuple([]), result: z.boolean() },
  "menu:sync": { args: z.tuple([z.custom<MenuSnapshot>()]), result: z.void() },
  "dock:set": { args: z.tuple([z.string().nullable()]), result: z.void() },
  "dock:custom": { args: z.tuple([]), result: z.boolean() },
  "dock:pick": { args: z.tuple([]), result: z.string().nullable() },
}
