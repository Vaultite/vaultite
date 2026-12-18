import { useLayoutEffect, useRef, type MouseEvent, type ReactNode, type RefObject } from "react"
import { LockKeyholeOpen, Search, X } from "lucide-react"
import { usePane } from "@vaultite"

function AddressIcon({ insecure, search }: { insecure: boolean; search: boolean }) {
  if (insecure) return <LockKeyholeOpen aria-label="Not secure" data-tip="Not secure · HTTP" className="size-4 shrink-0 text-muted-foreground" />
  return search ? <Search aria-hidden className="size-5 shrink-0 text-muted-foreground" /> : null
}

// Keep the same input and selection when lifting it out of a clipped or sliding page bar.
export function AddressField({ active, input, label, insecure, onMenu, children, suggestions }: {
  active: boolean
  input: RefObject<HTMLInputElement | null>
  label: string
  insecure: boolean
  onMenu?: (e: MouseEvent) => void
  children: ReactNode
  suggestions?: ReactNode
}) {
  const panel = useRef<HTMLDivElement>(null)
  const { hidden } = usePane()
  useLayoutEffect(() => {
    if (!active) return
    if (hidden) input.current?.blur()
    else panel.current?.togglePopover(true)
  }, [active, hidden, input])

  const focus = (e: MouseEvent) => {
    if (e.button !== 0 || (active && e.target === input.current)) return
    e.preventDefault()
    if (active) input.current?.select()
    else input.current?.focus({ preventScroll: true })
  }
  return (
    <div data-web-address-bar className="mx-1 flex h-7 min-w-0 basis-[46%] items-center justify-center max-md:h-9" onContextMenu={onMenu}
      onMouseDown={(e) => { if (e.target === e.currentTarget) focus(e) }}>
      {active && <span aria-hidden className="cursor-pointer truncate text-[13px] font-medium max-md:text-[17px]" onMouseDown={focus}>{label}</span>}
      <div ref={panel} data-web-field popover={active ? "manual" : undefined} data-overlay={active || undefined}
        role={active ? "dialog" : undefined} aria-label={active ? "Address" : undefined}>
        <div data-web-entry onMouseDown={focus}>
          <AddressIcon insecure={insecure} search={active || !label} />
          {children}
          {active ? (
            <button type="button" aria-label="Close" tabIndex={-1} onMouseDown={(e) => { e.preventDefault(); e.stopPropagation() }} onClick={() => input.current?.blur()}
              className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-control text-muted-foreground hover:bg-foreground/[0.08]">
              <X className="size-4" />
            </button>
          ) : (insecure || !label) && <span aria-hidden className={insecure ? "size-4 shrink-0" : "size-5 shrink-0"} />}
        </div>
        {suggestions}
      </div>
    </div>
  )
}
