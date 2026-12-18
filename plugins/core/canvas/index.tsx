import { lazy, Suspense, type ReactNode } from "react"
import { Eraser, Highlighter, LayoutDashboard, MousePointer2, PenLine, Scan, ZoomIn, ZoomOut } from "lucide-react"
import { besideActive, definePlugin, freeName, getStore, openNew, plural, post, reload, type FileFormat } from "@vaultite"
import { cardCount } from "./count"
import { focusedBoard, panStep } from "./keys"

const Board = lazy(() => import("./Board"))

const EMPTY = JSON.stringify({ nodes: [], edges: [] }, null, "\t") + "\n"

const whereNew = () => besideActive("")

async function newCanvas(folder = whereNew()) {
  const s = getStore()
  const name = s ? freeName(s.files, folder, "Canvas", ".canvas") : "Canvas"
  const f = await post<{ path: string }>("file", { path: `${folder ? `${folder}/` : ""}${name}.canvas`, text: EMPTY, unique: true })
  await reload()
  return f.path
}

const box = (node: ReactNode) => <Suspense fallback={<div className="absolute inset-0" aria-busy />}>{node}</Suspense>

const format: FileFormat = {
  exts: ["canvas"], icon: LayoutDashboard, tint: "var(--teal)", json: true, layout: "pane", staysDrawn: true,
  status: (text) => { try { return plural(cardCount(text), "card") } catch { return null } },
  render: (ctx) => box(<Board {...ctx} />),
  embed: (ctx) => box(<Board {...ctx} editable={false} place="embed" />),
}

const SAMPLE = JSON.stringify({
  nodes: [
    { id: "g", type: "group", label: "Lighthouse", x: -40, y: -60, width: 620, height: 260, color: "5" },
    { id: "a", type: "text", text: "## Launch plan\nShip the beta to **Alice Park** and **Bob Lee**.", x: 0, y: 0, width: 240, height: 120, color: "4" },
    { id: "b", type: "text", text: "Collect feedback", x: 320, y: 30, width: 200, height: 60 },
    { id: "c", type: "link", url: "https://example.com", x: 320, y: 260, width: 240, height: 100 },
  ],
  edges: [{ id: "e1", fromNode: "a", fromSide: "right", toNode: "b", toSide: "left", label: "then" }, { id: "e2", fromNode: "b", fromSide: "bottom", toNode: "c", toSide: "top", color: "2" }],
})

export default definePlugin({
  formats: { canvas: format },
  newFiles: [{ label: "New canvas", icon: LayoutDashboard, make: newCanvas }],
  commands: [
    { id: "canvas:new", name: "New canvas", run: () => newCanvas().then((p) => openNew(p)) },
    ...([["left", "ArrowLeft", -1, 0], ["right", "ArrowRight", 1, 0], ["up", "ArrowUp", 0, -1], ["down", "ArrowDown", 0, 1]] as const).map(([dir, key, x, y]) => ({
      id: `canvas:pan-${dir}`, name: `Pan the canvas ${dir}`, keys: [key],
      when: () => { const b = focusedBoard(); return !!b && !b.selected() }, run: () => { const b = focusedBoard(); if (b) b.pan(x * panStep(b), y * panStep(b)) },
    })),
    ...([["select", "Select on the canvas", "V", null, MousePointer2], ["pen", "Draw on the canvas", "P", "pen", PenLine],
      ["highlighter", "Highlight on the canvas", "H", "highlighter", Highlighter], ["eraser", "Erase on the canvas", "E", "eraser", Eraser]] as const).map(([id, name, key, tool, icon]) => ({
      id: `canvas:${id}`, name, keys: [key], icon, when: () => !!focusedBoard()?.draw, run: () => focusedBoard()?.draw?.(tool),
    })),
    { id: "canvas:zoom-in", name: "Zoom in on the canvas", keys: ["Shift+=", "="], when: () => !!focusedBoard(), run: () => focusedBoard()?.zoom(1.25), icon: ZoomIn },
    { id: "canvas:zoom-out", name: "Zoom out of the canvas", keys: ["-"], when: () => !!focusedBoard(), run: () => focusedBoard()?.zoom(0.8), icon: ZoomOut },
    { id: "canvas:fit", name: "Zoom the canvas to fit", keys: ["Shift+1"], when: () => !!focusedBoard(), run: () => focusedBoard()?.fit(), icon: Scan },
    { id: "canvas:fit-selection", name: "Zoom the canvas to the selection", keys: ["Shift+2"], when: () => !!focusedBoard(), run: () => focusedBoard()?.fitSelection(), icon: Scan },
    { id: "canvas:zoom-100", name: "Zoom the canvas to 100%", keys: ["Shift+0"], when: () => !!focusedBoard(), run: () => focusedBoard()?.zoom100() },
  ],
  slash: () => [{
    id: "canvas:new", title: "Canvas", section: "Canvas", keywords: "canvas board cards whiteboard json", detail: "New canvas",
    line: true, icon: LayoutDashboard, description: "A new board of cards, shown in this note.",
    preview: (mock) => <div className="relative h-[300px]">{box(<Board text={SAMPLE} editable={false} place="embed" path="Lighthouse.canvas" onChange={() => {}} store={mock} />)}</div>,
    run: async (put) => { const p = await newCanvas(); put(`![[${p}]]\n`) },
  }],
  preview: (mock) => <div className="relative h-[240px] overflow-hidden rounded-[12px]">{box(<Board text={SAMPLE} editable={false} place="embed" path="Lighthouse.canvas" onChange={() => {}} store={mock} />)}</div>,
})
