import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react"
import { moves } from "@vaultite"
import { type Face as FaceName, type Mood, MOOD_FACE } from "./gem"
import { bigScale, faceArt, HOP, HOP_FPS, hopArt, hopPose, SPIN, spinArt } from "./sprites"
import { type Sheet, sheetFrame, useSheet } from "./sheet"
import type { Agent } from "../live"
import { CELEBRATE_MS, celebrateAt, type Look, useLook, useMood } from "./look"

export function Pixels({ art, scale, fit }: { art: HTMLCanvasElement; scale: number; fit?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const dpr = devicePixelRatio || 1, shrunk = scale * dpr < 1, n = shrunk ? scale * dpr : Math.round(scale * dpr)
  const w = Math.round(art.width * n), h = Math.round(art.height * n)
  useLayoutEffect(() => {
    const x = ref.current?.getContext("2d")
    if (!x) return
    x.imageSmoothingEnabled = shrunk
    x.imageSmoothingQuality = "high"
    x.clearRect(0, 0, w, h)
    x.drawImage(art, 0, 0, w, h)
  }, [art, w, h, shrunk])
  return <canvas ref={ref} width={w} height={h} aria-hidden style={{ width: w / dpr, height: fit ? "auto" : h / dpr, maxWidth: fit ? "100%" : undefined, imageRendering: shrunk ? "auto" : "pixelated" }} />
}

const BLINK: [FaceName | null, number][] = [["half", 40], ["closed", 90], ["half", 40]]
function useBlink(on: boolean) {
  const [face, setFace] = useState<FaceName | null>(null)
  useEffect(() => {
    if (!on) return
    let t: ReturnType<typeof setTimeout>
    const step = (i: number) => {
      const [f, ms] = BLINK[i] ?? [null, 3000 + Math.random() * 3000]
      setFace(f)
      t = setTimeout(() => step(i < BLINK.length ? i + 1 : 0), ms)
    }
    t = setTimeout(() => step(BLINK.length), 0)
    return () => clearTimeout(t)
  }, [on])
  return on ? face : null
}

type At = { x: number; y: number }
const FAR = 320, TURN_MS = 700
function useTurn(x: number, y: number, on: boolean) {
  const [i, setI] = useState<number | null>(null), went = useRef({ x, y }), timer = useRef<ReturnType<typeof setInterval>>(undefined)
  useEffect(() => {
    const far = Math.hypot(x - went.current.x, y - went.current.y) > FAR
    went.current = { x, y }
    if (!far || !on || timer.current) return
    let n = 0
    timer.current = setInterval(() => {
      setI(n < SPIN ? n : null)
      if (++n > SPIN) { clearInterval(timer.current); timer.current = undefined }
    }, TURN_MS / SPIN)
  }, [x, y, on])
  useEffect(() => () => clearInterval(timer.current), [])
  return on ? i : null
}

function useFrames(count: number, on: boolean) {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (!on || count < 2) return
    const t = setInterval(() => setI((x) => x + 1), 1000 / 8)
    return () => clearInterval(t)
  }, [count, on])
  return on && count > 1 ? i : 0
}

const ownSheet = (look: Look) => (look.character === "own" && look.sprite ? look.sprite : null)
const drawnOf = (look: Look) => (look.character === "own" ? "vaulty" : look.character)

export function TagFace({ look, mood, to, hidden }: { look: Look; mood: Mood; to: At; hidden?: boolean }) {
  const sheet = useSheet(ownSheet(look)), motion = moves()
  const blink = useBlink(mood === "idle" && motion && !sheet)
  const turn = useTurn(to.x, to.y, look.turn && motion && !sheet)
  const frame = useFrames(sheet ? sheet.frames[mood] : 1, motion)
  const art = sheet ? sheetFrame(sheet, mood, frame) : turn !== null ? spinArt(drawnOf(look), turn) : faceArt(drawnOf(look), blink ?? MOOD_FACE[mood])
  return (
    <span data-companion-face={mood} className="relative -my-[3px] -ml-[5px] grid size-[22px] shrink-0 place-items-center" style={hidden ? { visibility: "hidden" } : undefined}>
      <Pixels art={art} scale={sheet ? Math.min(1, 20 / sheet.size) : 1} />
    </span>
  )
}

