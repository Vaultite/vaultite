import { type RefObject, useEffect } from "react"
import { onLook } from "@vaultite"
import { engine } from "./engine"

type Shade = { color: string; alpha: number; ms: number }

function hexOf(css: string) {
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
  if (!ctx || !css) return ""
  ctx.fillStyle = css
  ctx.fillRect(0, 0, 1, 1)
  return `#${Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3), (x) => x.toString(16).padStart(2, "0")).join("")}`
}

function shadeOf(el: HTMLElement): Shade | null {
  const alpha = Number.parseFloat(getComputedStyle(el).getPropertyValue("--pane-fade")) || 0
  const body = el.closest("[data-pane-body]")
  if (alpha <= 0 || !body) return null
  const color = hexOf(getComputedStyle(body, "::after").backgroundColor)
  const ms = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--motion-fast")) || 0
  return color ? { color, alpha, ms } : null
}

export function usePageShade(id: number, box: RefObject<HTMLElement | null>, off: boolean) {
  useEffect(() => {
    const el = box.current
    if (!id || !el) return
    let told = ""
    const tell = () => {
      const shade = off ? null : shadeOf(el), key = JSON.stringify(shade)
      if (key === told) return
      told = key
      void engine("shade:set", id, shade).catch(() => {})
    }
    tell()
    const mo = new MutationObserver(tell)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-dim-panes", "data-animation"] })
    const frame = el.closest("section[data-pane-frame]")
    if (frame) mo.observe(frame, { attributes: true, attributeFilter: ["data-focused", "inert"] })
    const unlook = onLook(tell)
    return () => {
      mo.disconnect()
      unlook()
      if (told !== "null") void engine("shade:set", id, null).catch(() => {})
    }
  }, [id, box, off])
}
