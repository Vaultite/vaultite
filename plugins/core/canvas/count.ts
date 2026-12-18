export function cardCount(text: string): number {
  const nodes: unknown = text.trim() ? JSON.parse(text).nodes : []
  return Array.isArray(nodes) ? nodes.filter((n) => n && n.type !== "group").length : 0
}
