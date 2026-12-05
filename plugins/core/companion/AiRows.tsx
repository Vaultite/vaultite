import { useRef, useState } from "react"
import { capitalize, Group, notifyError, openMenu, pluginById, pluginSettings, SettingRow, settingDefault, useAgents, useMenuShowing, usePluginsVersion, valueLabel, type MenuItem, type SettingDecl } from "@vaultite"

const ID = "companion", OWN_SESSION = "companion"
type Keys = { agent?: string; summoned_model?: string; summoned_effort?: string; character?: string }
const settings = () => pluginSettings<Keys>(ID)
const named = (d: SettingDecl | undefined, v: string) => (d ? valueLabel(d, v).split(": ") : [v])
const defaultOf = (k: keyof Keys, d: SettingDecl | undefined) => (d ? String(settingDefault(ID, k, d)) : "")
const save = (k: keyof Keys, d: SettingDecl | undefined, v: string) => void settings().set({ [k]: v === defaultOf(k, d) ? null : v }).catch((e) => notifyError(e, "Couldn't save it"))

function AgentRow({ d }: { d: SettingDecl | undefined }) {
  const running = useAgents(), ref = useRef<HTMLDivElement>(null)
  const current = settings().use().agent || defaultOf("agent", d)
  if (!running.length) return null
  const mine = running.find((a) => a.name === current.split("_")[0])
  const choose = () => {
    const r = ref.current?.getBoundingClientRect()
    if (r) openMenu({ x: r.right - 180, y: r.bottom - 4, flip: r.top + 4 }, running.map((a) => ({ label: a.label, icon: a.icon, checked: a === mine, run: () => { if (a !== mine) save("agent", d, a.name) } })))
  }
  return running.length > 1
    ? <div ref={ref}><SettingRow label="Agent" value={mine?.label ?? current} onClick={choose} aria-haspopup="menu" data-setting="agent" /></div>
    : <SettingRow label="Agent" value={mine?.label ?? current} data-setting="agent" />
}

function TalkModel({ m, e }: { m: SettingDecl; e: SettingDecl | undefined }) {
  const data = settings().use(), ref = useRef<HTMLDivElement>(null)
  const showing = useMenuShowing(), [mine, setMine] = useState(false)
  if (mine && !showing) setMine(false)
  const now = (t: Keys) => ({ model: t.summoned_model ?? defaultOf("summoned_model", m), effort: t.summoned_effort ?? defaultOf("summoned_effort", e) })
  const items = (): MenuItem[] => {
    const { model, effort } = now(settings().get())
    return [
      ...(m.values ?? []).map(String).map((v): MenuItem => {
        const [label, hint] = named(m, v)
        return { label, hint: hint && capitalize(hint), checked: v === model, run: () => save("summoned_model", m, v) }
      }),
      ...(e && model !== OWN_SESSION ? [{ label: "Effort", caption: true, sep: true, run: () => {} }, { label: "Effort", run: () => {}, segments: {
        value: effort, pick: (v: string) => save("summoned_effort", e, v),
        options: (e.values ?? []).map(String).map((v) => { const [label, note] = named(e, v); return { value: v, label, note: note && capitalize(note) } }),
      } }] : []),
    ]
  }
  const choose = () => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    openMenu({ x: r.right - 260, y: r.bottom - 4, flip: r.top + 4 }, items(), false, items)
    setMine(true)
  }
  const { model, effort } = now(data)
  const shown = model === OWN_SESSION ? named(m, model)[0] : `${named(m, model)[0]} · ${named(e, effort)[0]} effort`
  return (
    <div ref={ref} data-setting="summoned_effort">
      <SettingRow label="Talk key model" value={shown} onClick={choose} aria-haspopup="menu" aria-expanded={mine && showing} data-setting="summoned_model" />
    </div>
  )
}

export default function AiRows({ open }: { open: (page?: string) => void }) {
  usePluginsVersion()
  const decls = pluginById(ID)?.settingsDecls, look = settings().use().character
  return (
    <Group>
      <AgentRow d={decls?.agent} />
      {decls?.summoned_model && <TalkModel m={decls.summoned_model} e={decls.summoned_effort} />}
      <SettingRow label="Character and cursor" value={named(decls?.character, look ?? defaultOf("character", decls?.character))[0]} onClick={() => open("character")} data-settings-open="character" />
      <SettingRow label="More settings" onClick={() => open()} data-settings-open="" />
    </Group>
  )
}
