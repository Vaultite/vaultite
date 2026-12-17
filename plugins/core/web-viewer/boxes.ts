export const defaults = [
  { id: "personal", name: "Personal", color: "blue" },
  { id: "work", name: "Work", color: "orange" },
  { id: "agents", name: "Agents", color: "purple", agents: "act" },
] as const

export function validBox(c: { id: string; name: string }) {
  return /^[a-z0-9]{1,24}$/.test(c.id) && !!c.name.trim()
}
