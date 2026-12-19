// plugins/core/pdf — node web/qa/pdf.mjs <base url> <vault path>
import { readFileSync, writeFileSync } from "node:fs"
import { PDFDocument } from "pdf-lib"
import { qa, until } from "./lib/qa.mjs"

const { args: [base, vault], browser, check, watch, done } = await qa(import.meta.url)
const name = "Qa pilot.pdf", path = vault + "/" + name
const source = await PDFDocument.create()
for (let n = 1; n <= 16; n++) source.addPage([612, 792]).drawText(`West Point, page ${n}`, { x: 60, y: 660 })
const bytes = await source.save()
writeFileSync(path, bytes)
await until(async () => (await (await fetch(base + "api/files")).json()).others.some((f) => f.path === name), 15000)

async function open(width) {
  const phone = width < 600
  const page = await browser.newPage({ viewport: { width, height: 850 }, hasTouch: phone, isMobile: phone })
  watch(page, { label: String(width) })
  await page.goto(base + (phone ? "#view/files/file/" : "#file/") + encodeURIComponent(name))
  const pdf = page.locator("[data-pdf]").first()
  await pdf.locator(".page:has(.pdf-overlay) .canvasWrapper canvas").first().waitFor()
  const button = (label) => pdf.getByRole("button", { name: label, exact: true })
  const click = (label) => button(label).click()
  check(`toolbar fits at ${width}`, await pdf.locator(".pdf-bar").evaluate((el) => el.scrollWidth <= el.clientWidth))
  return { page, pdf, click, button }
}

const { page, pdf, click, button } = await open(1440)
const field = async (label, value) => {
  const input = pdf.getByLabel(label, { exact: true })
  await input.fill(value)
  await input.press("Enter")
}
await field("Page number", "14")
await click("Pages and outline")
check("thumbnails follow a page beyond the first ten", await until(() => pdf.locator(".pdf-pages [aria-current=true]").innerText().then((s) => s === "14")))
await click("Document outline")
await click("Notes and bookmarks")
await click("Close panel")
await field("Page number", "1")
await click("Show original colors")
check("original colors without a panel", await pdf.getAttribute("data-paper") === "original" && !await pdf.locator(".pdf-panel").count())
await click("Follow Vaultite theme")
await click("Fit width")
await click("Fit page")
check("fit leaves the sidebar closed", !await pdf.locator(".pdf-panel").count())
await field("Zoom percentage", "125")
const first = pdf.locator('.page[data-page-number="1"]')
await first.locator(".canvasWrapper canvas").first().waitFor()
await click("Zoom in")
check("zoom repaints the page at the new resolution", await until(() => first.evaluate((el) => {
  const canvas = el.querySelector(".canvasWrapper canvas")
  return canvas?.width > 1020 && !el.classList.contains("loading")
})))
check("continuous zoom keeps the painted page visible without a spinner", await first.evaluate(async (el) => {
  const box = el.getBoundingClientRect()
  for (let i = 0; i < 18; i++) {
    el.dispatchEvent(new WheelEvent("wheel", { ctrlKey: true, clientX: box.left + 200, clientY: box.top + 170,
      deltaY: i < 9 ? -2 : 2, bubbles: true, cancelable: true }))
    await new Promise(requestAnimationFrame)
    if (!el.querySelector(".canvasWrapper canvas")?.width) return false
    if (el.classList.contains("loadingIcon") && getComputedStyle(el, "::after").display !== "none") return false
  }
  return true
}))
check("zoom finishes with a fresh page", await until(() => first.evaluate((el) =>
  !el.querySelector(".pdf-fallback") && Math.abs(el.querySelector(".canvasWrapper canvas")?.width - el.clientWidth * devicePixelRatio) < 5)))
await click("Find in PDF")
await pdf.locator("[data-pdf-find]").fill("West")
check("floating search finds text without a sidebar", await until(() => pdf.locator(".pdf-find").innerText().then((s) => s.includes("/ 16"))) &&
  !await pdf.locator(".pdf-panel").count())
await click("Close search")
await click("More PDF actions")
await page.getByRole("menuitem", { name: "Focus mode" }).click()
await button("Exit focus").waitFor()
await page.keyboard.press("Escape")
await button("Annotate").waitFor()
await click("Annotate")
await first.locator(".annotationEditorLayer.inkEditing").waitFor()
check("annotation controls on the right", await pdf.evaluate((el) =>
  el.querySelector(".pdf-annotate").getBoundingClientRect().left >= el.querySelector(".pdf-scroll").getBoundingClientRect().right - 1))
async function draw(offset = 0) {
  const { x, y } = await pdf.locator(".pdf-scroll").boundingBox()
  await page.mouse.move(x + 230, y + 240 + offset)
  await page.mouse.down()
  await page.mouse.move(x + 320, y + 265 + offset, { steps: 10 })
  await page.mouse.up()
}
await draw()
await click("Undo")
await click("Redo")
await click("Eraser")
await first.locator(".inkEditor").first().click()
check("eraser removes the drawing", await until(async () => !(await first.locator(".inkEditor").count())))
await click("Undo")
await click("Highlighter")
await first.locator(".annotationEditorLayer.highlightEditing").waitFor()
await draw(94)
await first.locator(".highlightEditor").first().waitFor()
await click("Close annotations")
await click("Annotate")
check("remembers the highlighter", await button("Highlighter").getAttribute("aria-pressed") === "true")
const saved = page.waitForEvent("download")
await click("Save edited copy")
const copy = await PDFDocument.load(readFileSync(await (await saved).path()))
check("copy contains both annotations and leaves the source untouched", copy.getPage(0).node.Annots()?.size() === 2 && readFileSync(path).equals(bytes))
await page.close()
for (const width of [390, 320]) {
  const phone = await open(width)
  await phone.click("Annotate")
  await phone.click("Pen")
  await phone.click("Close annotations")
  await phone.page.close()
}
await done()
