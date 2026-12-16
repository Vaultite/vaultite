import { z } from "zod"

const mode = z.enum(["automatic", "notify", "off"])
export type UpdateMode = z.infer<typeof mode>
const UpdateCheck = z.object({ result: z.enum(["current", "found", "failed"]), text: z.string() })
export type UpdateCheck = z.infer<typeof UpdateCheck>
const UpdateSource = z.object({ from: z.string(), ready: UpdateCheck.nullable() })
export type UpdateSource = z.infer<typeof UpdateSource>

export const UPDATES = {
  "app:update-restart": { args: z.tuple([]), result: z.void() },
  "app:updates": { args: z.tuple([]), result: z.object({ mode, available: z.boolean() }).extend(UpdateSource.partial().shape) },
  "app:update-check": { args: z.tuple([]), result: UpdateCheck },
  "app:updates-set": { args: z.tuple([mode]), result: z.void() },
  "app:update-safe": { args: z.tuple([z.boolean()]), result: z.void() },
  "app:login": { args: z.tuple([]), result: z.object({ on: z.boolean() }) },
  "app:login-set": { args: z.tuple([z.boolean()]), result: z.void() },
}
