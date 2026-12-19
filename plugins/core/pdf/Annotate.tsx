import { useEffect, useState } from "react"
import { AnnotationEditorParamsType as Param, AnnotationEditorType as Mode } from "pdfjs-dist"
import { Check, Crop, Eraser, Highlighter, PenLine, Redo2, Type, Undo2, X } from "lucide-react"
import { devicePref } from "@vaultite"
import { Icon } from "./Toolbar"
import { SaveCopy } from "./Tools"
import type { ReaderState } from "./state"
import { colors, editMode, type Book } from "./viewer"

const tools = {
  Pen: { icon: PenLine, mode: Mode.INK, color: Param.INK_COLOR, size: Param.INK_THICKNESS, max: 20 },
  Highlighter: { icon: Highlighter, mode: Mode.HIGHLIGHT, color: Param.HIGHLIGHT_COLOR, size: Param.HIGHLIGHT_THICKNESS, max: 40 },
  "Add text": { icon: Type, mode: Mode.FREETEXT, color: Param.FREETEXT_COLOR, size: Param.FREETEXT_SIZE, max: 64 },
}
type Tool = keyof typeof tools
const defaults = {
  Pen: { color: colors.Blue, size: 2 },
  Highlighter: { color: colors.Yellow, size: 12 },
  "Add text": { color: colors.Graphite, size: 14 },
}
const prefs = () => devicePref<{ tool: Tool; styles: typeof defaults }>("pdfDrawing", { tool: "Pen", styles: defaults })
type Props = { book: Book; s: ReaderState }
function erase(book: Book) {
  const root = book.view.container
  const remove = (e: PointerEvent) => {
    if (e.button !== 0 || !(e.target instanceof Element) || !e.target.closest(".page")) return
    e.preventDefault()
    e.stopPropagation()
    const target = e.target.closest(".inkEditor,.highlightEditor,.freeTextEditor")
    const editor = target && book.editor?.getEditor(target.id)
    if (!editor) return
    book.editor?.setSelected(editor)
    requestAnimationFrame(() => {
      if (book.editor?.firstSelectedEditor === editor) book.editor?.delete()
    })
  }
  root.dataset.eraser = "true"
  root.addEventListener("pointerdown", remove, true)
  return () => {
    delete root.dataset.eraser
    root.removeEventListener("pointerdown", remove, true)
  }
}

function useDrawing(book: Book, crop: boolean) {
  const [settings, set] = useState(() => prefs().get())
  const [erasing, eraser] = useState(false)
  const { tool, styles } = settings
  const style = styles[tool]
  const change = (name: Tool, patch = {}) => {
    const next = { tool: name, styles: { ...styles, [name]: { ...styles[name], ...patch } } }
    set(next)
    prefs().set(next)
    eraser(false)
  }
  const mode = crop ? Mode.NONE : erasing ? Mode.FREETEXT : tools[tool].mode
  useEffect(() => {
    editMode(book, mode)
  }, [book, mode])
  useEffect(() => {
    if (crop) return
    if (erasing) return erase(book)
    const apply = () => {
      book.bus.dispatch("switchannotationeditorparams", { type: tools[tool].color, value: style.color })
      book.bus.dispatch("switchannotationeditorparams", { type: tools[tool].size, value: style.size })
    }
    apply()
    book.bus.on("annotationeditormodechanged", apply)
    return () => book.bus.off("annotationeditormodechanged", apply)
  }, [book, crop, erasing, tool, style])
  return { tool, style, change, erasing, eraser }
}

function Options({ tool, style, change }: ReturnType<typeof useDrawing>) {
  return <>
    <h4>Color</h4>
    <div className="pdf-colors">
      {Object.entries(colors).map(([name, color]) => <button key={color} aria-label={name} data-tip={name}
        aria-pressed={color === style.color} onClick={() => change(tool, { color })}>
        <span style={{ backgroundColor: color }}>{color === style.color && <Check size={15} />}</span>
      </button>)}
      <input aria-label="Custom color" type="color" value={style.color} onChange={(e) => change(tool, { color: e.target.value })} />
    </div>
    <label className="pdf-slider">
      <span>{tool === "Add text" ? "Text size" : "Thickness"}<span>{style.size} pt</span></span>
      <input type="range" min={tool === "Add text" ? 6 : 1} max={tools[tool].max} value={style.size}
        onChange={(e) => change(tool, { size: e.target.valueAsNumber })} />
    </label>
  </>
}

export function Annotate({ s, book }: Props) {
  const drawing = useDrawing(book, s.crop)
  const { tool, erasing, eraser, change } = drawing
  const select = s.select
  useEffect(() => () => {
    select(false)
    editMode(book, Mode.NONE)
  }, [book, select])
  return <div className="pdf-panel pdf-annotate" data-right>
    <div className="pdf-row"><strong>Annotate</strong>
      <Icon icon={Undo2} label="Undo" disabled={!s.history?.hasSomethingToUndo} action={() => book.editor?.undo()} />
      <Icon icon={Redo2} label="Redo" disabled={!s.history?.hasSomethingToRedo} action={() => book.editor?.redo()} />
      <Icon icon={X} label="Close annotations" action={() => s.show(undefined)} />
    </div>
    <div className="min-h-0 overflow-y-auto">
      <div className="pdf-tabs">
        {(["Pen", "Highlighter", "Add text"] as const).map((name) => <Icon key={name} icon={tools[name].icon}
          label={name} active={!s.crop && !erasing && name === tool} action={() => { select(false); change(name) }} />)}
        <Icon icon={Eraser} label="Eraser" active={erasing} action={() => { select(false); eraser(!erasing) }} />
        <Icon icon={Crop} label="Select an area" active={s.crop} action={() => { eraser(false); select(!s.crop) }} />
      </div>
      {s.crop ? <p>Drag across the page to link or highlight an area.</p> : erasing ? <p>Click a drawing, highlight or text box to erase it.</p> : <Options {...drawing} />}
      <SaveCopy book={book} s={s} />
      <p>Save a copy to keep edits. The original stays unchanged.</p>
    </div>
  </div>
}
