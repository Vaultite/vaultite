import { useEffect, useState, type MouseEvent, type PointerEvent } from "react"
import { ArrowDown, ArrowUp, Bot, Box, Fingerprint, Globe, KeyRound, Pencil, Pin, PinOff, Plus, Settings2, Smile, Trash2 } from "lucide-react"
import { askText, choose, colorItems, ColorMark, confirmDialog, dotIcon, isViewOpen, menuBelow, notify, notifyError, openView, pickIcon, plural, replaceMenu, startDrag, webPages, type MenuItem, type WebSite } from "@vaultite"
import { accountIn, askSites, keep, listed } from "./accounts"
import { allLogins, andList, isIn, loginsOf, moveLogin, sitesOf } from "./loginsets"
import { siteOf } from "./address"
import { passwordsForAgents } from "./agentlogins"
import {
  addContainer, colorOf, containerById, containers, markOf, moveContainer, offered, profileIn, removeContainer, ruleFor, setSiteRule, sitesTitle, sitesTo, updateContainer,
  type Container,
} from "./containers"

let lockable: Promise<boolean> | null = null, lockKnown = false
const canLock = () => (lockable ??= Promise.resolve(webPages?.engine?.("lock:can")).then((v) => (lockKnown = v === true), () => false))
export const canLockNow = () => { void canLock(); return lockKnown }
export function useCanLock() {
  const [can, set] = useState(lockKnown)
  useEffect(() => { void canLock().then(set) }, [])
  return can
}

function askName(title: string, current: string, done: (name: string) => void) {
  askText({ title, placeholder: "Name", hint: `Type a name${current ? ` for ${current}` : ""}.`,
    label: (t) => (current ? `Rename to “${t}”` : `New container “${t}”`), onText: done })
}

export function newContainer(then?: (c: Container) => void) {
  askName("New container", "", (name) => { const c = addContainer(name); then?.(c) })
}

async function deleteContainer(c: Container) {
  const prof = profileIn(c.id)
  const sites = await (webPages?.sites?.(prof).then((s) => keep(prof, s), () => null) ?? null) ?? listed.get().get(prof) ?? []
  const signed = sites.filter(isIn), to = allLogins().filter((l) => l.prof !== prof)
  if (!signed.length || !webPages?.move || !to.length) return confirmDelete(c)
  const them = signed.length > 1 ? "them" : "it"
  const who = (s: WebSite) => (s.account ? `${s.site} (${s.account})` : s.site)
  choose({
    title: `Delete ${c.name}`, placeholder: "Move to…",
    heading: `${c.name} is signed in to ${andList(signed.map(who))}. Move ${them} before it's deleted?`,
    items: [
      ...to.map((l) => ({ id: l.prof, label: `Move ${them} to ${l.name}`, icon: dotIcon(l.color, l.icon) })),
      { id: "", label: `Delete ${them} with ${c.name}`, icon: Trash2 },
    ],
    onPick: (it) => {
      const target = to.find((l) => l.prof === it.id)
      if (!target) return void confirmDelete(c)
      void (async () => {
        const left: string[] = []
        for (const s of signed) if (await moveLogin(loginsOf(c), target, s, false, { quiet: true }) !== "moved") left.push(sitesOf(s)[0])
        if (left.length) return notify(`${c.name} is kept: ${andList(left)} didn't move`, { kind: "error" })
        await removeContainer(c.id)
        await webPages?.engine?.("containers:clear", prof)
        notify(`Moved ${plural(signed.length, "login")} to ${target.name} and deleted ${c.name}`)
      })().catch((e) => notifyError(e, "Couldn't delete the container"))
    },
  })
}

async function confirmDelete(c: Container) {
  const ok = await confirmDialog({
    title: `Delete ${c.name}?`,
    body: `Its logins go: the cookies and what sites keep in the browser in ${c.name} are deleted. Its open tabs stay, in no container once reopened.`,
    confirm: "Delete", danger: true,
  })
  if (!ok) return
  try {
    await removeContainer(c.id)
    await webPages?.engine?.("containers:clear", `c-${c.id}`)
  } catch (e) { notifyError(e, "Couldn't delete the container") }
}

const AGENTS: { v: Container["agents"]; label: string; says: string }[] = [
  { v: undefined, label: "None", says: "" },
  { v: "read", label: "Read pages", says: "Agents can read pages" },
  { v: "act", label: "Read and act", says: "Agents can read and act" },
]
export const agentsSay = (c: Container) => AGENTS.find((a) => a.v === c.agents)?.says ?? ""

const askIcon = (c: Container) => pickIcon({ imageFor: "", title: `Icon for ${c.name}`, current: c.icon, onPick: (icon) => void updateContainer(c.id, { icon }),
  noIcon: { label: "Its colour", mark: dotIcon(colorOf(c)), onPick: () => void updateContainer(c.id, { icon: undefined }) } })

