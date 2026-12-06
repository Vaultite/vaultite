import { z } from "zod"

export const BOOT = {
  "app:loaded": { args: z.tuple([]), result: z.void() },
}
