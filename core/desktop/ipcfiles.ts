import { z } from "zod"

const paths = z.array(z.string())

export const FILES = {
  "files:copy-in": { args: z.tuple([paths, z.string(), z.boolean()]), result: paths },
  "files:open": { args: z.tuple([paths]), result: paths },
  "files:pick": { args: z.tuple([]), result: paths },
  "files:kind": { args: z.tuple([z.string()]), result: z.object({ path: z.string(), kind: z.enum(["file", "folder", "vault"]) }).nullable() },
  "files:show": { args: z.tuple([z.string()]), result: z.boolean() },
  "print:pdf": { args: z.tuple([z.string()]), result: z.string().nullable() },
  "print:reveal": { args: z.tuple([z.string()]), result: z.void() },
}
