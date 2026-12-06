import { z } from "zod"

type Vau = { path: string | null; onPath: boolean; system: boolean; other: string | null }
export type SetupInfo = { places: { icloud: string | null; documents: string; home: string }; obsidian: { path: string; name: string }[]; vau: Vau; vauHome: string; mac: boolean }
const choice = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("new"), parent: z.string(), name: z.string(), starter: z.boolean().optional() }),
  z.object({ kind: z.literal("open"), path: z.string() }),
])

export const SETUP = {
  "setup:info": { args: z.tuple([]), result: z.custom<SetupInfo>() },
  "setup:pick": { args: z.tuple([]), result: z.string().nullable() },
  "setup:choose": { args: z.tuple([choice.nullable()]), result: z.object({ path: z.string(), made: z.boolean(), added: z.boolean() }).nullable() },
  "setup:vau": { args: z.tuple([z.boolean()]), result: z.custom<{ did: string; vau: Vau }>() },
  "setup:sandbox": { args: z.tuple([]), result: z.void() },
  "setup:finish": { args: z.tuple([]), result: z.void() },
}
