import { useContext, useMemo, useState, useEffect, type ReactNode } from "react"
import { Bot, ChevronDown, ChevronLeft, ChevronRight, FolderOpen, Info, Keyboard, Palette, PenLine, Puzzle, ShieldCheck, SlidersHorizontal, SquareTerminal, Store as StoreIcon, type LucideIcon } from "lucide-react"
import type { Store } from "@/core/data"
import { desktop as desktopApp, type UpdateMode } from "@/core/desktop"
import { cell } from "@/core/signal"
import { openSetup, settingsSection, settingsSectionOpen, showSettingsSection } from "@/core/apppages"
import { usePane } from "@/core/pane"
import { openDetail } from "@/core/nav"
import { offWithAi, PLUGINS, pluginById, switchedOn, tileTint, type Plugin } from "@/core/plugins"
import { advancedOpen, listedPages, openPluginSettings, openedFrom, pagesBehind, revealRow, revealSetting, setAdvanced, settingsApart, settingsCame, ShowSection, settingsFolded, settingsHome, settingsLit, withSettings } from "@/core/pluginSettings"
import { PluginPreview } from "@/components/PluginPreview"
import { OpenPlugin } from "@/pages/Plugins"
import { PluginsPane } from "@/pages/Setup"
import { setPrefs, usePrefs, type Prefs } from "@/core/prefs"
import { switchName, useSwitches } from "@/core/switches"
import { PLUGIN_UPDATE_POLICIES } from "@/core/choices"
import { cn } from "@/lib/utils"
import { t } from "@/core/i18n"
import { fewOf } from "@/core/bundlenames"
import { HotkeysSheet } from "@/pages/Hotkeys"
import { DenseRows, Group, IconTile, Logo, Panel, Section, Segmented, SettingRow, SheetHead } from "@/components/kit"
import { Switch } from "@/components/Switch"
import { RailLayout, RailMenu, useRail, type RailItem } from "@/components/RailLayout"
import { PluginSettings } from "@/components/PluginSettings"
import { AppearancePanel } from "@/components/Appearance"
import { EditorPanel } from "@/components/EditorSettings"
import { PermissionsPanel } from "@/components/Permissions"
import { Running } from "@/components/Running"
import { AiPanel } from "@/components/AiSettings"
import { findable, placeOfPlugin, search, type Found } from "@/core/settingsfind"
import { PluginPage } from "@/components/SettingsPage"
import { PromptsPanel } from "@/components/PromptSettings"
import { Catch } from "@/components/Guard"
import { notifyError } from "@/core/notify"
import { APP_VERSION } from "../../../core/version.ts"
import { policyOf, type UpdatePolicy } from "../../../core/updates.ts"
import type { UpdateCheck } from "../../../core/desktop/ipcupdates.ts"
import { Button } from "@/components/Button"

const byName = new Intl.Collator(undefined, { sensitivity: "base" })

const UPDATES = (): Record<UpdateMode, string> => ({
  automatic: t("Downloaded, then the app restarts into it while you're away, with nothing unsaved"),
  notify: t("Downloaded, then Restart to update when you're ready"),
  off: t("Only when you choose Check for updates"),
})

function UpdatesRow() {
  const [mode, setMode] = useState<UpdateMode | null>(null)
  useEffect(() => { void desktopApp?.updates?.get().then((u) => { if (u.available) setMode(u.mode) }, () => {}) }, [])
  if (!mode) return null
  const choose = (m: UpdateMode) => { setMode(m); desktopApp!.updates!.set(m).catch((e) => notifyError(e, t("Couldn't change it"))) }
  return (
    <SettingRow stack label={t("Updates")} sub={UPDATES()[mode]} data-settings-row="updates">
      <Segmented<UpdateMode> label={t("Updates")} value={mode} onChange={choose} className="w-full shrink-0 sm:w-auto sm:min-w-[260px]"
        options={[{ value: "automatic", label: t("Automatic") }, { value: "notify", label: t("Notify") }, { value: "off", label: t("Off") }]} />
    </SettingRow>
  )
}

