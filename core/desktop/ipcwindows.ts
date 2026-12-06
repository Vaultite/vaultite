import { z } from "zod"

const step = z.union([z.literal(-1), z.literal(0), z.literal(1)])
const box = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() })
const lightsAt = z.object({ x: z.number(), mid: z.number() })
const lightsFrame = z.object({ zoom: z.number(), inset: z.number(), width: z.number(), height: z.number(), size: z.number(), pitch: z.number() })
const translucency = z.object({ on: z.boolean(), why: z.enum(["system", "reduced", "apps", "reopen"]).optional() })
export type Lights = z.infer<typeof lightsAt>
export type LightsFrame = z.infer<typeof lightsFrame>
export type Translucency = z.infer<typeof translucency>

export const WINDOWS = {
  "window:raise": { args: z.tuple([z.string().nullable(), z.boolean().optional()]), result: z.boolean() },
  "window:lights": { args: z.tuple([z.union([z.boolean(), lightsAt]).nullable()]), result: lightsFrame.optional() },
  "window:bare": { args: z.tuple([z.boolean()]), result: z.boolean() },
  "window:on-top": { args: z.tuple([z.boolean().optional()]), result: z.boolean() },
  "window:translucent": { args: z.tuple([z.boolean()]), result: translucency },
  "window:controls": { args: z.tuple([z.object({ color: z.string().nullish(), symbol: z.string().nullish(), height: z.number().optional() })]), result: z.object({ width: z.number() }).nullable() },
  "window:zoom": { args: z.tuple([]), result: z.number() },
  "window:zoom-step": { args: z.tuple([step]), result: z.number() },
  "page:capture": { args: z.tuple([box.optional()]), result: z.object({ png: z.string(), width: z.number(), height: z.number() }) },
  "drag:ghost": { args: z.tuple([box.extend({ grab: z.object({ x: z.number(), y: z.number() }), radius: z.number() }).nullable()]), result: z.boolean() },
  "pdf:zoom": { args: z.tuple([z.string(), step]), result: z.number().nullable() },
  "text:look-up": { args: z.tuple([]), result: z.void() },
  "text:learn": { args: z.tuple([z.string()]), result: z.void() },
}
