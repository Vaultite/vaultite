import { useState } from "react"
import { Code2, Paintbrush, RotateCcw, SlidersHorizontal, X } from "lucide-react"
import { Button, cn, getStore, HeadingButton, notifyError, op, Segmented, Slider, Switch, useBusy } from "@vaultite"
import { settings } from "./state"
import { styleOf, useStylePreview } from "./stylestate"
import { adjust, controls, fonts, palettes, resetVisual } from "./visualstyle"

type Props = { host: string; hidden: boolean; close: () => void }
type Edit = { css: string; change: (css: string) => void }

export default function StyleEditor({ host, hidden, close }: Props) {
  const [original] = useState(() => styleOf(getStore()?.siteStyles ?? [], host))
  const site = original?.site ?? host
  const [css, setCss] = useState(original?.css ?? "")
  const [mode, setMode] = useState<"visual" | "css">("visual")
  const [preview, setPreview] = useState(true)
  const [busy, run] = useBusy()
  const off = settings.use().unstyled?.includes(site)
  const dirty = css !== (original?.css ?? "")
  useStylePreview(site, hidden || !preview || (!dirty && !off) ? null : css)
  const change = (value: string) => { setCss(value); setPreview(true) }
  const save = () => run(async () => {
    try {
      if (dirty) await op("web-viewer.style", { site, base: original?.css ?? "", ...(css.trim() ? { css } : { remove: true }) })
      if (off && css.trim()) await settings.set({ unstyled: settings.get().unstyled?.filter((s) => s !== site) })
      close()
    } catch (e) { notifyError(e, "Couldn't save the style") }
  })
  return (
    <aside aria-label="Site style" data-site-style data-keeps-keys
      className={cn("flex min-h-0 max-w-full shrink-0 flex-col border-l-[0.5px] border-border bg-card text-[13px] text-foreground @max-xl/site:h-[56%] @max-xl/site:w-full @max-xl/site:border-t",
        mode === "visual" ? "w-[324px]" : "w-[420px]")}>
      <header className="flex shrink-0 items-center gap-2.5 px-4 pt-4 pb-3">
        <Paintbrush className="size-5 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Site style</h2>
          <div className="truncate text-[12px] text-muted-foreground" data-tip-trunc>{site}</div>
        </div>
        <HeadingButton icon={X} label="Close without saving" disabled={busy} onClick={close} className="size-7" />
      </header>
      <Segmented label="Edit style" value={mode} onChange={setMode} className="mx-4 mb-1 shrink-0"
        options={[{ value: "visual", label: "Visual", icon: SlidersHorizontal }, { value: "css", label: "CSS", icon: Code2 }]} />
      <div inert={busy} className="flex min-h-0 flex-1 flex-col">
        {mode === "visual" ? <Visual css={css} change={change} /> : <Source css={css} change={change} />}
      </div>
      <footer className="flex shrink-0 items-center gap-1.5 border-t-[0.5px] border-border p-3">
        <Switch label="Live preview" on={preview} onChange={setPreview} />
        <span className="mr-auto text-muted-foreground">Preview</span>
        <Button look="quiet" disabled={busy} onClick={close}>Cancel</Button>
        <Button look="primary" disabled={!dirty && !off} busy={busy} onClick={save}>Save</Button>
      </footer>
    </aside>
  )
}

function Source({ css, change }: Edit) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-4">
      <textarea aria-label="Site CSS" className="min-h-0 flex-1 resize-none rounded-control border border-border bg-background p-3 font-mono text-[12px] leading-5 outline-none focus:border-primary"
        autoCapitalize="off" spellCheck={false} value={css} onChange={(e) => change(e.target.value)}
        placeholder={"body {\n  color: var(--vault-foreground);\n}"} />
      <p className="text-[12px] text-muted-foreground">Rules apply to this site and its subdomains. Use <code>var(--vault-background)</code> to follow your vault’s theme.</p>
    </div>
  )
}

const ranges = [
  { key: "size", label: "Text size", min: 12, max: 30, step: 1, initial: 16, unit: "px" },
  { key: "spacing", label: "Line height", min: 1, max: 2.4, step: 0.1, initial: 1.5, unit: "" },
  { key: "width", label: "Reading width", min: 360, max: 1040, step: 20, initial: 680, unit: "px" },
] as const

