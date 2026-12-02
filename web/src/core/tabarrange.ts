import { newGroupId, type Group, type Tab, type TabList } from "../../../core/layout.ts"
import { here, set } from "@/core/workspace"
import { nextColor } from "@/core/tabgroups"

export type Arrangement = { group?: string; name?: string; tabs: string[] }[]
export type Arranged = { made: string[]; moved: number; undo: () => void }

function membersOf(l: TabList, a: Arrangement, made: Group[]) {
  const ids = new Set(l.tabs.map((t) => t.id)), known = new Set((l.groups ?? []).map((g) => g.id)), to = new Map<string, string>()
  const used = (l.groups ?? []).map((g) => g.color)
  for (const e of a) {
    const tabs = e.tabs.filter((id) => ids.has(id) && !to.has(id))
    if (!tabs.length || (e.group && !known.has(e.group))) continue
    let gid = e.group
    if (!gid) {
      const color = nextColor(used)
      used.push(color)
      gid = newGroupId()
      made.push({ id: gid, name: (e.name ?? "").trim().slice(0, 80), color })
    }
    for (const id of tabs) to.set(id, gid)
  }
  return to
}

const lastOfRun = (tabs: Tab[], i: number) => !!tabs[i].group && tabs[i + 1]?.group !== tabs[i].group

export function arrangeTabs(a: Arrangement, opts: { fold?: boolean } = {}): Arranged {
  const l = here(), made: Group[] = [], to = membersOf(l, a, made), fresh = new Set(made.map((g) => g.id))
  const stay = l.tabs.filter((t) => !to.has(t.id)), tabs: Tab[] = []
  const into = (g: string) => l.tabs.filter((t) => to.get(t.id) === g).map((t) => ({ ...t, group: g }))
  stay.forEach((t, i) => { tabs.push(t); if (lastOfRun(stay, i) && t.group) tabs.push(...into(t.group)) })
  const first = tabs.findIndex((t) => t.group), block = made.flatMap((g) => into(g.id))
  tabs.splice(first < 0 ? tabs.length : first, 0, ...block)
  for (const t of l.tabs) if (!tabs.some((x) => x.id === t.id)) tabs.push({ ...t, group: to.get(t.id) ?? t.group })
  const shown = tabs.find((t) => t.id === l.active)?.group
  const groups = made.map((g) => (opts.fold && g.id !== shown ? { ...g, collapsed: true } : g))
  set({ ...l, tabs, groups: [...(l.groups ?? []), ...groups] })
  return { made: made.map((g) => g.id), moved: to.size, undo: () => restoreOrder(l, fresh) }
}

function restoreOrder(was: TabList, made: Set<string>) {
  const now = here(), byId = new Map(now.tabs.map((t) => [t.id, t])), before = new Map(was.tabs.map((t) => [t.id, t]))
  const back = (t: Tab): Tab => { const { group: _, ...rest } = t, g = before.get(t.id)?.group; return g ? { ...rest, group: g } : rest }
  const tabs = was.tabs.filter((t) => byId.has(t.id)).map((t) => back(byId.get(t.id)!))
  now.tabs.forEach((t, i) => {
    if (before.has(t.id)) return
    const after = now.tabs.slice(0, i).reverse().find((x) => tabs.some((y) => y.id === x.id))
    const at = after ? tabs.findIndex((y) => y.id === after.id) + 1 : 0
    tabs.splice(at, 0, t.group && made.has(t.group) ? back(t) : t)
  })
  const kept = (now.groups ?? []).filter((g) => !made.has(g.id) && !was.groups?.some((x) => x.id === g.id))
  set({ ...now, tabs, groups: [...(was.groups ?? []), ...kept] })
}
