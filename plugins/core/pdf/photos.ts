import type { Look } from "./Paper"
import type { Book } from "./viewer"

function alreadyDark(canvas: HTMLCanvasElement) {
  const small = document.createElement("canvas")
  small.width = small.height = 8
  const ctx = small.getContext("2d")!
  ctx.drawImage(canvas, 0, 0, 8, 8)
  const pixels = ctx.getImageData(0, 0, 8, 8).data
  let count = 0
  for (let i = 1; i < pixels.length; i += 4) if (pixels[i] < 105) count++
  return count > 48
}

function images(box: HTMLElement, canvas: HTMLCanvasElement, dim = false) {
  let budget = 2000000
  for (const img of box.querySelectorAll<HTMLElement>(".textLayerImagePlaceholder")) {
    const x = parseFloat(img.style.left), y = parseFloat(img.style.top)
    const w = parseFloat(img.style.width), h = parseFloat(img.style.height)
    if (w * h > 7900 || !img.style.transform.startsWith("matrix(1, 0, 0, 1,")) continue
    const copy = document.createElement("canvas")
    copy.width = w * canvas.width / 100
    copy.height = h * canvas.height / 100
    budget -= copy.width * copy.height
    if (budget < 0) return
    copy.className = "pdf-photo"
    copy.style.cssText = `position:absolute;pointer-events:none;left:${x}%;top:${y}%;width:${w}%;height:${h}%;filter:brightness(${dim ? .72 : 1});`
    copy.getContext("2d")?.drawImage(canvas, -x * canvas.width / 100, -y * canvas.height / 100)
    box.querySelector(".canvasWrapper")?.after(copy)
  }
}

export function preserve(book: Book, dark: boolean, look: Look) {
  for (const div of book.view.container.querySelectorAll<HTMLElement>(".page[data-loaded]")) {
    const canvas = div.querySelector<HTMLCanvasElement>(".canvasWrapper canvas")
    if (!canvas?.width) continue
    const key = [dark, look.photos, look.dim, !!div.querySelector(".textLayerImagePlaceholder")].join()
    if (canvas.dataset.scheme === key) continue
    canvas.dataset.scheme = key
    div.querySelectorAll(".pdf-photo").forEach((el) => el.remove())
    const skip = dark && alreadyDark(canvas)
    div.classList.toggle("pdf-original", skip)
    if (!skip && dark && look.photos !== false) images(div, canvas, look.dim)
  }
}
