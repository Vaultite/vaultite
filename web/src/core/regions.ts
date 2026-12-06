export function inOrder<P extends { sort: number }>(own: P[], added: P[]): P[] {
  return [...own.map((p, i) => ({ p, i })), ...added.map((p, i) => ({ p, i: own.length + i }))].sort((a, b) => a.p.sort - b.p.sort || a.i - b.i).map((x) => x.p)
}

export const ADDED_SORT = 100
export const PROPERTIES_SORT = 20
export const afterProperties = (sort: number | undefined) => Math.max(sort ?? ADDED_SORT, PROPERTIES_SORT + 1)

export const nesting = <W extends { sort?: number }>(wrappers: W[]) =>
  wrappers.map((w, i) => ({ w, i })).sort((a, b) => (a.w.sort ?? ADDED_SORT) - (b.w.sort ?? ADDED_SORT) || a.i - b.i).map((x) => x.w)

export const placedOnce = (times: number) => times === 1
