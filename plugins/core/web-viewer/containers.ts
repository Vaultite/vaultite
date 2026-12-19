import { defaults, validBox } from "./boxes.ts"
import { COLORS, colorVar, currentWorkspace, dotIcon, isColor, openTab, webPages, type Color, viewTarget } from "@vaultite"
import { isText } from "../../../core/values.ts"
import { settings, settingsRead, type Settings } from "./state.ts"
import { linkChoice, offeredIn, ruleIn, whereIn, type Where } from "./where.ts"
export type { Where } from "./where.ts"

export type Container = { id: string; name: string; color: Color; icon?: string
  /** Sites it opens ("youtube.com"): a page of one opened in no container opens in this one. */
  sites?: string[]
  /** Its pages need Touch ID to open (electron/browser/lock.ts). */
  lock?: boolean
  /** What agents may do in its pages (electron/browser/agent.ts): read them, or act in them too; unset, nothing. */
  agents?: "read" | "act"
  agentsOnly?: boolean }
export const colorOf = (c: Pick<Container, "color">) => colorVar(c.color)
export const markOf = (c: Pick<Container, "color" | "icon">) => dotIcon(colorOf(c), c.icon)

const clean = (list: unknown): Container[] | null => Array.isArray(list)
  ? list.flatMap((c): Container[] => c && typeof c === "object" && typeof c.name === "string" && validBox(c)
    ? [{ id: c.id, name: c.name.trim().slice(0, 40), color: isColor(c.color) ? c.color : "gray", icon: isText(c.icon) ? c.icon.trim() : undefined,
        ...(Array.isArray(c.sites) && c.sites.length ? { sites: c.sites.filter((s: unknown): s is string => typeof s === "string" && !!s) } : {}),
        ...(c.lock === true ? { lock: true } : {}), ...(c.agents === "read" || c.agents === "act" ? { agents: c.agents } : {}), agentsOnly: !!c.agents && c.agentsOnly === true || undefined }]
    : [])
  : null

export const containersOf = (s: Settings): Container[] => clean(s.containers) ?? [...defaults]
export const containers = () => containersOf(settings.get())
export const useContainers = () => containersOf(settings.use())
export const offered = (...here: (string | null | undefined)[]) => offeredIn(containers(), ...here)
export const containerById = (id: string | null | undefined) => (id ? containers().find((c) => c.id === id) ?? null : null)
export const sitesTo = (container: string | null) => (container ? viewTarget("sites", container) : "view:sites")
export const sitesTitle = (container: string) => { const c = containerById(container); return c ? `Sites in ${c.name}` : "Sites" }
export const sitesColor = (container: string) => { const c = containerById(container); return c ? colorOf(c) : undefined }

export function splitArg(arg: string): { container: string | null; url: string } {
  const m = /^@([a-z0-9]{1,24})\/(.*)$/s.exec(arg)
  return m ? { container: m[1], url: m[2] } : { container: null, url: arg }
}
export const argOf = (url: string, container: string | null) => (container ? `@${container}/${url}` : url)
export const viewSource = (url: string, container: string | null, from?: string) => { if (/^https?:\/\//i.test(url)) openTab(viewTarget("web", argOf(`view-source:${url}`, container)), { from }) }

/** The logins (electron/web.ts's profile) of a page in `container`, or the default ones ("") in none. */
export const profileIn = (container: string | null) => (container ? `c-${container}` : "")
export const containerOfProfile = (prof: string) => (prof.startsWith("c-") ? prof.slice(2) : null)

export const ruleFor = (url: string) => ruleIn(containers(), url)
export const destination = (url: string, o: { from: string | null; fresh: boolean; chosen?: string | null; opened?: boolean }): Where =>
  whereIn(containers(), url, { ...o, own: currentWorkspace()?.container })
export const chosenFor = (container: string | null | undefined) => linkChoice(containers(), container)

const outside = new Set<string>()
export const keepOutside = (url: string) => { outside.add(url) }
export const keptOutside = (url: string) => outside.delete(url)
export function openBehind(url: string, container: string | null, from?: string) {
  const id = openTab(viewTarget("web", argOf(url, container)), { background: true, from }), web = webPages
  if (web) void settingsRead().then(() => web.open(url, null, profileIn(container), id)).then((r) => web.release(r.id), () => {})
}

const save = (list: Container[]) => settings.set({ containers: list })

export function newContainerId(name: string) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 20) || "container"
  const taken = new Set(containers().map((c) => c.id))
  let id = base, n = 2
  while (taken.has(id)) id = `${base}${n++}`
  return id
}
export function addContainer(name: string, color?: Color): Container {
  const list = containers()
  const c: Container = { id: newContainerId(name), name: name.trim().slice(0, 40), color: color ?? COLORS[list.length % COLORS.length] }
  void save([...list, c])
  return c
}
export const updateContainer = (id: string, change: Partial<Omit<Container, "id">>) =>
  save(containers().map((c) => (c.id === id ? { ...c, ...change } : c)))
export function removeContainer(id: string) {
  const { [profileIn(id)]: _, ...order } = settings.get().siteOrder ?? {}
  return settings.set({ containers: containers().filter((c) => c.id !== id), siteOrder: Object.keys(order).length ? order : null })
}
export function moveContainer(id: string, before: string | null) {
  const list = containers(), c = list.find((x) => x.id === id)
  if (!c || id === before) return
  const rest = list.filter((x) => x.id !== id), at = before ? rest.findIndex((x) => x.id === before) : -1
  return save(at < 0 ? [...rest, c] : [...rest.slice(0, at), c, ...rest.slice(at)])
}

export function setSiteRule(site: string, id: string | null) {
  return save(containers().map((c) => {
    const sites = (c.sites ?? []).filter((s) => s !== site)
    if (c.id === id) sites.push(site)
    const { sites: _, ...rest } = c
    return sites.length ? { ...rest, sites } : rest
  }))
}
