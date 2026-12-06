import { z } from "zod"

export type Row = { args: z.ZodTuple<readonly z.ZodType[], z.ZodType | null>; result: z.ZodType }
export type Rows = Record<string, Row>

export const looseRow = () => ({ args: z.tuple([]).rest(z.unknown()), result: z.unknown() })

export type Call<R extends Row> = (...args: z.input<R["args"]>) => Promise<z.output<R["result"]>>
export type Handler<R extends Row, At> = (at: At, ...args: z.output<R["args"]>) => z.input<R["result"]> | Promise<z.input<R["result"]>>
export type Served<F extends Rows, At> = { [C in keyof F]: Handler<F[C], At> }

export function argsUpToRow<R extends Row>(row: R, given: unknown[]): z.output<R["args"]> {
  return z.parse<R["args"]>(row.args, row.args.def.rest ? given : given.slice(0, row.args.def.items.length))
}

export function resultOf<R extends Row>(row: R, said: unknown): z.output<R["result"]> {
  return z.parse<R["result"]>(row.result, said)
}

export const channelsOf = <F extends Rows>(rows: F) => Object.keys(rows).filter((k): k is keyof F & string => k in rows)
