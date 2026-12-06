import { z } from "zod"

export type Row = { args: z.ZodTuple<readonly z.ZodType[], z.ZodType | null>; result: z.ZodType }
export type Rows = Record<string, Row>

export const looseRow = () => ({ args: z.tuple([]).rest(z.unknown()), result: z.unknown() })

export type Call<R extends Row> = (...args: z.input<R["args"]>) => Promise<z.output<R["result"]>>
export type Handler<R extends Row, At> = (at: At, ...args: z.output<R["args"]>) => z.input<R["result"]> | Promise<z.input<R["result"]>>
export type Served<F extends Rows, At> = { [C in keyof F]: Handler<F[C], At> }

export class RefusedArgs extends Error {}

export function argsUpToRow<R extends Row>(channel: string, row: R, given: unknown[]): z.output<R["args"]> {
  const r = z.safeParse<R["args"]>(row.args, row.args.def.rest ? given : given.slice(0, row.args.def.items.length))
  if (r.success) return r.data
  const issue = r.error.issues[0], [arg, ...within] = (issue?.path ?? []).map(String)
  if (arg === undefined && issue?.code === "too_small") throw new RefusedArgs(`${channel} refused the call: argument ${given.length + 1} is missing`)
  const which = arg === undefined ? "its arguments" : `argument ${Number(arg) + 1}${within.length ? ` (${within.join(".")})` : ""}`
  throw new RefusedArgs(`${channel} refused ${which}: ${issue?.message ?? r.error.message}`)
}

export function resultOf<R extends Row>(row: R, said: unknown): z.output<R["result"]> {
  return z.parse<R["result"]>(row.result, said)
}

export const channelsOf = <F extends Rows>(rows: F) => Object.keys(rows).filter((k): k is keyof F & string => k in rows)
