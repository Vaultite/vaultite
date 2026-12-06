import { z } from "zod"

const mode = z.enum(["automatic", "notify", "off"])
export type UpdateMode = z.infer<typeof mode>

export const UPDATES = {
  "app:update-restart": { args: z.tuple([]), result: z.void() },
  "app:updates": { args: z.tuple([]), result: z.object({ mode, available: z.boolean() }) },
  "app:updates-set": { args: z.tuple([mode]), result: z.void() },
  "app:update-safe": { args: z.tuple([z.boolean()]), result: z.void() },
  "app:login": { args: z.tuple([]), result: z.object({ on: z.boolean() }) },
  "app:login-set": { args: z.tuple([z.boolean()]), result: z.void() },
}
