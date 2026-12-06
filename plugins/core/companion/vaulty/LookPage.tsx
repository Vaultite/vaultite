import { type ReactNode, useRef } from "react"
import { Check, Upload } from "lucide-react"
import { cn, Group, notifyError, saveAttachments, Section, SettingRow, Switch, usePluginSettings, type Store } from "@vaultite"
import { Arrow } from "../Cursor"
import { getState } from "../live"
import type { Mood } from "./gem"
import { type Character, type Look, type LookKey, useLook } from "./look"
import { bigArt, bigScale, CHARACTERS, thumbArt, trimmed } from "./sprites"
import { sheetFrame, useSheet } from "./sheet"
import { Pixels, TagFace } from "./Face"

const HERE = { x: 0, y: 0 }
const MOODS: Mood[] = ["idle", "thinking", "happy", "oops"]
const SHEETS = ".vaultite/plugins/companion"
type Put = (changes: Partial<Record<LookKey, string | boolean | null>>) => void

function Card({ on, pick, preview, name, sub, children, dashed, ...rest }: { on: boolean; pick: () => void; preview: ReactNode; name: string; sub: string; children?: ReactNode; dashed?: boolean } & Record<`data-${string}`, string>) {
  return (
    <div className="flex min-w-0 flex-col" {...rest}>
      <button type="button" role="radio" aria-checked={on} aria-label={name} onClick={pick}
        className={cn("relative grid h-[150px] cursor-pointer place-items-center overflow-hidden rounded-card", dashed ? "border-[1.5px] border-dashed border-foreground/25" : "border bg-background",
          on && "outline-2 outline-offset-2 outline-primary")} style={dashed ? undefined : { borderColor: "color-mix(in oklab, var(--foreground) 8%, transparent)" }}>
        {preview}
      </button>
      <div className="mx-0.5 mt-2 flex items-center gap-1.5 text-[14px] font-semibold">{name}{on && <Check className="size-3.5" strokeWidth={2.5} aria-hidden />}</div>
      <div className="mx-0.5 mb-2 text-[12px] leading-[16px] text-muted-foreground">{sub}</div>
      {children}
    </div>
  )
}

function Moods({ ch }: { ch: Exclude<Character, "own"> }) {
  return (
    <div className="flex gap-1.5">
      {MOODS.map((m) => (
        <div key={m} className="flex min-w-0 flex-1 flex-col items-center gap-0.5 text-[11px] text-muted-foreground" data-companion-mood={m}>
          <span className="grid h-11 w-full place-items-center overflow-hidden rounded-[6px] bg-background px-0.5"><Pixels art={thumbArt(ch, m)} scale={1.5} fit /></span>{m}
        </div>
      ))}
    </div>
  )
}

function Own({ look, put, store }: { look: Look; put: Put; store: Store }) {
  const file = useRef<HTMLInputElement>(null), sheet = useSheet(look.sprite || null)
  const choose = async (f: File | undefined) => {
    if (!f) return
    try { const [path] = await saveAttachments(store, "", [f], SHEETS); put({ character: "own", sprite: path }) } catch (e) { notifyError(e, "Couldn't add the sprite sheet") }
  }
  const button = <span className="inline-flex items-center gap-1.5 rounded-control bg-foreground/[0.08] px-3 py-1 text-[12.5px] font-medium text-foreground"><Upload className="size-3.5" aria-hidden />{sheet ? "Change PNG…" : "Choose PNG…"}</span>
  const preview = sheet ? <div className="flex flex-col items-center gap-2"><Pixels art={trimmed(sheetFrame(sheet, "idle", 0))} scale={Math.max(1, Math.round(72 / sheet.size))} />{button}</div> : (
    <div className="flex flex-col items-center gap-2 text-[13px] text-muted-foreground">
      <span className="grid grid-cols-4 gap-[3px]" aria-hidden>{Array.from({ length: 16 }, (_, i) => <i key={i} className="size-3 rounded-[3px] border border-dashed border-foreground/30" />)}</span>
      Bring your own sprite sheet{button}
    </div>
  )
  return (
    <Card on={look.character === "own"} dashed={!sheet} name="Your own" sub="4 rows: idle, thinking, happy, oops. Kept crisp at any size." preview={preview} data-companion-character="own" data-setting="sprite"
      pick={() => (sheet && look.character !== "own" ? put({ character: "own" }) : file.current?.click())}>
      <input ref={file} type="file" accept="image/png" className="hidden" onChange={(e) => void choose(e.target.files?.[0])} data-companion-sprite-input="" />
    </Card>
  )
}

