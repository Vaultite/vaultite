import type { ReactNode } from "react"
import { Board, Foldable, Section } from "@vaultite"
import type { Logins } from "./loginsets"

export function AgentLanes({ list, lane, filter, keep: kept }: { list: Logins[]; lane: (l: Logins) => ReactNode; filter: string; keep: string }) {
  if (!list.length) return null
  const board = <Board lanes={list.length}>{list.map(lane)}</Board>
  return (
    <div className="mt-4" data-web-agents-only={String(list.length)}>
      {filter.trim() ? <div className="not-has-[section]:hidden"><Section title="Agents">{board}</Section></div>
        : <Foldable title="Agents" count={list.length} big keep={kept} dflt={false}><div className="pt-1.5">{board}</div></Foldable>}
    </div>
  )
}
