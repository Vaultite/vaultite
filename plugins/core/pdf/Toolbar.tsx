import type { FocusEvent } from "react"
import { ArrowLeft, Bookmark, CodeXml, EllipsisVertical, Expand, Link, Maximize, Menu, Minus, PenLine, Plus, MoveHorizontal, RotateCw, Search, SunMoon, type LucideIcon } from "lucide-react"
import { copyText, isOutside, menuBelow, stem, type FormatCtx } from "@vaultite"
import { navigation, type ReaderState } from "./state"
import { link as pageLink, saveMark, type Notes } from "./notes"
import { rotate } from "./viewer"

export function Icon({ icon: Glyph, label, action, active, disabled }: {
  icon: LucideIcon; label: string; action: () => void; active?: boolean; disabled?: boolean
}) {
  return <button className="pdf-icon" data-tip={label} aria-label={label} disabled={disabled} aria-pressed={active} onClick={action}>
    <Glyph size={17} strokeWidth={1.7} />
  </button>
}

function Field({ name, value, apply }: { name: string; value: string; apply: (v: string) => void }) {
  const commit = (e: FocusEvent<HTMLInputElement>) => {
    const input = e.currentTarget, next = input.value.trim()
    input.value = value
    if (next && next !== value) apply(next)
  }
  return <input aria-label={name} key={value} defaultValue={value} inputMode="numeric" onFocus={(e) => e.target.select()}
    onBlur={commit} onKeyDown={(e) => {
      if (e.key === "Escape") { e.stopPropagation(); e.currentTarget.value = value }
      if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur()
    }} />
}

function Controls({ s }: { s: ReaderState }) {
  const view = s.book?.view, width = view?.currentScaleValue === "page-width"
  return <div className="pdf-center">
    <Field name="Page number" value={view?.currentPageLabel || String(s.page)} apply={(v) => {
      s.remember(s.page)
      s.book?.links.goToPage(v)
    }} />
    <span className="pdf-count">/ {s.book?.doc.numPages ?? "…"}</span>
    <span className="pdf-divider" />
    <Icon icon={Minus} label="Zoom out" action={() => s.step(-1)} />
    <Field name="Zoom percentage" value={Math.round(s.scale * 100) + "%"} apply={(v) => {
      const scale = Number(v.replace(/%$/, "")) / 100
      if (view && scale > 0 && Number.isFinite(scale)) s.fit(String(Math.min(25, Math.max(.1, scale))))
    }} />
    <Icon icon={Plus} label="Zoom in" action={() => s.step(1)} />
    <span className="pdf-divider" />
    <Icon icon={width ? Maximize : MoveHorizontal} label={width ? "Fit page" : "Fit width"}
      action={() => s.fit(width ? "page-fit" : "page-width")} />
    <Icon icon={RotateCw} label="Rotate clockwise" action={() => { if (s.book) rotate(s.book) }} />
    <span className="pdf-divider" />
    <Icon icon={PenLine} label="Annotate" active={s.panel === "Annotate"} disabled={!s.book?.editor} action={() => s.toggle("Annotate")} />
  </div>
}

type Props = { s: ReaderState; ctx: FormatCtx; notes: Notes }
function More({ s, ctx, notes }: Props) {
  const mark = { n: s.page, text: "" }
  const ref = pageLink(s.path, mark)
  return <button className="pdf-icon" aria-label="More PDF actions" aria-haspopup="menu" data-tip="More PDF actions"
    onClick={(e) => menuBelow(e, [
      { label: "Focus mode", icon: Expand, run: () => { s.search(false); s.show(undefined); s.hide(true) } },
      { label: "Copy page link", icon: Link, run: () => copyText(ref) },
      { label: "Copy page embed", icon: CodeXml, run: () => copyText("!" + ref) },
      ...(isOutside(s.path) ? [] : [{ label: "Bookmark page", icon: Bookmark, run: () => saveMark(ctx, mark, notes) }]),
    ])}><EllipsisVertical size={18} /></button>
}

export function Bar(props: Props) {
  const { s } = props
  const auto = s.look.paper !== "original", open = navigation(s.panel)
  return <div className="pdf-bar" role="toolbar" aria-label="PDF tools">
    <div className="pdf-start">
      <Icon icon={Menu} label="Pages and outline" active={open} action={() => s.show(open ? undefined : "Pages")} />
      {s.back && <Icon icon={ArrowLeft} label={`Back to page ${s.back}`} action={() => s.go(s.back!)} />}
      <span className="truncate font-medium" data-tip={s.path}>{stem(s.path)}</span>
    </div>
    <Controls s={s} />
    <div className="pdf-end">
      <Icon icon={Search} label="Find in PDF" action={() => s.search(!s.searching)} active={s.searching} />
      <Icon icon={SunMoon} label={auto ? "Show original colors" : "Follow Vaultite theme"} active={auto}
        action={() => s.change({ paper: auto ? "original" : "auto" })} />
      <More {...props} />
    </div>
  </div>
}
