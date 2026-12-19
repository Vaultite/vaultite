import type { AnnotationEditorUIManager } from "pdfjs-dist/types/src/display/editor/tools"
import { AnnotationEditorType } from "pdfjs-dist"
import { EventBus, LinkTarget, PDFFindController, PDFLinkService, PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs"
import { onPinch } from "@vaultite"
import { load, type Doc } from "./engine"

export const colors = { Graphite: "#27272a", Blue: "#2563eb", Red: "#e23e43", Green: "#16a66b", Yellow: "#ffda33", Purple: "#9954da" }
export type Place = { n?: number; scale?: string; top?: number; left?: number; rotation?: number; layout?: string }
export type Book = { view: PDFViewer; doc: Doc; links: PDFLinkService; bus: EventBus; editor?: AnnotationEditorUIManager }
type Events = {
  ready: (b: Book) => void; failed: () => void; password: (respond: (value: string) => void) => void
  page: (n: number) => void; zoom: (z: number) => void; match: (s: string) => void
  moved: (pos: Place) => void; paint: (n: number) => void; remember: (n: number) => void
}

export function editMode(book: Book, mode: number) {
  if (book.view.pdfDocument) book.view.annotationEditorMode = { mode }
}

export function rotate(book: Book) {
  book.view.pagesRotation = (book.view.pagesRotation + 90) % 360
}

export function layout(view: PDFViewer, mode: string) {
  view.scrollMode = mode === "single" ? 3 : 0
  view.spreadMode = mode === "book" || mode === "rtl" ? 1 : 0
  view.viewer?.setAttribute("dir", mode === "rtl" ? "rtl" : "ltr")
}

function observe(view: PDFViewer, bus: EventBus, events: Events) {
  bus.on("pagechanging", ({ pageNumber }: { pageNumber: number }) => events.page(pageNumber))
  bus.on("scalechanging", ({ scale }: { scale: number }) => events.zoom(scale))
  bus.on("textlayerrendered", ({ pageNumber }: { pageNumber: number }) => events.paint(pageNumber))
  bus.on("pagerendered", ({ pageNumber, cssTransform, isDetailView }: { pageNumber: number; cssTransform: boolean; isDetailView: boolean }) => {
    const page = view.container.querySelector(`.page[data-page-number="${pageNumber}"]`)
    if (!cssTransform && !isDetailView) page?.querySelector(".pdf-fallback")?.remove()
    if (page && !page.querySelector(".pdf-overlay")) {
      const host = document.createElement("div")
      host.className = "pdf-overlay"
      page.append(host)
    }
    events.paint(pageNumber)
  })
  bus.on("updatefindmatchescount", ({ matchesCount }: { matchesCount: { current: number; total: number } }) =>
    events.match(`${matchesCount.current} / ${matchesCount.total}`))
  bus.on("updatefindcontrolstate", ({ state }: { state: number }) => { if (state === 1) events.match("No matches") })
  bus.on("updateviewarea", ({ location }: { location: { pageNumber: number; top: number; left: number } }) =>
    events.moved({ n: location.pageNumber, top: location.top, left: location.left, scale: view.currentScaleValue, rotation: view.pagesRotation }))
}

function restore(view: PDFViewer, pos: Place) {
  layout(view, pos.layout || "continuous")
  if (pos.rotation) view.pagesRotation = pos.rotation
  view.currentScaleValue = pos.scale || "auto"
  const pageNumber = Math.min(pos.n || 1, view.pagesCount)
  if (pos.top === undefined) view.currentPageNumber = pageNumber
  else view.scrollPageIntoView({ pageNumber, destArray: [null, { name: "XYZ" }, pos.left, pos.top, null] })
}

export function zoom(view: PDFViewer, options: Parameters<PDFViewer["updateScale"]>[0]) {
  for (const canvas of view.container.querySelectorAll<HTMLCanvasElement>('.page.loadingIcon .canvasWrapper > canvas[role="presentation"]:not(.detailView)')) {
    if (!canvas.width || canvas.parentElement?.querySelector(".pdf-fallback")) continue
    const copy = document.createElement("canvas")
    const scale = Math.min(1, Math.sqrt(6000000 / (canvas.width * canvas.height)))
    copy.width = Math.round(canvas.width * scale)
    copy.height = Math.round(canvas.height * scale)
    copy.className = "pdf-fallback"
    copy.setAttribute("aria-hidden", "true")
    copy.getContext("2d")?.drawImage(canvas, 0, 0, copy.width, copy.height)
    canvas.before(copy)
  }
  view.updateScale(options)
}

function pinch(view: PDFViewer) {
  let frame = 0, factor = 1, last = 0
  const off = onPinch(view.container, { touches: true, first: true, zoom: (by, point) => {
    factor *= by
    if (frame) return
    frame = requestAnimationFrame((now) => {
      frame = 0
      const refresh = now - last >= 110
      if (refresh) last = now
      zoom(view, { scaleFactor: factor, origin: [point.x, point.y], drawingDelay: refresh ? -1 : 36 })
      factor = 1
    })
  } })
  return () => { off(); cancelAnimationFrame(frame) }
}

export function mount(container: HTMLDivElement, url: string, pos: Place, events: Events) {
  const bus = new EventBus()
  const links = new PDFLinkService({ eventBus: bus, externalLinkTarget: LinkTarget.BLANK, ignoreDestinationZoom: true })
  const finder = new PDFFindController({ linkService: links, eventBus: bus })
  const view = new PDFViewer({ container, eventBus: bus, linkService: links, findController: finder,
    annotationEditorHighlightColors: Object.entries(colors).map(([key, value]) => key.toLowerCase() + "=" + value).join(","),
    annotationEditorMode: AnnotationEditorType.NONE, maxCanvasPixels: container.clientWidth < 660 ? 6500000 : 12000000, enableDetailCanvas: true,
    imagesRightClickMinSize: 32, enableOptimizedPartialRendering: true, enableSelectionRendering: false })
  let editor: AnnotationEditorUIManager | undefined
  bus.on("annotationeditoruimanager", (e: { uiManager: AnnotationEditorUIManager }) => { editor = e.uiManager })
  links.setViewer(view)
  const jump = links.goToDestination.bind(links)
  links.goToDestination = (dest) => { events.remember(view.currentPageNumber); return jump(dest) }
  observe(view, bus, events)
  const { task, close } = load(url)
  let live = true, active = false
  task.onPassword = (respond: (s: string) => void) => events.password(respond)
  task.promise.then((doc) => {
    if (!live) return
    bus.on("pagesinit", () => {
      if (!live) return
      restore(view, pos)
      active = true
      events.ready({ view, doc, links, bus, editor })
    })
    links.setDocument(doc)
    view.setDocument(doc)
    void doc.getPageLabels().then((labels) => { if (live && labels) view.setPageLabels(labels) })
  }).catch(() => { if (live) events.failed() })
  const resize = new ResizeObserver(() => {
    const preset = view.currentScaleValue
    if (active && container.clientWidth && !Number(preset)) view.currentScaleValue = preset
  })
  resize.observe(container)
  const off = pinch(view)
  return () => {
    live = false
    resize.disconnect()
    off()
    view.setDocument(null)
    close()
  }
}
