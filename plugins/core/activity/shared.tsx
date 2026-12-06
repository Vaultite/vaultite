import { type ComponentType } from "react"
import type { LucideIcon } from "lucide-react"
import { Bot, Code, HardDrive, Terminal, User } from "lucide-react"
import { agentNamed, clickOpening, dateText, isViewOpen, iso, notify, numberText, openTab, openView, useAgents, openSocket, asView } from "@vaultite"
import type { Actor, ActorKind } from "./model"

type Look = { icon: LucideIcon | ComponentType<{ className?: string; strokeWidth?: number }>; tint: string }
const KINDS: Record<ActorKind, Look & { label: string }> = {
  you: { icon: User, tint: "var(--blue)", label: "You" },
  agent: { icon: Bot, tint: "var(--orange)", label: "Agents" },
  cli: { icon: Terminal, tint: "var(--teal)", label: "CLI" },
  script: { icon: Code, tint: "var(--purple)", label: "Scripts" },
  disk: { icon: HardDrive, tint: "var(--gray)", label: "On disk" },
}
export const kindLabel = (k: ActorKind) => KINDS[k]?.label ?? k

export function useLook() {
  const agents = useAgents()
  return (a: Pick<Actor, "kind" | "name">): Look => {
    if (a.kind === "agent") {
      const n = a.name.toLowerCase()
      const ag = agents.find((x) => x.label.toLowerCase() === n || x.name === n) ?? agentNamed(n, agents)
      if (ag) return { icon: ag.icon, tint: ag.tint ?? KINDS.agent.tint }
    }
    return KINDS[a.kind] ?? KINDS.script
  }
}

export function whoOf(a: Actor) {
  if (a.kind === "you") return a.device && a.device !== "web" ? `You, ${a.device === "desktop" ? "desktop app" : a.device}` : "You"
  return a.session ? `${a.name} · ${a.session}` : a.name
}

export const localDay = (t: number) => iso(new Date(t))
export const clock = (t: number) => dateText(new Date(t), { hour: "numeric", minute: "2-digit" })
export const ms = (v: number | undefined) => (v === undefined ? "–" : v < 1000 ? `${Math.round(v)} ms` : `${(v / 1000).toFixed(v < 10_000 ? 1 : 0)} s`)
export const mb = (v: number) => (v < 1024 ? `${Math.round(v)} MB` : `${(v / 1024).toFixed(1)} GB`)
export function uptime(s: number) {
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min`
  if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`
  return `${Math.floor(s / 86400)} d ${Math.round((s % 86400) / 3600)} h`
}
export const count = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}K` : numberText(n))

function terminalRuns(id: string): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = openSocket("terminals")
    const done = (v: boolean) => { clearTimeout(timer); try { sock.close() } catch {} resolve(v) }
    const timer = setTimeout(() => done(false), 1500)
    sock.onmessage = (e) => {
      try {
        const m = JSON.parse(e.data)
        if (m.t === "sessions" && Array.isArray(m.list)) done(m.list.some((s: { id?: string }) => s.id === id))
      } catch {}
    }
    sock.onerror = () => done(false)
  })
}

export async function openTerminal(id: string, behind = !!clickOpening()) {
  const to = `terminal/${id}`
  if (isViewOpen(to)) return openView(to)
  if (await terminalRuns(id)) return behind ? void openTab(asView(to), { background: true }) : openView(to, { newTab: true })
  notify("That terminal has ended")
}
