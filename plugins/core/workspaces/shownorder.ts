import { useState } from "react"
import { moved } from "./order"
import { reorder, SLOTS } from "./state"

export function useShownOrder() {
  const [pending, setPending] = useState<{ from: number; to: number } | null>(null)
  const put = (from: number, to: number) => {
    const done = reorder(from, to)
    if (!done) return
    setPending({ from, to })
    void done.finally(() => setPending(null))
  }
  return { numbers: pending ? moved(SLOTS, pending.from, pending.to) : SLOTS, put }
}
