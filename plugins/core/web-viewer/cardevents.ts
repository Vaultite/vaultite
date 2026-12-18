import { webPages } from "@vaultite"

export type CardEvents = { open: (url: string, front: boolean) => void; leave: () => void; gone: () => void }
export const cards = new Map<number, CardEvents>()

export const watchCards = () => webPages?.on((m) => {
  if (m.type === "beside") cards.get(m.id)?.open(m.url, m.front)
  else if (m.type === "leave" || m.type === "gone") cards.get(m.id)?.[m.type]()
})
export const inCard = (id: number) => cards.has(id)
