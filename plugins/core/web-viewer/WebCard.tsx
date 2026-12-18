import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { cn, newTabId, openTab, usePane, viewTarget, webPages, type WebCardProps, type WebPages, type WebPageState } from "@vaultite"
import type { Go } from "./AddressBar"
import { CardBar } from "./CardBar"
import { useFind, useShown } from "./cardshown"
import { argOf, chosenFor, containerById, destination, profileIn, useContainers } from "./containers"
import { FindBar } from "./FindBar"
import { markTyped } from "./history"
import { useLock } from "./lock"
import { Crashed, Locked, Problem, Unsafe } from "./PageTrouble"
import { Passkey } from "./Passkey"
import { passkeyAsks, settingsRead } from "./state"
import { useGuest } from "./useguest"
import { useMoves, usePictures } from "./usemoves"
import { usePicture } from "./usepicture"
import { useSeat } from "./useseat"

const containerFor = (url: string, named: string | undefined) =>
  named === "" ? null : destination(url, { from: null, fresh: true, chosen: named === undefined ? undefined : chosenFor(named) }).container

export default function WebCard(props: WebCardProps) {
  useContainers()
  const [ready, setReady] = useState(false)
  useEffect(() => { void settingsRead().then(() => setReady(true)) }, [])
  // What a page opens stays in its container: only another choice moves it, never another address.
  const [at, setAt] = useState<{ named: string | undefined; container: string | null } | null>(null)
  if (ready && (!at || at.named !== props.container)) setAt({ named: props.container, container: containerFor(props.url, props.container) })
  return webPages && at ? <Live key={at.container ?? ""} web={webPages} {...props} at={at.container} /> : <div className="size-full">{props.children}</div>
}

type LiveProps = WebCardProps & { web: WebPages; at: string | null }

function Live({ web, at, card, url, active: picked, children, onMove, onContainer, onOpen, onLeave }: LiveProps) {
  const active = !usePane().hidden && picked, profile = profileIn(at), named = at ?? ""
  const box = useRef<HTMLDivElement>(null), address = useRef<HTMLInputElement>(null)
  const { locked, unlock } = useLock(web, at)
  const { src, put } = usePicture(web, card, url, profile)
  const [met, setMet] = useState(false)
  const { seat, setBusy } = useSeat(box, { active, unseen: src === null && !met })
  const { ticket, page, id, state, setState, gone } = useGuest(web, { wants: seat && locked === false && src !== undefined, url, profile, card, left: put })
  const passkey = passkeyAsks.use((m) => m.get(id))
  const busy = [state.playing, state.typed, passkey].some(Boolean)
  useEffect(() => setBusy(busy), [setBusy, busy])

  const load = useMoves(web, { page, url, active, move: (to) => onMove(to, containerFor(to, undefined) === at ? undefined : named) })
  usePictures(web, { page, url, active, take: useCallback((shot) => { setMet(true); if (shot) put(shot) }, [put]) })
  const toTab = () => {
    const tab = newTabId()
    void Promise.resolve(id && web.go(id, "duplicate", tab)).catch(() => {}).then(() => openTab(viewTarget("web", argOf(state.url || url, at)), { id: tab }))
  }
  const find = useFind(card)
  useShown(page, active, { tab: card, container: at, onState: setState, find: find.ask, found: find.found, editStyle: toTab, gone, leave: onLeave,
    open: (to, front) => onOpen(to, named, front), focusAddress: () => { address.current?.focus(); address.current?.select() } })
  const go: Go = (to, how, place) => {
    markTyped(to, how)
    if (place === "here") load(to)
    else onOpen(to, named, place === "front")
  }
  return (
    <div ref={box} data-web-card={id || ""} data-web-card-live={state.painted ? "" : undefined} className="relative flex size-full flex-col">
      <CardBar {...{ web, card, id, state, url, active, address }} container={at} onGo={go} onContainer={(c) => onContainer(c ?? "")} onTab={toTab} />
      <div className="relative min-h-0 flex-1 overflow-hidden bg-background" style={{ background: state.canvas }}>
        {!state.painted && !locked && <Behind src={src}>{children}</Behind>}
        {ticket && <webview key={ticket} partition={ticket} src="about:blank" allowpopups className={cn("absolute inset-0 flex size-full", !active && "pointer-events-none")} />}
        {passkey && <Passkey ask={passkey} />}
        <Trouble web={web} id={id} state={state} url={url} />
        {locked && <Shut name={containerById(at)?.name ?? ""} active={active} unlock={unlock} />}
      </div>
      {find.how && active && <FindBar web={web} id={id} tab={card} ask={find.how} found={find.at} close={() => { find.close(); void web.go(id, "focus") }} />}
    </div>
  )
}

const Behind = ({ src, children }: { src: string | null | undefined; children: ReactNode }) =>
  src ? <img src={src} alt="" draggable={false} data-web-card-picture className="pointer-events-none absolute inset-0 size-full" />
    : <div className="pointer-events-none absolute inset-0">{children}</div>

const Shut = ({ name, active, unlock }: { name: string; active: boolean; unlock: (name: string) => void }) =>
  <div data-no-drag={active || undefined} className={cn("absolute inset-0", !active && "pointer-events-none")}><Locked name={name} unlock={() => unlock(name)} /></div>

function Trouble({ web, id, state, url }: { web: WebPages; id: number; state: WebPageState; url: string }) {
  const at = state.url || url, reload = () => void web.go(id, "reload")
  if (state.crashed) return <Crashed url={at} onReload={reload} />
  if (!state.error) return null
  return state.unsafe ? <Unsafe error={state.error} url={at} onBack={() => void web.go(id, "back")} onGo={() => void web.go(id, "allow-cert")} /> : <Problem error={state.error} url={at} onRetry={reload} />
}