const updateDoing = cell<string | null>(null)
desktopApp?.on((m) => { if (m.type === "update-status") updateDoing.set(m.done ? null : m.text ?? null) })

type Checked = UpdateCheck | { result: "idle" | "checking"; text?: undefined }

function CheckButton({ check, run }: { check: Checked; run: () => void }) {
  if (check.result === "found") return <Button look="primary" size="small" className="shrink-0" onClick={() => void desktopApp!.restartToUpdate()}>{t("Install and restart")}</Button>
  const busy = check.result === "checking"
  return <Button size="small" className="shrink-0" busy={busy} onClick={run}>{busy ? t("Checking…") : t("Check for updates")}</Button>
}

function CheckRow() {
  const [from, setFrom] = useState<string | null>(null)
  const [check, setCheck] = useState<Checked>({ result: "idle" })
  const doing = updateDoing.use()
  const updates = desktopApp?.updates
  useEffect(() => {
    void updates?.get().then((u) => {
      if (!u.available || u.from === undefined) return
      setFrom(u.from)
      if (u.ready) setCheck(u.ready)
    }, () => {})
  }, [updates])
  const ask = updates?.check
  if (from === null || !ask) return null
  const run = () => { setCheck({ result: "checking" }); ask().then(setCheck, () => setCheck({ result: "failed", text: t("Couldn't check for updates: the app didn't answer.") })) }
  const sub = check.result === "checking" ? doing ?? t("Checking for updates…") : check.text ?? from
  return (
    <SettingRow label={t("Software update")} sub={<span role="status">{sub}</span>} data-settings-row="check-updates" data-state={check.result}>
      <CheckButton check={check} run={run} />
    </SettingRow>
  )
}

const PLUGIN_UPDATES = (): Record<UpdatePolicy, string> => ({
  vaultite: t("Vaultite's update by themselves"),
  all: t("Every installed plugin updates by itself"),
  off: t("Update each from its page"),
})

function PluginUpdatesRow() {
  const policy = policyOf(usePrefs())
  return (
    <SettingRow stack label={t("Plugin updates")} sub={PLUGIN_UPDATES()[policy]} data-settings-row="plugin-updates">
      <Segmented<UpdatePolicy> label={t("Which plugins update on their own")} value={policy} onChange={(v) => void setPrefs({ updates: v })} className="w-full shrink-0 sm:w-auto sm:min-w-[260px]"
        options={PLUGIN_UPDATE_POLICIES()} />
    </SettingRow>
  )
}

function LoginRow() {
  const [on, setOn] = useState<boolean | null>(null)
  useEffect(() => { void desktopApp?.login?.get().then((r) => setOn(r.on), () => {}) }, [])
  if (on === null) return null
  const set = (v: boolean) => { setOn(v); desktopApp!.login!.set(v).catch((e) => { setOn(!v); notifyError(e, t("Couldn't change it")) }) }
  return (
    <SettingRow label={t("Open at login")} sub={t("On this computer")} data-settings-row="login">
      <Switch on={on} onChange={set} label={t("Open at login")} />
    </SettingRow>
  )
}

function Updates() {
  return (
    <Group>
      <div className="flex min-h-14 items-center gap-3 py-2" data-settings-row="version">
        <Logo className="size-9 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="text-[15px] leading-[20px] font-semibold md:text-[13px] md:leading-[18px]">Vaultite</div>
          <div className="text-[13px] leading-[18px] text-muted-foreground tabular-nums md:text-[12px] md:leading-[16px]">{t("Version {version}", { version: APP_VERSION })}</div>
        </div>
      </div>
      <CheckRow />
      <UpdatesRow />
      {desktopApp?.login && <LoginRow />}
    </Group>
  )
}

const About = () => <><Updates /><Running /></>

type Sec = { id: string; label: string; icon: LucideIcon; tint?: string; behind?: boolean; render: (store: Store) => ReactNode }
const headed = (id: string, label: string, icon: LucideIcon, tint: string, body: (store: Store) => ReactNode, sub?: string): Sec =>
  ({ id, label, icon, tint, render: (store) => <><SheetHead icon={icon} tint={tint} title={label} sub={sub} />{body(store)}<Members store={store} section={id} /></> })
