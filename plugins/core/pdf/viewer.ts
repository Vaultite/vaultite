import { AnnotationEditorType } from "pdfjs-dist"
import { EventBus, LinkTarget, PDFFindController, PDFLinkService, PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs"
import { onPinch } from "@vaultite"
import { load, type Doc } from "./engine"

export type Place = { n?: number; scale?: string; top?: number; left?: number; rotation?: number; layout?: string }
export type Book = { view: PDFViewer; doc: Doc; links: PDFLinkService; bus: EventBus; finder: Finder }
type Events = {
  ready: (b: Book) => void; failed: () => void; password: (respond: (value: string) => void) => void
  page: (n: number) => void; zoom: (z: number) => void; match: (s: string) => void
  moved: (pos: Place) => void; paint: (n: number) => void; remember: (n: number) => void
}

export function layout(view: PDFViewer, mode: string) {
  view.scrollMode = mode === "single" ? 3 : 0
  view.spreadMode = mode === "book" || mode === "rtl" ? 1 : 0
  view.viewer?.setAttribute("dir", mode === "rtl" ? "rtl" : "ltr")
}

class Finder extends PDFFindController {
  readonly snippets = new Map<number, string>()

  override match(query: string | string[], content: string, index: number) {
    const matches = super.match(query, content, index)
    const hit = matches?.[0]
    if (hit && this.snippets.size < 100) {
      this.snippets.set(index + 1, content.slice(Math.max(0, hit.index - 42), hit.index + hit.length + 72))
    }
    return matches
  }
}

function observe(view: PDFViewer, bus: EventBus, events: Events) {
  bus.on("pagechanging", ({ pageNumber }: { pageNumber: number }) => events.page(pageNumber))
  bus.on("scalechanging", ({ scale }: { scale: number }) => events.zoom(scale))
  bus.on("textlayerrendered", ({ pageNumber }: { pageNumber: number }) => events.paint(pageNumber))
  bus.on("pagerendered", ({ pageNumber }: { pageNumber: number }) => {
    const page = view.container.querySelector(`.page[data-page-number="${pageNumber}"]`)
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

export function mount(container: HTMLDivElement, url: string, pos: Place, events: Events) {
  const bus = new EventBus()
  const links = new PDFLinkService({ eventBus: bus, externalLinkTarget: LinkTarget.BLANK, ignoreDestinationZoom: true })
  const finder = new Finder({ linkService: links, eventBus: bus })
  const view = new PDFViewer({ container, eventBus: bus, linkService: links, findController: finder,
    annotationEditorMode: AnnotationEditorType.NONE, maxCanvasPixels: 6500000, enableDetailCanvas: true,
    imagesRightClickMinSize: 32, enableOptimizedPartialRendering: true, enableSelectionRendering: false })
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
      events.ready({ view, doc, links, bus, finder })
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
  const off = onPinch(container, { touches: true, first: true, zoom: (scaleFactor, p) => {
    if (active) view.updateScale({ scaleFactor, origin: [p.x, p.y], drawingDelay: 180 })
  } })
  return () => {
    live = false
    resize.disconnect()
    off()
    view.setDocument(null)
    close()
  }
}
