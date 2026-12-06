import { useEffect, useState } from "react"
import { Copy } from "lucide-react"
import { BUILD, PAGE_STAMP, useServedBuild } from "@/core/builds"
import { fmtAgo } from "@/core/data"
import { desktop as desktopApp } from "@/core/desktop"
import { op } from "@/core/http"
import { notify } from "@/core/notify"
import { phoneApp } from "@/core/phoneapp"
import { copyText } from "@/core/richmd"
import { Button } from "@/components/Button"
import { Group, Section, SettingRow } from "@/components/kit"
import { capitalize } from "@/lib/utils"
import { t } from "@/core/i18n"
import type { AppUpdates, UpdateState, VersionHere } from "../../../core/contracts/version.ts"

const FROM = (): Record<string, string> => ({ current: t("settings.runningFromCurrent"), good: t("settings.runningFromGood"), bundle: t("settings.runningFromBundle"), checkout: t("settings.runningFromCheckout"), dev: t("settings.runningFromDev") })

const short = (sha: string) => sha.slice(0, 7)
const STATE = (): Record<UpdateState, string> => ({ current: t("settings.runningUpToDate"), waiting: t("settings.runningWaiting"), updating: t("settings.runningUpdating"), failed: t("settings.runningFailed"), off: t("settings.off") })
const copy = (sha: string) => copyText(sha).then((ok) => { if (ok) notify(t("settings.runningCopied"), { id: "copied" }); else notify(t("settings.runningCouldntCopy"), { kind: "error" }) })
const here = () => (desktopApp ? t("settings.runningThisWindow") : phoneApp ? t("settings.runningThisApp") : t("settings.runningThisPage"))

const Hash = ({ sha }: { sha: string }) => <span className="font-mono tabular-nums">{short(sha)}</span>

function useVersion() {
  const served = useServedBuild()
  const [v, setV] = useState<VersionHere | null>(null)
  useEffect(() => {
    let live = true
    const ask = () => { if (!document.hidden) op<VersionHere>("app.version").then((r) => { if (live) setV(r) }, () => {}) }
    ask()
    const timer = setInterval(ask, 30_000)
    document.addEventListener("visibilitychange", ask)
    return () => { live = false; clearInterval(timer); document.removeEventListener("visibilitychange", ask) }
  }, [served])
  return v
}

const noneReady = ({ failed, mode }: AppUpdates) =>
  failed ? t("settings.runningLastFailed", { count: failed.times, why: failed.why }) : mode === "off" ? t("settings.runningUpdatesOff") : t("settings.runningNoUpdate")

const readyText = (commit: string, relaunch: boolean) => (relaunch ? t("settings.runningReadyRelaunch", { commit }) : t("settings.runningReadyRestart", { commit }))
const olderText = (what: string, relaunch: boolean) => (relaunch ? t("settings.runningOlderChangedRelaunch", { what }) : t("settings.runningOlderChanged", { what }))

function fromText(from: string, fellBack?: { commit: string | null; why: string }) {
  const where = FROM()[from] ?? from
  if (!fellBack) return where
  return t("settings.runningFellBack", { from: where, commit: fellBack.commit ? short(fellBack.commit) : t("settings.runningTheNewest"), why: fellBack.why })
}

export function Running() {
  const v = useVersion()
  const served = useServedBuild()
  if (!v?.commit) return null
  const u = v.updates, app = v.app && v.app !== "unknown" && desktopApp ? v.app : null
  const behind = !!BUILD && !!served && served !== BUILD
  const mine = PAGE_STAMP?.commit
  const last = !u.last ? "" : u.last.elsewhere?.length ? t("settings.runningLastUpdateRed", { ago: fmtAgo(u.last.at), where: u.last.elsewhere.join(", ") })
    : t("settings.runningLastUpdate", { ago: fmtAgo(u.last.at) })
  return (
    <Section title={t("settings.runningTitle")} className="mt-6">
      <Group>
        <SettingRow label={t("settings.runningServer")} value={<Hash sha={v.commit} />} onClick={() => void copy(v.commit!)} chevron={Copy} data-settings-row="running"
          sub={[v.subject, v.at && fmtAgo(v.at)].filter(Boolean).join(" · ") || undefined} />
        {BUILD && served && (
          <SettingRow label={here()} data-settings-row="running-here" value={behind ? undefined : t("settings.runningUpToDate")}
            sub={!behind ? undefined : mine ? t("settings.runningOlderBuildOf", { commit: short(mine) }) : t("settings.runningOlderBuild")}>
            {behind && <Button size="small" onClick={() => location.reload()}>{t("settings.runningReload")}</Button>}
          </SettingRow>
        )}
        {u.branch && (
          <SettingRow label={t("settings.runningServerUpdates")} data-settings-row="running-updates" value={<span className={u.state === "failed" ? "text-[var(--red)]" : undefined}>{STATE()[u.state]}</span>}
            sub={[capitalize(u.state === "failed" && u.error ? u.error.message : u.why), u.state !== "failed" && last].filter(Boolean).join(" · ")} />
        )}
        {app && (app.commit || app.doing || app.ready) && (
          <SettingRow label={t("settings.runningApp")} data-settings-row="running-app" value={app.commit ? <Hash sha={app.commit} /> : undefined}
            onClick={app.commit ? () => void copy(app.commit!) : undefined} chevron={app.commit ? Copy : null}
            sub={app.worktree ? [t("settings.runningBranchIn", { branch: app.worktree.branch, worktree: app.worktree.worktree }), app.worktree.dirty && t("settings.runningUncommitted"),
              app.ready && t("settings.runningReadyThem", { commit: app.ready })].filter(Boolean).join(" · ")
              : app.doing ?? (app.ready ? readyText(short(app.ready), app.how === "relaunch") : noneReady(app))} />
        )}
        {app?.root && app.store && (
          <SettingRow label={t("settings.runningAppsCode")} data-settings-row="running-root" value={app.root.commit ? <Hash sha={app.root.commit} /> : undefined}
            sub={capitalize(fromText(app.root.from, app.root.fellBack))} />
        )}
        {(v.processes ?? []).filter((p) => p.id !== "server" || p.stale).map((p) => {
          const behind = (p.id === "desktop" || p.id === "helper") && app?.behind
          const stale = behind ? true : p.stale
          return (
            <SettingRow key={p.id} label={p.label} data-settings-row={`running-process-${p.id}`}
              value={stale === null ? t("settings.runningCantSay") : stale ? <span className="text-[var(--orange)]">{t("settings.runningOlderCode")}</span> : t("settings.runningCurrent")}
              sub={behind ? t("settings.runningOlderRelaunch", { what: behind }) : stale ? olderText(p.first ?? "", p.id === "desktop" || p.id === "helper")
                : stale === null ? capitalize(p.why ?? "") : undefined} />
          )
        })}
      </Group>
    </Section>
  )
}
