import { useEffect, useRef, useState } from "react"
import { FileWarning, Globe, Lock, ShieldAlert, WifiOff, type LucideIcon } from "lucide-react"
import { Button, cn } from "@vaultite"
import { hostOf } from "./address"

export function Locked({ name, unlock }: { name: string; unlock: () => void }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center bg-background px-8 pt-20 text-center" data-web-locked>
      <Lock className="size-8 text-tertiary" strokeWidth={1.5} />
      <p className="mt-4 text-[15px] text-foreground">{name} is locked</p>
      <button type="button" onClick={unlock} className="mt-4 cursor-pointer rounded-[6px] border-[0.5px] border-border px-3 py-1.5 text-[13px] hover:bg-foreground/[0.06]">Unlock with Touch ID</button>
    </div>
  )
}

function problemOf(error: string, host: string): { icon: LucideIcon; title: string; detail: string } {
  const e = error.replace(/^net::/, "")
  const http = /^HTTP ERROR (\d{3})$/.exec(e)
  if (http) {
    const code = Number(http[1]), said = `It answered HTTP ${code} with an empty page.`
    if (code === 401 || code === 403) return { icon: ShieldAlert, title: `${host} denied access`, detail: `${said} Its firewall may be blocking this browser, or the page needs a sign-in.` }
    if (code === 404 || code === 410) return { icon: FileWarning, title: `${host} has no page here`, detail: `${said} Check the address, or the page may have moved.` }
    if (code === 429) return { icon: Globe, title: `${host} got too many requests`, detail: `${said} Wait a moment, then try again.` }
    if (code >= 500) return { icon: Globe, title: `${host} isn't working`, detail: `${said} The site had a problem; it may work if you try again.` }
    return { icon: FileWarning, title: `${host} couldn't answer this request`, detail: said }
  }
  if (/^ERR_INTERNET_DISCONNECTED$/.test(e)) return { icon: WifiOff, title: "You're offline", detail: "It loads again once this Mac is back online." }
  if (/^ERR_NETWORK_CHANGED$/.test(e)) return { icon: WifiOff, title: "Your connection was interrupted", detail: "The network changed while it loaded." }
  if (/^ERR_NAME_(NOT_RESOLVED|RESOLUTION_FAILED)$/.test(e)) return { icon: Globe, title: `Can't find ${host}`, detail: "Check the address for a typo, or that the site still exists." }
  if (/^ERR_CONNECTION_REFUSED$/.test(e)) return { icon: Globe, title: `${host} refused to connect`, detail: "Nothing is answering at that address, or it turned this browser away." }
  if (/^ERR_(CONNECTION_)?TIMED_OUT$/.test(e)) return { icon: Globe, title: `${host} took too long to respond`, detail: "The site may be down or busy, or the network slow." }
  if (/^ERR_TOO_MANY_REDIRECTS$/.test(e)) return { icon: Globe, title: `${host} redirected you too many times`, detail: "Signing out of it, or clearing its cookies in Sites, may fix it." }
  if (/^ERR_CONNECTION_(RESET|CLOSED|ABORTED)$|^ERR_EMPTY_RESPONSE$/.test(e)) return { icon: Globe, title: `${host} closed the connection`, detail: "It may work if you try again." }
  if (/^ERR_ADDRESS_UNREACHABLE$/.test(e)) return { icon: Globe, title: `Can't reach ${host}`, detail: "It's on a network this Mac isn't on." }
  if (/^ERR_(SSL|CERT)_/.test(e)) return { icon: ShieldAlert, title: `${host} can't make a secure connection`, detail: "It sent something this browser can't trust." }
  if (/^ERR_(FILE_NOT_FOUND|INVALID_RESPONSE|INVALID_HTTP_RESPONSE|HTTP_RESPONSE_CODE_FAILURE)$/.test(e)) return { icon: FileWarning, title: `${host} sent nothing to show`, detail: "Its page may be broken." }
  return { icon: Globe, title: `Couldn't open ${host}`, detail: "Something went wrong loading it." }
}
const OFFLINE = /^(net::)?ERR_(INTERNET_DISCONNECTED|NETWORK_CHANGED|NAME_NOT_RESOLVED|NAME_RESOLUTION_FAILED|ADDRESS_UNREACHABLE)$/