const GROW = 250
type Plan = { scale: number; side: number; start: number }
const planOf = (look: Look, sheet: Sheet | null): Plan => (sheet ? { scale: Math.max(1, Math.round(100 / sheet.size)), side: sheet.size, start: 20 / sheet.size }
  : { scale: bigScale(look.character), side: look.character === "layered" ? 36 : 72, start: bigScale(look.character) / 6 })
const frameOf = (look: Look, sheet: Sheet | null, f: number) => (sheet ? sheetFrame(sheet, "happy", Math.floor(f / 2.5)) : hopArt(drawnOf(look), f))

function paint(c: HTMLCanvasElement, art: HTMLCanvasElement, s: number, f: number, own: boolean) {
  const x = c.getContext("2d"), pose = own ? hopPose(f, "own") : null
  if (!x) return
  const w = art.width * s * (pose?.sx ?? 1), h = art.height * s * (pose?.sy ?? 1), lift = pose ? pose.ty * art.height * s * 0.6 : 0
  x.clearRect(0, 0, c.width, c.height)
  x.imageSmoothingEnabled = false
  x.drawImage(art, Math.round((c.width - w) / 2), Math.round((c.height + art.height * s) / 2 - h - lift), Math.round(w), Math.round(h))
}

export function Celebrate({ look, flag, to }: { look: Look; flag: RefObject<HTMLElement | null>; to: At }) {
  const ref = useRef<HTMLCanvasElement>(null), sheet = useSheet(ownSheet(look)), plan = planOf(look, sheet), box = plan.side * plan.scale
  const goal = useRef(to), lookNow = useRef(look)
  useLayoutEffect(() => { goal.current = to; lookNow.current = look })
  useEffect(() => {
    const c = ref.current, dpr = devicePixelRatio || 1, f0 = flag.current
    if (!c) return
    const from = { x: (f0?.offsetLeft ?? 13) + 6, y: (f0?.offsetTop ?? 18) + 10 }
    let raf = 0
    const t0 = performance.now()
    const draw = (now: number) => {
      const t = now - t0, out = Math.max(0, t - (CELEBRATE_MS - GROW)) / GROW, k = (1 - (1 - Math.min(1, t / GROW)) ** 3) * (1 - out)
      const f = Math.min(HOP - 1, Math.floor((Math.max(0, t - GROW) / 1000) * HOP_FPS)), to = goal.current
      c.style.translate = `${from.x + (to.x - from.x) * k - box / 2}px ${from.y + (to.y - from.y) * k - box / 2}px`
      paint(c, frameOf(lookNow.current, sheet, f), (plan.start + (plan.scale - plan.start) * k) * dpr, f, !!sheet)
      if (t < CELEBRATE_MS) raf = requestAnimationFrame(draw)
      else c.style.visibility = "hidden"
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [sheet, box, plan.scale, plan.start, flag])
  const px = Math.round(box * (devicePixelRatio || 1))
  return <canvas ref={ref} width={px} height={px} data-companion-celebrate aria-hidden className="pointer-events-none absolute top-0 left-0" style={{ width: box, height: box, imageRendering: "pixelated" }} />
}

export function AgentFace({ a, to }: { a: Agent; to: At }) {
  const look = useLook(), { mood, celebrating } = useMood(a, look, moves())
  return <TagFace look={look} mood={mood} to={to} hidden={celebrating} />
}

export function AgentCelebrate({ a, flag, at }: { a: Agent; flag: RefObject<HTMLElement | null>; at: At }) {
  const look = useLook()
  return useMood(a, look, moves()).celebrating ? <Celebrate look={look} flag={flag} to={celebrateAt(at)} /> : null
}

export function LogFace({ a, scale = 1 }: { a: Agent; scale?: number }) {
  const look = useLook(), motion = moves(), { mood } = useMood(a, look, motion)
  const sheet = useSheet(ownSheet(look)), blink = useBlink(mood === "idle" && motion && !sheet)
  const art = sheet ? sheetFrame(sheet, mood, 0) : faceArt(drawnOf(look), blink ?? MOOD_FACE[mood])
  return <span data-log-face={mood} className="grid shrink-0 place-items-center"><Pixels art={art} scale={(sheet ? 18 / sheet.size : 1) * scale} /></span>
}
