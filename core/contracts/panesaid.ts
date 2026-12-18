import { z } from "zod"

const PaneSaid = z.object({ id: z.string(), title: z.string(), focused: z.boolean().optional(), self: z.boolean().optional() })
export const OpenedBy = z.object({ by: PaneSaid.optional().catch(undefined), self: PaneSaid.optional().catch(undefined) })
export type OpenedBy = z.infer<typeof OpenedBy>