const PANEL = "absolute inset-0 flex flex-col items-center overflow-y-auto bg-background px-8 pt-20 pb-10 text-center"
const PANEL_BUTTON = "mt-4 cursor-pointer rounded-[6px] border-[0.5px] border-border px-3 py-1.5 text-[13px] hover:bg-foreground/[0.06]"

export function Problem({ error, url, onRetry }: { error: string; url: string; onRetry: () => void }) {
  const p = problemOf(error, hostOf(url)), Icon = p.icon
  const retry = useRef(onRetry)
  useEffect(() => { retry.current = onRetry })
  useEffect(() => {
    if (!OFFLINE.test(error)) return
    const back = () => retry.current()
    addEventListener("online", back)
    return () => removeEventListener("online", back)
  }, [error])
  return (
    <div className={PANEL} data-web-error={error}>
      <Icon className="size-8 text-tertiary" strokeWidth={1.5} />
      <p className="mt-4 max-w-[520px] text-[15px] text-foreground" data-web-error-title>{p.title}</p>
      <p className="mt-1 max-w-[520px] text-[13px] text-muted-foreground">{p.detail}</p>
      <button type="button" onClick={onRetry} className={PANEL_BUTTON} data-web-retry>Try again</button>
      <p className="mt-6 font-mono text-[11px] text-tertiary select-text">{error.replace(/^net::/, "")}</p>
    </div>
  )
}

export function Unsafe({ error, url, onBack, onGo }: { error: string; url: string; onBack: () => void; onGo: () => void }) {
  const [more, setMore] = useState(false)
  const host = hostOf(url)
  return (
    <div className={PANEL} data-web-unsafe>
      <ShieldAlert className="size-8" strokeWidth={1.5} style={{ color: "var(--red)" }} />
      <p className="mt-4 text-[15px] text-foreground">Your connection isn't private</p>
      <p className="mt-1 max-w-[520px] text-[13px] text-muted-foreground">Someone may be trying to steal what you send to {host}, like passwords, messages or card numbers.</p>
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={() => setMore(!more)} className={cn(PANEL_BUTTON, "mt-0")} data-web-unsafe-more>{more ? "Hide details" : "Advanced"}</button>
        <Button look="primary" onClick={onBack} data-web-unsafe-back>Back to safety</Button>
      </div>
      {more && (
        <div className="mt-5 max-w-[520px] text-[13px] text-muted-foreground">
          <p>{host}'s certificate isn't one this Mac trusts: the site may be set up wrong, or someone may be standing in for it.</p>
          <button type="button" onClick={onGo} className="mt-2 cursor-pointer text-[13px] underline underline-offset-2 hover:text-foreground" data-web-unsafe-go>
            Continue to {host} (unsafe)
          </button>
        </div>
      )}
      <p className="mt-6 font-mono text-[11px] text-tertiary select-text">{error.replace(/^net::/, "")}</p>
    </div>
  )
}

export function Crashed({ url, onReload }: { url: string; onReload: () => void }) {
  return (
    <div className={PANEL} data-web-crashed>
      <FileWarning className="size-8 text-tertiary" strokeWidth={1.5} />
      <p className="mt-4 text-[15px] text-foreground">This page crashed</p>
      <p className="mt-1 max-w-[520px] text-[13px] text-muted-foreground">Something went wrong showing {hostOf(url)}. Reloading it may help.</p>
      <button type="button" onClick={onReload} className={PANEL_BUTTON} data-web-reload>Reload</button>
    </div>
  )
}