const pickSetup = (to: "plugins" | "get") => (settingsSection.get() === to ? undefined : openSetup(to))
const core = (): Sec[] => [
  headed("appearance", t("Appearance"), Palette, "var(--blue)", () => <AppearancePanel />, t("Layout, colours, text and motion")),
  headed("editor", t("Editor"), PenLine, "var(--orange)", (store) => <EditorPanel store={store} />, t("Writing and reading notes")),
  headed("files", t("Files"), FolderOpen, "var(--teal)", () => null, t("Properties, the file list, file history and where new files go")),
  { id: "hotkeys", label: t("Hotkeys"), icon: Keyboard, tint: "var(--gray)", render: () => <HotkeysSheet /> },
  headed("terminal", t("Terminal"), SquareTerminal, "var(--gray)", () => null, t("Its shell, its cursor and who may open one")),
  ...(desktopApp?.permission ? [headed("permissions", t("Permissions"), ShieldCheck, "var(--blue)", () => <PermissionsPanel />, t("What macOS lets Vaultite do on this Mac"))] : []),
  headed("about", t("About"), Info, "var(--gray)", () => <About />, t("Version, updates and errors")),
  headed("ai", t("AI"), Bot, "var(--purple)", (store) => <AiPanel store={store} />, t("Agents and the AI apps you connect")),
  { id: "plugins", label: t("Plugins"), icon: Puzzle, tint: "var(--blue)", render: (store) => <PluginsPane store={store} tab="plugins" pick={pickSetup} top={<PluginUpdates />} /> },
  { id: "get", label: t("Get plugins"), icon: StoreIcon, tint: "var(--blue)", render: (store) => <PluginsPane store={store} tab="get" pick={pickSetup} /> },
]
const AI_GROUP = ["ai"], PLUGINS_GROUP = ["plugins", "get"]
const behind = (): Sec[] => [
  { id: "prompts", label: t("Prompts"), icon: PenLine, tint: "var(--purple)", behind: true,
    render: (store) => <><Crumb section="prompts" /><SheetHead icon={PenLine} tint="var(--purple)" title={t("Prompts")} sub={t("How the app's AI features decide: the guidance is yours to rewrite")} /><PromptsPanel store={store} /></> },
]
settingsSection.subscribe(() => { if (settingsCame.get() && settingsCame.get()?.section !== settingsSection.get()) settingsCame.set(null) })

function PluginUpdates() {
  return <div className="mb-4"><Group><PluginUpdatesRow /></Group></div>
}

function membersOf(store: Store, disabled: string[], section: string) {
  return withSettings(store, disabled).filter((p) => settingsHome(p) === section).sort((a, b) => byName.compare(a.name, b.name))
}

function Members({ store, section }: { store: Store; section: string }) {
  const { disabled } = usePrefs()
  const list = membersOf(store, disabled, section)
  if (!list.length) return null
  const shown = list.filter((p) => !settingsFolded(p)), folded = list.filter(settingsFolded)
  return (
    <div className="mt-6 flex flex-col gap-6" data-settings-members={section}>
      {shown.map((p) => <Member key={p.id} store={store} plugin={p} title={shown.length === 1 && p.name === core().find((s) => s.id === section)?.label ? null : p.name} />)}
      {!!folded.length && <Advanced store={store} section={section} list={folded} />}
    </div>
  )
}

function Member({ store, plugin: p, title }: { store: Store; plugin: Plugin; title: string | null }) {
  return (
    <section aria-label={p.name} data-settings-member={p.id} className="has-[[data-settings-body]:empty]:hidden">
      <Section title={title}>
        <Catch fallback={() => <p className="text-[13px] text-muted-foreground">{t("Its settings couldn't be drawn.")}</p>}>
          <PluginSettings store={store} plugin={p} embedded />
        </Catch>
      </Section>
    </section>
  )
}

