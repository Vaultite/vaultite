export type Waiting = { key: string; active: boolean; busy: boolean; unseen: boolean; used: number; outOfSightSince: number; live: boolean }

export const SEATS = 4
const OUT_OF_SIGHT_MS = 60_000

const rank = (c: Waiting) => (c.busy ? 1 : c.outOfSightSince ? 4 : c.active ? 0 : c.unseen ? 2 : 3)

export function seated(cards: Waiting[], now: number, seats = SEATS): Set<string> {
  const may = cards.filter((c) => !c.outOfSightSince || (c.live && (c.busy || now - c.outOfSightSince < OUT_OF_SIGHT_MS)))
  const order = may.toSorted((a, b) => rank(a) - rank(b) || b.used - a.used || Number(b.live) - Number(a.live))
  return new Set(order.slice(0, seats).map((c) => c.key))
}
