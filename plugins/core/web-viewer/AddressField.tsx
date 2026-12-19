import { useLayoutEffect, type MouseEvent, type ReactNode, type RefObject } from "react"
import { createPortal } from "react-dom"
import { LockKeyholeOpen, Search } from "lucide-react"
import { PaletteFrame, t, usePane } from "@vaultite"

export function AddressField({ active, inline, input, label, insecure, container, onMenu, onClose, children, suggestions }: {
  active: boolean
  inline?: boolean
  input: RefObject<HTMLInputElement | null>
  label: string
  insecure: boolean
  container?: ReactNode
  onMenu?: (e: MouseEvent) => void
  onClose: () => void
  children: ReactNode
  suggestions?: ReactNode
}) {
  const { hidden } = usePane()
  useLayoutEffect(() => {
    if (!active) return
    if (hidden) input.current?.blur()
    else if (!inline) input.current?.focus({ preventScroll: true })
  }, [active, hidden, inline, input])

  const warning = insecure && <LockKeyholeOpen aria-label="Not secure" data-tip="Not secure · HTTP" className="size-4 shrink-0 text-muted-foreground" />
  const entry = (
    <div data-web-entry onContextMenu={onMenu} className="flex shrink-0 items-center gap-2 pr-3 pl-5"
      onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); input.current?.focus() } }}>
      {inline && <Search aria-hidden className="pointer-events-none size-[17px] shrink-0 text-muted-foreground" />}
      {children}
      {warning}
      {container}
    </div>
  )
  if (inline) return <div data-web-search className="overflow-hidden rounded-card border-[0.5px] border-border bg-card shadow-sm focus-within:border-primary/60">{entry}{suggestions}</div>
  return (
    <div data-web-address-bar className="mx-1 flex h-7 min-w-0 basis-[46%] items-center justify-center max-md:h-9" onContextMenu={onMenu}
      onMouseDown={(e) => { if (!active && e.button === 0) { e.preventDefault(); input.current?.focus({ preventScroll: true }) } }}>
      <div data-web-field className="flex h-full min-w-0 cursor-pointer items-center justify-center rounded-control px-3 transition-colors duration-(--motion-fast) hover:bg-foreground/10">
        {warning}
        {active ? <span aria-hidden className="truncate text-[13px] font-medium max-md:text-[17px]">{label}</span> : children}
        {warning && <span aria-hidden className="size-4 shrink-0" />}
      </div>
      {active && createPortal(
        <PaletteFrame label="Address" onClose={onClose}
          onKeyDown={(e) => { if (e.key === "Tab") { e.preventDefault(); input.current?.focus() } }}
          hints={[["ArrowUp ArrowDown", t("to navigate")], ["Enter", t("to open")], ["Escape", t("to dismiss")]]}>
          {entry}
          {suggestions}
        </PaletteFrame>, document.body)}
    </div>
  )
}
