import { z } from "zod"

const Id = z.string().min(1).max(64)

export const OrganizeTab = z.object({ id: Id, title: z.string().max(400), where: z.array(z.string().max(2000)).min(1).max(8),
  pinned: z.boolean().optional(), group: Id.optional() })
export const OrganizeAsk = z.object({
  tabs: z.array(OrganizeTab).max(500),
  groups: z.array(z.object({ id: Id, name: z.string().max(200) })).max(200),
  scope: Id.optional(),
})
export type OrganizeTab = z.infer<typeof OrganizeTab>
export type OrganizeAsk = z.infer<typeof OrganizeAsk>

export const Plan = z.object({ groups: z.array(z.object({ group: Id.optional(), name: z.string().optional(), tabs: z.array(z.string()) })) })
export type Plan = z.infer<typeof Plan>

const Nums = z.array(z.number().int()).catch([])
export const Answer = z.object({
  new: z.array(z.object({ name: z.string().catch(""), tabs: Nums }).nullable().catch(null)).catch([]),
  join: z.array(z.object({ group: z.string().catch(""), tabs: Nums }).nullable().catch(null)).catch([]),
})
export type Answer = z.infer<typeof Answer>
