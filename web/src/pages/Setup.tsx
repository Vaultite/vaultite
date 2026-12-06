import { useEffect, useLayoutEffect, type ReactNode } from "react"
import { Puzzle, Store as StoreIcon } from "lucide-react"
import type { Store } from "@/core/data"
import { openSetup, showSettingsSection, type SetupTab } from "@/core/apppages"
import { useDesktop } from "@/core/platform"
import { replaceTabTarget } from "@/core/workspace"
import { OnThisMac, PageHeader, Segmented, SheetHead } from "@/components/kit"
import { useOverConnect } from "@/core/here"
import { RailLayout, useRail } from "@/components/RailLayout"
import { getCategories, getCategory, primeCategories } from "@/components/PluginBrowse"
import { StoreBundles } from "@/pages/Bundles"
import { Plugins } from "@/pages/Plugins"
import { cn } from "@/lib/utils"
import { t } from "@/core/i18n"
import { ScrollStrip } from "@/components/ScrollStrip"

type Tab = SetupTab

export function Setup({ store, tab, at }: { store: Store; tab: SetupTab; at?: string }) {
  const rail = useRail(), desktop = useDesktop()
  const pick = (to: SetupTab) => { if (at) replaceTabTarget(at, to); else openSetup(to) }
  useLayoutEffect(() => {
    if (!desktop || !at) return
    showSettingsSection(tab)
    replaceTabTarget(at, "settings")
  }, [desktop, at, tab])
  return (
    <div data-setup={tab}>
      <RailLayout rail={rail} page={tab} side={null}>
        <PageHeader title={t("settings.plugins")} tabs={
          <Segmented<Tab> label={t("settings.plugins")} value={tab} onChange={pick} big className="w-full md:w-[240px]"
            options={[{ value: "plugins", label: t("plugins.yours"), attrs: { "data-setup-tab": "plugins", "data-plugins-installed": "" } }, { value: "get", label: t("plugins.get"), attrs: { "data-setup-tab": "get", "data-plugins-get": "" } }]} />
        } />
        <PluginsList store={store} tab={tab} pick={pick} />
      </RailLayout>
    </div>
  )
}

function PluginsList({ store, tab, pick }: { store: Store; tab: Tab; pick: (to: Tab) => void }) {
  const over = useOverConnect()
  if (tab === "get" && over) return <OnThisMac className="px-1">{t("plugins.addedOnThisMac")}</OnThisMac>
  return <Plugins store={store} view={tab === "get" ? "get" : "installed"} onView={(v) => pick(v === "get" ? "get" : "plugins")}
    above={tab === "get" ? (query, filters) => !filters.source && !filters.cat && <StoreBundles query={query} /> : undefined} />
}

export function PluginsPane({ store, tab, pick, top }: { store: Store; tab: Tab; pick: (to: Tab) => void; top?: ReactNode }) {
  return (
    <div data-setup={tab}>
      {tab === "get"
        ? <SheetHead icon={StoreIcon} tint="var(--blue)" title={t("settings.getPlugins")} sub={t("plugins.getSub")} />
        : <SheetHead icon={Puzzle} tint="var(--blue)" title={t("settings.plugins")} sub={t("plugins.pluginsSub")} />}
      {tab === "get" && <Categories />}
      {top}
      <PluginsList store={store} tab={tab} pick={pick} />
    </div>
  )
}

function Categories() {
  const cats = getCategories.use(), picked = getCategory.use()
  useEffect(primeCategories, [])
  if (!cats.length) return null
  const chip = (id: string, label: string) => {
    const on = picked === id
    return (
      <button key={id || "all"} type="button" aria-pressed={on} data-setup-nav={id ? `cat:${id}` : "cat:"}
        onClick={() => getCategory.set(on && id ? "" : id)}
        className={cn("flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[13px] whitespace-nowrap transition-colors",
          on ? "bg-foreground/[0.1] font-medium text-foreground" : "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground")}>
        {label}
      </button>
    )
  }
  return (
    <div className="mb-3">
      <ScrollStrip role="group" aria-label={t("plugins.categories")} className="-mx-1 flex gap-1" data-setup-categories>
        {chip("", t("plugins.all"))}
        {cats.map((c) => chip(c.id, c.label))}
      </ScrollStrip>
    </div>
  )
}