function Visual({ css, change }: Edit) {
  const values = controls(css)
  const set = (changes: typeof values) => change(adjust(css, changes))
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="font-semibold">Palette</h3>
        <button type="button" onClick={() => change(resetVisual(css))} disabled={!Object.keys(values).length}
          className="flex cursor-pointer items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground disabled:invisible">
          <RotateCcw className="size-3" /> Reset visual edits
        </button>
      </div>
      <Palettes values={values} set={set} />
      <div className="my-4 border-y-[0.5px] border-border py-4">
        <h3 className="mb-2.5 font-semibold">Typeface</h3>
        <div className="grid grid-cols-4 gap-1.5">
          {Object.entries(fonts).map(([label, font]) => (
            <button key={label} type="button" aria-label={label} {...tile((values.font ?? "") === font, "py-1.5")} onClick={() => set({ font })}>
              <span aria-hidden className="text-[20px] leading-6" style={{ fontFamily: font }}>Aa</span>{label}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-3">
        {ranges.map(({ key, label, initial, unit, ...range }) => {
          const value = values[key]
          const update = (v: number) => set({ [key]: v + unit })
          return (
            <div key={key}>
              <div className="flex h-6 items-center gap-1">
                <span className="mr-auto font-medium">{label}</span>
                {value && <HeadingButton icon={RotateCcw} label={`Reset ${label.toLowerCase()}`} onClick={() => set({ [key]: "" })} />}
                <span className="text-[12px] text-muted-foreground tabular-nums">{value ?? "Site"}</span>
              </div>
              <Slider label={label} {...range} className="w-full" value={value ? parseFloat(value) : initial} onInput={update} onChange={update} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

const tile = (on: boolean, extra: string) => ({
  "aria-pressed": on,
  className: cn("flex min-w-0 cursor-pointer flex-col items-center gap-0.5 rounded-control border text-[12px]",
    on ? "border-primary bg-primary/10 ring-1 ring-primary" : "border-border hover:border-primary/60", extra),
})
const colors = [["background", "Page"], ["text", "Text"], ["links", "Links"]] as const
type Values = ReturnType<typeof controls>
const local = (value: string) => value.replace("--vault-", "--")

function Palettes({ values, set }: { values: Values; set: (v: Values) => void }) {
  return (
    <>
      <div className="grid grid-cols-4 gap-1.5">
        {palettes.map(({ name, ...p }) => (
          <button key={name} type="button" {...tile(colors.every(([k]) => values[k] === p[k]), "gap-1 p-1 pb-1.5")} onClick={() => set(p)}>
            <span aria-hidden className="flex h-11 w-full flex-col items-center justify-center gap-1 rounded-chip"
              style={{ background: local(p.background), color: local(p.text) }}>
              <span className="font-serif text-[22px] leading-5">Aa</span>
              <span className="h-0.5 w-5 rounded-full" style={{ background: local(p.links) }} />
            </span>
            {name}
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {colors.map(([key, label]) => <Color key={key} label={label} value={values[key]} change={(v) => set({ [key]: v })} />)}
      </div>
    </>
  )
}

function Color({ label, value, change }: { label: string; value?: string; change: (v: string) => void }) {
  const hex = value?.startsWith("#") ? value : undefined
  return (
    <div className="min-w-0">
      <div className="flex h-6 items-center justify-between text-[12px] text-muted-foreground">
        {label}
        {value && <HeadingButton icon={X} label={`Reset ${label.toLowerCase()} color`} onClick={() => change("")} />}
      </div>
      <label className="relative flex h-8 cursor-pointer items-center gap-1.5 rounded-control border border-border px-1.5 text-[11px] focus-within:border-primary">
        <span className="size-4 shrink-0 rounded-full border border-foreground/20" style={{ background: value ? local(value) : undefined }} />
        {hex ?? (value ? "Vault" : "Site")}
        <input type="color" aria-label={`${label} color`} value={hex ?? "#808080"} onChange={(e) => change(e.target.value)}
          className="absolute inset-0 size-full cursor-pointer opacity-0" />
      </label>
    </div>
  )
}
