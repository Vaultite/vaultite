import { z } from "zod"
import { isText } from "../values.ts"

const idsOrEmptyWhenNotAList = z.array(z.unknown()).catch([]).transform((l) => l.filter(isText))

export const PluginsConfig = z.looseObject({
  disabled: idsOrEmptyWhenNotAList,
  enabled: idsOrEmptyWhenNotAList,
  ai: z.boolean().catch(true),
  updates: z.unknown().optional(),
  updatesOn: z.unknown().optional(),
  updatesOff: z.unknown().optional(),
})
export type PluginsConfig = z.infer<typeof PluginsConfig>