function Advanced({ store, section, list }: { store: Store; section: string; list: Plugin[] }) {
  const open = advancedOpen.use((s) => s.has(section))
  const openPlugin = useContext(OpenPlugin)
  const drawn = list.filter((p) => !settingsApart(p)), apart = list.filter(settingsApart)
  return (
    <div className="flex flex-col gap-6" data-settings-advanced={open ? "open" : "closed"}>
      <Group>
        <SettingRow label={t("Advanced")} sub={open ? undefined : fewOf(list.map((p) => p.name))} onClick={() => setAdvanced(section, !open)}
          chevron={open ? ChevronDown : ChevronRight} aria-expanded={open} data-settings-advanced-row="" />
      </Group>
      {open && drawn.map((p) => <Member key={p.id} store={store} plugin={p} title={p.name} />)}
      {open && !!apart.length && (
        <Section title={t("More")}>
          <Group>
            {apart.map((p) => (
              <SettingRow key={p.id} data-settings-member={p.id} onClick={() => openPlugin(p.id)} sub={t({ one: "{count} setting", other: "{count} settings" }, { count: Object.keys(p.settingsDecls ?? {}).length })}
                label={<span className="flex items-center gap-2"><IconTile icon={p.icon} tint={tileTint(p.id)} className="size-5 rounded-[5px]" iconClassName="size-3" />{p.name}</span>} />
            ))}
          </Group>
        </Section>
      )}
    </div>
  )
}

function pluginPages(disabled: string[]): (Sec & { plugin: Plugin })[] {
  return listedPages(disabled).map((d) => ({ ...headed(d.id, d.label, d.icon, tileTint(d.plugin.id), (store) => <PluginPage store={store} page={d} />, d.sub), plugin: d.plugin }))
}

function pagesBehindOf(disabled: string[]): Sec[] {
  return pagesBehind(disabled).map((d) => {
    const tint = tileTint(d.plugin.id)
    return { id: d.id, label: d.label, icon: d.icon, tint, behind: true, render: (store) => <><Crumb section={d.id} /><SheetHead icon={d.icon} tint={tint} title={d.label} sub={d.sub} /><PluginPage store={store} page={d} /></> }
  })
}

const pluginSec = (id: string): Sec | null => {
  const p = pluginById(id)
  return p ? { id: `plugin:${p.id}`, label: p.name, icon: p.icon, tint: tileTint(p.id), behind: true, render: (store) => <><Crumb section={`plugin:${p.id}`} /><PluginPreview store={store} plugin={p} kicker={false} /></> } : null
}

function Crumb({ section }: { section: string }) {
  const paged = useContext(ShowSection), { disabled } = usePrefs()
  const to = settingsLit(section)
  if (!paged) return null
  return <Back label={sectionLabel(to, disabled)} onClick={() => settingsSection.set(to)} data-settings-crumb={to} />
}
const sectionLabel = (id: string, disabled: string[]) => core().find((s) => s.id === id)?.label ?? pluginPages(disabled).find((s) => s.id === id)?.label ?? t("Plugins")

function Back({ label, onClick, ...attrs }: { label: string; onClick: () => void } & Record<`data-${string}`, string>) {
  return (
    <button type="button" onClick={onClick} {...attrs}
      className="-ml-1.5 mb-2 flex h-7 cursor-pointer items-center gap-0.5 rounded-control pr-2 pl-1 text-[13px] font-medium text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground">
      <ChevronLeft className="size-4" strokeWidth={2.25} />{label}
    </button>
  )
}

function sectionOf(id: string, disabled: string[]): Sec | null {
  if (id.startsWith("plugin:")) return pluginSec(id.slice(7))
  return core().find((s) => s.id === id) ?? behind().find((s) => s.id === id) ?? pluginPages(disabled).find((s) => s.id === id) ?? pagesBehindOf(disabled).find((s) => s.id === id) ?? null
}

export function SettingsSection({ store, id }: { store: Store; id: string }) {
  const { disabled } = usePrefs()
  const s = sectionOf(id, disabled)
  if (!s) return <SheetHead icon={SlidersHorizontal} tint="var(--muted-foreground)" title={t("Not found")} />
  return <Catch fallback={() => <p className="text-[15px] text-muted-foreground">{t("This section couldn't be drawn.")}</p>}>{s.render(store)}</Catch>
}

