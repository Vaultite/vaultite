import { z } from "zod"

const vault = z.object({ path: z.string(), name: z.string(), nickname: z.string().optional(), open: z.boolean().optional(), sandbox: z.boolean().optional(), remote: z.boolean().optional() })

export const VAULTS = {
  "vaults:list": { args: z.tuple([]), result: z.object({ current: z.string().nullable().optional(), home: z.string().optional(), vaults: z.array(vault) }) },
  "vaults:open": { args: z.tuple([z.string()]), result: z.void() },
  "vaults:create": { args: z.tuple([z.string(), z.string()]), result: z.void() },
  "vaults:remove": { args: z.tuple([z.string()]), result: z.void() },
  "vaults:nickname": { args: z.tuple([z.string(), z.string()]), result: z.void() },
  "vaults:pick": { args: z.tuple([]), result: z.string().nullable() },
  "vaults:reveal": { args: z.tuple([z.string()]), result: z.void() },
  "vaults:manage": { args: z.tuple([]), result: z.void() },
  "vaults:sandbox": { args: z.tuple([]), result: z.void() },
  "vaults:connect": { args: z.tuple([z.string()]), result: z.void() },
  "app:setup": { args: z.tuple([]), result: z.void() },
  "app:welcome": { args: z.tuple([]), result: z.boolean() },
  "app:computer-use": { args: z.tuple([]), result: z.record(z.string(), z.string()) },
}
