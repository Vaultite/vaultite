import { useEffect, useId, useMemo, useState, type CSSProperties } from "react"
import { onLook } from "@vaultite"

export type Look = { paper?: "auto" | "original" }
const color = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

function rgb(value: string) {
  const ctx = document.createElement("canvas").getContext("2d")!
  ctx.fillStyle = value
  ctx.fillRect(0, 0, 1, 1)
  return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255)
}

function matrix(a: number[], b: number[]) {
  const weights = [0.2126, 0.7152, 0.0722]
  const k = Math.abs(a.reduce((s, v, i) => s + weights[i] * (v - b[i]), 0))
  return [...weights.flatMap((_, i) => [...weights.map((w, j) =>
    w * (a[i] - b[i]) + k * (Number(i === j) - w)), 0, b[i]]), 0, 0, 0, 1, 0].join(" ")
}

export function usePaper(look: Look) {
  const id = "pdf" + useId().replace(/\W/g, "")
  const [, refresh] = useState(0)
  useEffect(() => onLook(() => refresh((x) => x + 1)), [])
  const mode = look.paper === "original" ? "original" : "auto"
  const enabled = mode === "auto" && document.documentElement.classList.contains("dark")
  const paper = enabled ? color("--card") : "", ink = color("--foreground")
  const palette = useMemo(() => {
    if (!paper) return
    const background = rgb(paper)
    return { values: matrix(background, rgb(ink)), dark: background[1] < .48 }
  }, [paper, ink])
  const filter = paper ? `url(#${id})` : "none"
  const style: CSSProperties & Record<string, string> = { "--paper-filter": filter, "--paper": paper || "white" }
  const svg = paper && <svg width="0" height="0" className="absolute" aria-hidden="true"><defs>
    <filter id={id} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
      <feColorMatrix type="matrix" values={palette?.values} />
    </filter>
  </defs></svg>
  return { style, svg, mode, dark: palette?.dark ?? false }
}