const ownPage = (p: Plugin) => !!p.alwaysOn || !!p.essential

function menu(prefs: Prefs): RailItem[] {
  const { disabled } = prefs
  const pages = pluginPages(disabled)
  const item = (s: Sec, more: Partial<RailItem> = {}): RailItem => ({ id: s.id, label: s.label, icon: s.icon, tint: s.tint, attrs: { "data-settings-nav": s.id }, ...more })
  const on = PLUGINS.filter((p) => !p.alwaysOn && !p.switchIn && !offWithAi(p, prefs) && switchedOn(p, prefs)).length
  const grouped = [...AI_GROUP, ...PLUGINS_GROUP]
  const setupAttrs = (id: string) => ({ "data-settings-nav": id, "data-setup-nav": id, "data-setup-tab": id, "data-settings-setup": "", [id === "get" ? "data-plugins-get" : "data-plugins-installed"]: "" })
  return [
    ...core().filter((s) => !grouped.includes(s.id)).map((s) => item(s)),
    ...[...core().filter((s) => AI_GROUP.includes(s.id)), ...pages.filter((s) => ownPage(s.plugin))].map((s, i) => item(s, { gap: i === 0 })),
    ...core().filter((s) => PLUGINS_GROUP.includes(s.id)).map((s, i) => item(s, { gap: i === 0, value: s.id === "plugins" ? t("{count} on", { count: on }) : undefined, attrs: setupAttrs(s.id) })),
    ...pages.filter((s) => !ownPage(s.plugin)).sort((a, b) => byName.compare(a.label, b.label)).map((s) => item(s)),
  ]
}

const labelOf = (f: Found) => (f.switch ? switchName(f.switch) : f.label)

function Results({ found, query, picked, choose }: { found: Found[]; query: string; picked: string | null; choose: (f: Found) => void }) {
  useSwitches()
  if (!found.length) return <p className="px-1.5 py-2 text-[13px] text-muted-foreground" data-settings-results>{t("No settings match “{query}”", { query })}</p>
  return (
    <div className="flex flex-col gap-px" role="listbox" aria-label={t("Settings found")} data-settings-results>
      {found.map((f) => (
        <div key={f.id} role="option" aria-selected={picked === f.id} data-settings-result={f.id}
          className={cn("flex items-center gap-2 rounded-[6px] pr-1.5", picked === f.id ? "bg-foreground/[0.08]" : "hover:bg-foreground/[0.04]")}>
          <button type="button" onClick={() => choose(f)} className="flex min-w-0 flex-1 cursor-pointer flex-col py-1 pl-1.5 text-left">
            <span className="truncate text-[13px] leading-[18px] font-medium">{labelOf(f)}</span>
            <span className="truncate text-[12px] leading-[16px] text-muted-foreground">{f.where}</span>
          </button>
          {f.switch && <Switch on={f.switch.get()} onChange={(on) => void f.switch!.set(on)} label={labelOf(f)} />}
        </div>
      ))}
    </div>
  )
}

function FoundList({ found, query }: { found: Found[]; query: string }) {
  useSwitches()
  return (
    <Panel>
      {found.length ? (
        <div className="hairline" data-settings-results>
          {found.map((f) => f.switch ? (
            <div key={f.id} className="flex min-h-12 items-center gap-3 py-2" data-settings-result={f.id}>
              <button type="button" onClick={f.run} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] leading-[20px]">{labelOf(f)}</span>
                  {f.sub && <span className="block text-[13px] leading-[18px] text-muted-foreground">{f.sub}</span>}
                </span>
                <span className="max-w-[40%] shrink-0 truncate text-right text-[14px] text-muted-foreground">{f.where}</span>
              </button>
              <Switch on={f.switch.get()} onChange={(on) => void f.switch!.set(on)} label={labelOf(f)} />
            </div>
          ) : (
            <SettingRow key={f.id} label={f.label} sub={f.sub || undefined} value={f.where} onClick={f.run} data-settings-result={f.id} />
          ))}
        </div>
      ) : <p className="py-2 text-[15px] text-muted-foreground">{t("No settings match “{query}”", { query })}</p>}
    </Panel>
  )
}

