import { Mark } from "./Mark"
import { useState } from "react"
import { chooseDefaultPlace, COLOR_NAMES, colorVar, commandKeys, Group, menuBelow, notify, Section, SettingRow, setDefaultSidebars, useDefaultPlace, useEnabled, useMachines, WORKSPACES } from "@vaultite"
import { askIcon, containerItems, current, defaultSidebars, label, lookOf, patch, pinsForNew, slots, tintItems, useVersion } from "./state"

const button = "h-7 shrink-0 cursor-pointer rounded-[6px] border-[0.5px] border-border bg-card px-2.5 text-[13px] hover:bg-foreground/[0.05]"

function Name({ n }: { n: number }) {
  const name = slots()?.[n - 1]?.name ?? ""
  const [typed, setTyped] = useState<string | null>(null)
  const save = () => { if (typed !== null && typed.trim() !== name) patch(n, { name: typed.trim() || null }); setTyped(null) }
  return (
    <input aria-label={`Name of workspace ${n}`} value={typed ?? name} placeholder={`Workspace ${n}`} onChange={(e) => setTyped(e.target.value)}
      onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur() } else if (e.key === "Escape") { setTyped(null); e.currentTarget.blur() } }}
      className="h-8 w-44 min-w-0 rounded-[7px] border-[0.5px] border-border bg-background px-2 text-[16px] outline-none focus:border-primary md:h-7 md:text-[14px]" />
  )
}

function Look({ n }: { n: number }) {
  const { icon, tint } = lookOf(n)
  return (
    <>
      <SettingRow label="Icon" sub="Shown for its number in the sidebar's switcher" data-setting="icon">
        <span className="flex gap-1.5">
          {icon && <button type="button" className={button} onClick={() => patch(n, { icon: null })}>Remove</button>}
          <button type="button" className={`${button} inline-flex items-center gap-1.5`} onClick={() => askIcon(n)} data-workspace-pick-icon>
            {icon && <Mark n={n} icon={icon} tint={tint} look="" size="size-3.5" glyph="size-full" />}{icon ? "Change…" : "Choose…"}
          </button>
        </span>
      </SettingRow>
      <SettingRow label="Colour" sub="The sidebars take a little of it" data-setting="tint">
        <button type="button" className={`${button} inline-flex items-center gap-1.5`} onClick={(e) => menuBelow(e, tintItems(n))} data-workspace-tint>
          {tint && <span className="size-2.5 rounded-full" style={{ background: colorVar(tint) }} />}{tint ? COLOR_NAMES[tint] : "None"}
        </button>
      </SettingRow>
    </>
  )
}

function OpensIn({ n }: { n: number }) {
  const box = containerItems(n), place = useDefaultPlace(), machines = useMachines(), terminals = useEnabled()("terminal")
  const machine = place.machine ? machines?.find((m) => m.id === place.machine) : undefined
  if (!box.items.length && !(terminals && machines && machines.length > 1)) return null
  return (
    <Section title="Opens in">
      <Group>
        {!!box.items.length && (
          <SettingRow label="Web pages" sub="Their container, unless the note or the site picks one" data-setting="container">
            <button type="button" className={button} onClick={(e) => menuBelow(e, box.items)} data-workspace-container>{box.name ?? "No container"}</button>
          </SettingRow>
        )}
        {terminals && machines && machines.length > 1 && (
          <SettingRow label="Terminals and agents" sub="The machine, and each agent's account" data-setting="place">
            <button type="button" className={button} onClick={() => void chooseDefaultPlace()} data-workspace-place>{machine && !machine.self ? machine.label : "This machine"}</button>
          </SettingRow>
        )}
      </Group>
    </Section>
  )
}

export default function WorkspaceSettings() {
  useVersion()
  const pinning = useEnabled()("pages")
  const n = current()
  if (!n) return null
  const d = slots()?.[n - 1] ?? null
  const pins = Array.isArray(d?.pinned) ? d.pinned : null
  const own = d?.sidebars && !defaultSidebars(d.sidebars) ? d.sidebars : null
  return (
    <div data-workspace-settings className="flex flex-col gap-6">
    <Section title={`This workspace: ${label(n)}`}>
      <Group>
        <SettingRow label="Name" sub="Shown in the sidebar's switcher" data-setting="name">
          <Name n={n} />
        </SettingRow>
        <Look n={n} />
        {pinning && (
          <SettingRow stack label="Pinned pages" sub={pins ? `Its own: ${pins.length} pinned in this workspace` : "The default, what new workspaces start with"} data-workspace-pins data-setting="pins">
            {pins && <button type="button" className={button} onClick={() => void pinsForNew(n)}>Use for new workspaces</button>}
          </SettingRow>
        )}
        <SettingRow stack data-setting="panels" label="Panels" sub={own ? "Its own: changed in this workspace" : "The default, what new workspaces start with"}>
          {own && <button type="button" className={button} onClick={() => { setDefaultSidebars(own); notify("New workspaces start with these panels") }}>Use for new workspaces</button>}
        </SettingRow>
      </Group>
      <p className="mt-1.5 px-1 text-[13px] leading-[18px] text-muted-foreground">
        Kept in this workspace only, for every computer on it. Switch workspaces in the sidebar's header{commandKeys("workspace:1") && `, or with ${commandKeys("workspace:1")} to ${commandKeys(`workspace:${WORKSPACES}`)}`}.
      </p>
    </Section>
    <OpensIn n={n} />
    </div>
  )
}