function Tag({ tint, name, face }: { tint: string; name: string; face: ReactNode }) {
  return (
    <span className="flex items-center gap-1 rounded-full px-2 py-[2px] text-[11.5px] font-semibold whitespace-nowrap text-white shadow-sm" style={{ background: tint }}>
      {face}{name}<span className="font-medium opacity-85">reading</span>
      <span className="inline-flex gap-[2px]" aria-hidden>{[0, 1, 2].map((i) => <i key={i} className="size-[3px] rounded-full bg-current opacity-70" />)}</span>
    </span>
  )
}

function CursorCard({ look, put, face }: { look: Look; put: Put; face: boolean }) {
  const s = getState(), tint = `var(--${s.agents.find((a) => a.name === s.name)?.tint ?? "orange"})`
  return (
    <Card on={look.face === face} pick={() => put({ cursor: face ? null : "arrow" })} name={face ? "Arrow + face" : "Arrow"} sub={face ? "Recommended" : "Exact, no character"} data-companion-cursor={face ? "face" : "arrow"}
      preview={<div className="relative h-[60px] w-[200px]"><Arrow tint={tint} style={{ left: 40 }} className="absolute top-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]" />
        <span className="absolute top-[18px]" style={{ left: 53 }}><Tag tint={tint} name={s.name} face={face ? <TagFace look={look} mood="thinking" to={HERE} /> : null} /></span></div>} />
  )
}

const MOMENTS: [keyof Pick<Look, "celebrate" | "mood" | "turn">, string, string][] = [
  ["celebrate", "Celebrate when a task is done", "The tag's face grows into the full character and hops for a second"],
  ["mood", "Show its mood in the name tag", "Thinking, oops on an error, happy when done"],
  ["turn", "Turn in 3D when it moves far", "Its face spins as it goes"],
]

const DEFAULTS: Partial<Record<LookKey, string | boolean>> = { character: "vaulty", celebrate: true, mood: true, turn: false }

export default function LookPage({ store }: { store: Store }) {
  const [, set] = usePluginSettings("companion"), look = useLook()
  const put: Put = (c) => void set(c).catch((e) => notifyError(e, "Couldn't save it"))
  const choose = (k: LookKey, v: string | boolean) => put({ [k]: v === DEFAULTS[k] ? null : v })
  return (
    <div className="@container flex flex-col gap-6" data-companion-look="">
      <Section title="Character">
        <div role="radiogroup" aria-label="Character" data-setting="character" className="grid grid-cols-1 gap-4 rounded-card bg-foreground/[0.04] p-4 @lg:grid-cols-2 @2xl:grid-cols-3">
          {CHARACTERS.map((c) => {
            const ch = c.id === "own" ? "vaulty" : c.id
            return (
              <Card key={c.id} on={look.character === c.id} pick={() => choose("character", c.id)} name={c.name} sub={c.sub} data-companion-character={c.id}
                preview={<Pixels art={trimmed(bigArt(ch))} scale={bigScale(ch)} />}><Moods ch={ch} /></Card>
            )
          })}
          <Own look={look} put={put} store={store} />
        </div>
      </Section>
      <Section title="Cursor">
        <div role="radiogroup" aria-label="Cursor" data-setting="cursor" className="grid grid-cols-1 gap-4 rounded-card bg-foreground/[0.04] p-4 @lg:grid-cols-2">
          <CursorCard look={look} put={put} face={false} />
          <CursorCard look={look} put={put} face />
        </div>
      </Section>
      <Section title="Moments">
        <Group>
          {MOMENTS.map(([k, label, sub]) => (
            <SettingRow key={k} label={label} sub={sub} data-setting={k} className={cn(!look.face && "opacity-50")}>
              <Switch on={look[k]} onChange={(v) => choose(k, v)} label={label} />
            </SettingRow>
          ))}
        </Group>
      </Section>
    </div>
  )
}