export const containerItems = (c: Container, canLock: boolean): MenuItem[] => {
  const list = containers().filter((x) => !x.agentsOnly === !c.agentsOnly), i = list.findIndex((x) => x.id === c.id)
  return [
  { label: "Rename…", icon: Pencil, run: () => askName(`Rename ${c.name}`, c.name, (name) => void updateContainer(c.id, { name })) },
  { label: "Change icon", icon: Smile, run: () => askIcon(c) },
  { label: "Colour", icon: dotIcon(colorOf(c)), run: () => {}, items: colorItems(c.color, (color) => void updateContainer(c.id, { color })) },
  ...(canLock || c.lock ? [{ label: "Lock with Touch ID", icon: Fingerprint, checked: !!c.lock, keep: true, run: () => updateContainer(c.id, { lock: !c.lock }) }] : []),
  { label: "Agent access", icon: Bot, hint: AGENTS.find((a) => a.v === c.agents)?.label, run: () => {},
    items: AGENTS.map((a) => ({ label: a.label, checked: c.agents === a.v, run: () => updateContainer(c.id, { agents: a.v }) })) },
  ...(c.agents ? [{ label: "Only for agents", icon: Bot, checked: !!c.agentsOnly, keep: true, run: () => updateContainer(c.id, { agentsOnly: !c.agentsOnly }) }] : []),
  ...(c.agents === "act" ? [{ label: "Passwords for agents…", icon: KeyRound, run: () => passwordsForAgents() }] : []),
  ...(i > 0 ? [{ label: "Move up", icon: ArrowUp, sep: true, run: () => moveContainer(c.id, list[i - 1].id) }] : []),
  ...(i >= 0 && i < list.length - 1 ? [{ label: "Move down", icon: ArrowDown, sep: i === 0, run: () => moveContainer(c.id, list[i + 2]?.id ?? null) }] : []),
  { label: `Delete ${c.name}…`, icon: Trash2, danger: true, sep: true, run: () => deleteContainer(c) },
  ]
}
export function containerMenu(container: string | null, url: string, pick: (id: string | null) => void, manage: () => void): MenuItem[] {
  const list = offered(container), site = siteOf(url), rule = site ? ruleFor(url) : null
  const here = containerById(container)
  const who = (id: string | null) => (site && accountIn(profileIn(id), site)) || undefined
  return [
    { label: "Open in", caption: true, run: () => {} },
    { label: "No container", icon: Box, checked: !here, hint: who(null), run: () => { if (here) pick(null) } },
    ...list.map((c) => ({ label: c.name, icon: markOf(c), checked: c.id === here?.id, hint: who(c.id), run: () => { if (c.id !== here?.id) pick(c.id) } })),
    ...(site && here && !here.agentsOnly ? [{ label: `Always open ${site} here`, icon: Pin, checked: rule === here.id, sep: true,
      run: () => setSiteRule(site, rule === here.id ? null : here.id) }] : []),
    ...(site && !here && rule ? [{ label: `Stop opening ${site} in ${containerById(rule)?.name ?? rule}`, icon: PinOff, sep: true, run: () => setSiteRule(site, null) }] : []),
    { label: "New container…", icon: Plus, sep: true, run: () => newContainer((c) => pick(c.id)) },
    ...(here ? [{ label: sitesTitle(here.id), icon: Globe, run: () => showSites(here.id) }] : []),
    { label: "Manage containers…", icon: Settings2, run: manage },
  ]
}

let asking: Promise<void> | null = null

const showSites = (id: string) => openView(sitesTo(id), { newTab: !isViewOpen(sitesTo(id)) })
const dragSites = (e: PointerEvent<HTMLElement>, c: Container | null) => startDrag(e, { from: "container", to: sitesTo(c?.id ?? null), label: sitesTitle(c?.id ?? "") })

export function ContainerButton({ container, url, why, pick, manage }: { container: string | null; url: string; why: string; pick: (id: string | null) => void; manage: () => void }) {
  const c = containerById(container)
  const ask = () => (asking ??= askSites([profileIn(null), ...offered(container).map((x) => profileIn(x.id))]).finally(() => { asking = null }))
  const open = (e: MouseEvent) => {
    const items = containerMenu(container, url, pick, manage)
    menuBelow(e, items)
    void ask().then(() => replaceMenu(items, containerMenu(container, url, pick, manage)))
  }
  if (!c) {
    return (
      <button type="button" onClick={open} onPointerDown={(e) => dragSites(e, null)} onPointerEnter={ask} onFocus={ask} aria-label="Container" aria-haspopup="menu" data-tip={why || "Open in a container"} data-web-container=""
        className="ml-0.5 grid size-6 shrink-0 cursor-pointer place-items-center rounded-[5px] text-tertiary hover:bg-foreground/[0.07] hover:text-foreground">
        <Box className="size-3.5" strokeWidth={2} />
      </button>
    )
  }
  return (
    <button type="button" onClick={open} onPointerDown={(e) => dragSites(e, c)} onPointerEnter={ask} onFocus={ask} aria-label={`Container: ${c.name}`} aria-haspopup="menu" data-web-container={c.id}
      data-tip={why || undefined} data-web-container-why={why || undefined}
      className="ml-0.5 flex h-5.5 max-w-[120px] shrink-0 cursor-pointer items-center gap-1.5 rounded-[5px] px-1.5 text-[12px] font-medium hover:brightness-110 @max-md/bar:px-[7px]"
      style={{ color: colorOf(c), background: `color-mix(in srgb, ${colorOf(c)} 14%, transparent)` }}>
      <ColorMark color={colorOf(c)} icon={c.icon} />
      <span className="min-w-0 truncate @max-md/bar:hidden">{c.name}</span>
    </button>
  )
}
