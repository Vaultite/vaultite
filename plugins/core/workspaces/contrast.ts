import { rawUrl } from "@vaultite"

const linear = (v: number) => v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4
const luminance = (pixels: Uint8ClampedArray, i: number) =>
  0.2126 * linear(pixels[i]) + 0.7152 * linear(pixels[i + 1]) + 0.0722 * linear(pixels[i + 2])

export async function contrast(path: string, ended: AbortSignal) {
  const img = new Image()
  img.src = rawUrl(path)
  ended.addEventListener("abort", () => { img.src = "" }, { once: true })
  await img.decode()
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 32
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--sidebar").trim()
  ctx.fillRect(0, 0, 32, 32)
  const bg = luminance(ctx.getImageData(0, 0, 1, 1).data, 0)
  ctx.drawImage(img, 0, 0, 32, 32)
  const pixels = ctx.getImageData(0, 0, 32, 32).data
  let visible = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const fg = luminance(pixels, i)
    if ((Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05) >= 3) visible++
  }
  if (visible >= 12) return "visible"
  ctx.clearRect(0, 0, 32, 32)
  ctx.drawImage(img, 0, 0, 32, 32)
  if (!ctx.getImageData(0, 0, 32, 32).data.some((v, i) => i % 4 === 3 && v)) return "transparent"
  return bg < 0.18 ? "dark" : "light"
}
