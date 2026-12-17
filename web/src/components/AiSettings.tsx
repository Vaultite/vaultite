import { Fragment } from "react"
import type { Store } from "@/core/data"
import { useAi, useCodingAgents, type CodingAgent } from "@/core/ai"
import { openDetail } from "@/core/nav"
import { pluginById, setSwitch, switchedOn, usePluginsVersion } from "@/core/plugins"
import { usePrefs } from "@/core/prefs"
import { coreSwitch } from "@/core/switches"
import { Group, GroupNote, LoadingRows, Section, SettingRow } from "@/components/kit"
import { Switch } from "@/components/Switch"
import { partsOf } from "@/core/pluginSettings"
import { PluginPage } from "@/components/SettingsPage"
import { PromptsRow } from "@/components/PromptSettings"
import { SwitchRow } from "@/components/SwitchRow"
import { currentLanguage, t } from "@/core/i18n"

export function AiPanel({ store }: { store: Store }) {
  const on = useAi(), { disabled } = usePrefs()
  usePluginsVersion()
  return (
    <div className="flex flex-col gap-6">
      <Group><SwitchRow s={coreSwitch("setting:ai")} /></Group>
      {on && <CodingAgents />}
      {on && partsOf("ai", disabled).map((d) => (
        <section key={d.id} aria-label={d.label} data-ai-part={d.id}>
          <Section title={d.label}>
            {d.sub && <GroupNote above>{d.sub}</GroupNote>}
            <PluginPage store={store} page={d} />
          </Section>
        </section>
      ))}
      {on && <PromptsRow store={store} />}
    </div>
  )
}

const shortPath = (p: string) => p.replace(/^(\/Users|\/home)\/[^/]+(?=\/|$)/, "~").replace(/^[A-Z]:\\Users\\[^\\]+(?=\\|$)/i, "~")

const SLOT = "\u0000"
function AlsoWorks({ others }: { others: CodingAgent[] }) {
  const [before, after] = t("Also works with {agents}.", { agents: SLOT }).split(SLOT)
  const parts = new Intl.ListFormat(currentLanguage(), { type: "conjunction" }).formatToParts(others.map((a) => a.id))
  const link = (a: CodingAgent) => <a href={a.site} target="_blank" rel="noreferrer" className="underline decoration-foreground/25 underline-offset-2 hover:text-foreground">{a.name}</a>
  return <>{before}{parts.map((p, i) => { const a = p.type === "element" && others.find((o) => o.id === p.value); return <Fragment key={i}>{a ? link(a) : p.value}</Fragment> })}{after}</>
}

function CodingAgents() {
  const { list, error } = useCodingAgents()
  const prefs = usePrefs()
  const found = list?.filter((a) => a.path) ?? [], others = list?.filter((a) => !a.path) ?? []
  return (
    <section aria-label={t("Coding agents")} data-ai-agents>
      <Section title={t("Coding agents")}>
        <Group>
          {!list ? (error ? <p className="py-3 text-[15px] text-muted-foreground md:text-[13px]">{t("Couldn't look for them on this computer.")}</p> : <LoadingRows count={2} meta={false} />)
            : found.length ? found.map((a) => <AgentRow key={a.id} a={a} on={!!pluginById(a.id) && switchedOn(pluginById(a.id)!, prefs)} />)
            : <p className="py-3 text-[15px] text-muted-foreground md:text-[13px]" data-ai-none>{t("No coding agent on this computer.")}</p>}
        </Group>
        {!!others.length && (
          <GroupNote data-ai-others>
            <AlsoWorks others={others} />
          </GroupNote>
        )}
      </Section>
    </section>
  )
}

function AgentRow({ a, on }: { a: CodingAgent; on: boolean }) {
  const p = pluginById(a.id)
  const tip = shortPath(a.path!)
  if (!p) return <SettingRow label={a.name} value={t("Get")} onClick={() => openDetail(`plugin-get/${a.id}`)} data-tip={tip} data-ai-agent={a.id} />
  return (
    <SettingRow label={a.name} data-tip={tip} data-ai-agent={a.id} data-on={on || undefined}>
      <Switch on={on} onChange={(v) => setSwitch(p, v)} label={a.name} />
    </SettingRow>
  )
}