export function Settings({ store }: { store: Store }) {
  const prefs = usePrefs(), { disabled } = prefs
  const [query, setQuery] = useState("")
  const [picked, setPicked] = useState<string | null>(null)
  const q = query.trim()
  const rail = useRail(), wide = rail[1]
  const { pane: own } = usePane()
  const current = settingsSection.use(), open = settingsSectionOpen.use()
  const sec = sectionOf(current, disabled) ?? core()[0]
  const inPlace = !wide && !!own && open
  const show: ShowSection = (to, selector, from) => {
    if (!own && (to === "plugins" || to === "get")) return openSetup(to)
    openedFrom(to, from)
    let id = to
    const at = id.startsWith("plugin:") ? placeOfPlugin(id.slice(7)) : null
    if (at && "section" in at) { selector ??= `[data-settings-member="${CSS.escape(id.slice(7))}"]`; id = at.section }
    const key = selector?.match(/data-setting="(.*)"\]$/)?.[1]?.replace(/\\(.)/g, "$1")
    const reveal = () => {
      if (selector && key && to.startsWith("plugin:")) revealSetting(to.slice(7), key, selector)
      else if (selector) revealRow(selector)
    }
    if (own) {
      showSettingsSection(id)
      reveal()
    } else if (id.startsWith("plugin:")) {
      openPluginSettings(id.slice(7), key)
    } else {
      openDetail(`settings-section/${encodeURIComponent(id)}`)
      reveal()
    }
  }
  const found = useMemo(() => (q ? search(findable(store, disabled, show), q) : []), [store, disabled, q, own])
  const lit = found.find((f) => f.id === picked) ?? null
  const choose = (f: Found) => { setPicked(f.id); f.run() }
  const move = (by: 1 | -1) => {
    if (!found.length) return
    const i = lit ? found.indexOf(lit) : -1
    const f = found[Math.min(found.length - 1, Math.max(0, i + by))]
    setPicked(f.id)
    requestAnimationFrame(() => document.querySelector(`[data-settings-result="${CSS.escape(f.id)}"]`)?.scrollIntoView({ block: "nearest" }))
  }
  const typed = (v: string) => { setQuery(v); setPicked(null) }
  const items = menu(prefs)
  const menuOf = (active: string | null) => <RailMenu label={t("Settings")} tiles chevrons={!wide} items={items} active={active} pick={(id) => show(id)} data-settings-list="" />
  const section = (
    <DenseRows.Provider value>
      <OpenPlugin.Provider value={(id) => show(`plugin:${id}`)}>
        <ShowSection.Provider value={show}>
          <div data-settings-section={sec.id}>
            <Catch key={sec.id} fallback={() => <p className="text-[15px] text-muted-foreground">{t("This section couldn't be drawn.")}</p>}>{sec.render(store)}</Catch>
          </div>
        </ShowSection.Provider>
      </OpenPlugin.Provider>
    </DenseRows.Provider>
  )
  return (
    <div data-settings>
      <RailLayout rail={rail} page={wide || inPlace ? sec.id : ""} title={inPlace ? undefined : t("Settings")}
        side={q ? <Results found={found} query={q} picked={picked} choose={choose} /> : menuOf(settingsLit(sec.id))}
        search={inPlace ? undefined : { value: query, onChange: typed, placeholder: t("Search settings"), attrs: { "data-settings-search": "" },
          onSubmit: () => { const f = lit ?? found[0]; if (!f) return; if (wide) choose(f); else f.run() }, onMove: wide ? move : undefined }}>
        {wide ? section
          : inPlace ? <>{!sec.behind && <Back label={t("Settings")} onClick={() => settingsSectionOpen.set(false)} data-settings-back="" />}{section}</>
          : q ? <FoundList found={found} query={q} />
          : <div className="size-up-bleed"><div data-size-up>{menuOf(null)}</div></div>}
      </RailLayout>
    </div>
  )
}
