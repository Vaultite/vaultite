import "./board.css"
import { useClipboard } from "./clipboard"
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent as RDragEvent, type KeyboardEvent, type MouseEvent, type PointerEvent as RPointerEvent } from "react"
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, ArrowLeftRight, ArrowRight, ArrowUpRight,
  ClipboardPaste, Copy, CopyPlus, FilePlus2, FileText, Globe, Group as GroupIcon, Image as ImageIcon, ListOrdered, MonitorPlay, Presentation, ChevronLeft, Search, Columns3, Rows3, Maximize, Minus, MoveRight, Palette, Pencil, Plus, Scan, Scissors, StickyNote, Trash2, Type, Ungroup,
} from "lucide-react"
import { choose, cn, snippet, createFile, dropHighlightEmoji, fileMenu, isDesktop, menuBelow, newNoteFolder, openFile, openMenu, pluginSettings, useDropTarget, openWebLink, type FormatCtx, type MenuItem } from "@vaultite"
import { colorOf, COLLAPSED_H, hiddenIn, inside, newId, PRESET_NAMES, type CanvasDoc, type CanvasEdge, type CanvasNode, type Known, type Side } from "./codec"
import { align, arrange, directionOf, duplicate, enlarge, nameFromText, remove, reverse, setDirection, ungroup, withContents, type Align, type Direction } from "./edit"
import { anchor, bounds, DIRS, fitView, landingSide, connectionTarget, center, overlaps, placeFrom, resizeBox, SIDES, snapMove, within, zoomAbout, type Box, type Dir, type Guide, type Pt, type View } from "./geometry"
import { Card, Group, type CardEvents } from "./Card"
import { Edge, Preview } from "./Edges"
import { edgePath, fileSize, isImage, isNote, px } from "./look"
import { typing } from "./keys"
import { useBoardDoc } from "./doc"
import { LabelEditor } from "./parts"
import { isWeb, placement, type Placement } from "./placement"
import { InkLayer } from "./InkLayer"
import { inkIn, inkNear, isInk } from "./ink"
import { useDrawing, type DrawTool } from "./drawing"
import { DrawBar } from "./DrawBar"
import { Colours, DropPreview, EditBar, Tool, ZoomBar } from "./Controls"
import { SlideControls, SlideList } from "./Presentation"
import { deckOf, opened, setSlides } from "./present"
import { usePresenting } from "./presenting"
import { usable, usePages } from "./pages"
import { useDrawn } from "./drawn"
import { useCamera } from "./camera"
import { useView, useWheel } from "./view"
import { containerOf, holdsPage, pagePatch, previewPatch } from "./beside"
import { useWebCards, WebBoardContext } from "./webboard"

const SNAP_PX = 6, K_ONE: CSSProperties & Record<"--k", number> = { "--k": 1 }

type Settings = { snapToGrid?: boolean; snapToObjects?: boolean; fileFrames?: boolean }
const canvasSettings = pluginSettings<Settings>("canvas")

type Drag =
  | { kind: "pan"; sx: number; sy: number; view: View; moved: boolean }
  | { kind: "move"; sx: number; sy: number; start: Map<string, Pt>; box: Box; others: Box[]; base: CanvasDoc; moved: boolean; wasSelected: boolean; id: string; touch: boolean; free: boolean }
  | { kind: "resize"; id: string; dir: Dir; sx: number; sy: number; start: Box; others: Box[]; base: CanvasDoc; image: boolean }
  | { kind: "connect"; start: Pt; from: string; side: Side; to: Pt; over: string | null }
  | { kind: "end"; edge: string; end: "from" | "to"; to: Pt; over: string | null }
  | { kind: "marquee"; x0: number; y0: number; x1: number; y1: number; add: Set<string> }

const movingCard = (drag: Drag | null, id: string) => drag?.kind === "move" && drag.moved && drag.start.has(id)

type Editing = { kind: "text" | "file" | "label" | "edge"; id: string } | null

const NEW = Symbol("new card")

export default function Board({ store, text, editable, onChange, place, path }: FormatCtx) {
  const embed = place === "embed"
  const [list, setList] = useState(false)
  const [colours, setColours] = useState(false)
  const [hand, setHand] = useState(false)
  const pages = usePages()
  const [sel, setSel] = useState<Set<string>>(new Set())
  const { doc, setDoc, error, docRef, undo, redo, setHistory, remember, live, commit, follow, settle } = useBoardDoc(text, editable, onChange, setSel)
  const [selEdge, setSelEdge] = useState<string | null>(null)
  const [editing, setEditingState] = useState<Editing>(null)
  const editingRef = useRef<Editing>(null)
  const setEditing = (e: Editing) => { editingRef.current = e; setEditingState(e) }
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const [guides, setGuides] = useState<Guide[]>([])
  const [spacePan, setSpacePan] = useState(false)
  const fitted = useRef(false)
  const editBase = useRef<CanvasDoc | typeof NEW | null>(null)
  const lastPointer = useRef<Pt | null>(null)

  const settings = canvasSettings.use()
  const snapToGrid = settings.snapToGrid !== false, snapToObjects = settings.snapToObjects !== false, framed = settings.fileFrames === true
  const setSetting = (patch: Settings) => void canvasSettings.set(patch).catch(() => {})

  const step = (back: boolean) => {
    endEdit()
    const from = back ? undo.current : redo.current, to = back ? redo.current : undo.current
    const d = from.pop()
    if (!d) return
    to.push(docRef.current)
    live(d)
    for (const n of d.nodes) if (pages.isLive(n) && usable(n) !== n) pages.close(n.id)
    setHistory((h) => h + 1)
  }

  const camera = useView()
  const { box, stage, inkLayer, zoomLabel, viewRef, win, winRef, bar, positionBar, stopAnimation, setView, animateTo } = camera
  const { size, fitAll, fitSelection, zoomBy, zoomTo100, toWorld, viewCentre, pastePoint } =
    useCamera(camera, { doc, docRef, embed, fitted, sel, selEdge, lastPointer, draw: editable && !embed ? draw : undefined })

  const pts = useRef(new Map<number, Pt>())
  const pinch = useRef<{ d: number; c: Pt } | null>(null)
  const setD = (d: Drag | null) => { dragRef.current = d; setDrag(d) }
  const letGo = () => { pts.current.clear(); pinch.current = null; setD(null) }
  const wet = useRef<SVGSVGElement>(null)
  const drawing = useDrawing({ box, wet, viewRef, docRef }, doc, commit, letGo)
  function draw(tool: DrawTool | null) {
    endEdit()
    setHand(false)
    setList(false)
    setColours(false)
    select([])
    drawing.choose(tool)
    focusBoard()
  }

  const slides = useMemo(() => deckOf(doc), [doc])
  const play = slides.filter((s) => !s.hidden)
  if (list && !slides.length) setList(false)
  const show = usePresenting(play, camera)
  const group = show.slide?.node
  const interactive = !embed && !group
  const scene = useMemo(() => (group ? opened(doc, group) : doc), [doc, group])
  const byId = useMemo(() => new Map(scene.nodes.map((n) => [n.id, n])), [scene])
  const hidden = useMemo(() => hiddenIn(scene), [scene])
  const connectable = useMemo(() => scene.nodes.filter(n => !hidden.has(n.id) && !isInk(n)).map(n => n.collapsed === true ? { ...n, height: COLLAPSED_H } : n), [scene, hidden])

  const locate = (n: CanvasNode) => {
    const { w, h } = size()
    setList(false)
    setHand(false)
    setColours(false)
    select([n.id])
    animateTo(fitView([n], w, h, Math.min(80, w / 6), 1.5))
    focusBoard()
  }
  const findCard = () => choose({
    title: "Find on canvas", placeholder: "Find a group, card, file or link",
    items: doc.nodes.filter(n => !isInk(n)).map(n => ({
      id: n.id, detail: n.type,
      label: n.type === "group" ? String(n.label || "Group") : n.type === "file" ? String(n.file)
        : n.type === "link" ? String(n.url) : snippet(String(n.text ?? "")) || "Empty card",
    })),
    onPick: item => { const n = docRef.current.nodes.find(n => n.id === item.id); if (n) locate(n) },
  })
  const nodeAt = (p: Pt, except?: string) => {
    const hide = hiddenIn(docRef.current)
    const h = (n: CanvasNode) => (n.collapsed === true ? COLLAPSED_H : n.height)
    const ns = docRef.current.nodes.filter((n) => n.id !== except && !hide.has(n.id) && !isInk(n) && p.x >= n.x && p.x <= n.x + n.width && p.y >= n.y && p.y <= n.y + h(n))
    return ns.findLast((n) => n.type !== "group") ?? ns[ns.length - 1] ?? null
  }
  const taken = () => new Set([...docRef.current.nodes.map((n) => n.id), ...docRef.current.edges.map((e) => e.id)])
  const focusBoard = () => box.current?.focus({ preventScroll: true })
  const select = (ids: Iterable<string>) => { setSel(new Set(ids)); setSelEdge(null) }

  function endEdit() {
    const ed = editingRef.current
    if (!ed) return
    setEditing(null)
    if (ed.kind === "text") {
      const el = box.current?.querySelector<HTMLElement>(`[data-canvas-node="${CSS.escape(ed.id)}"] .canvas-edit`)
      const n = docRef.current.nodes.find((x) => x.id === ed.id)
      const h = el ? Math.ceil(el.scrollHeight) + 4 : 0
      if (n && h > n.height) live({ ...docRef.current, nodes: docRef.current.nodes.map((x) => (x.id === n.id ? { ...x, height: h } : x)) })
    }
    const base = editBase.current
    editBase.current = null
    if (base && base !== NEW && base !== docRef.current) { remember(base) }
  }
  const beginEdit = (n: CanvasNode) => {
    if (!editable) return
    endEdit()
    const kind = n.type === "group" ? "label" : n.type === "text" ? "text" : isNote(n) ? "file" : null
    if (!kind) return
    if (kind === "text") editBase.current = docRef.current
    select([n.id])
    setEditing({ kind, id: n.id })
  }

  const closePage = (id: string) => { pages.close(id); focusBoard() }
  const idle = useRef<() => boolean>(() => false)
  useEffect(() => {
    idle.current = () => interactive && !editingRef.current && !dragRef.current
    return () => { idle.current = () => false }
  })
  const showCard = (card: CanvasNode) => {
    const { w, h } = size(), v = viewRef.current
    const dx = Math.max(0, 24 - v.x - card.x * v.k) - Math.max(0, v.x + (card.x + card.width) * v.k - w + 24)
    const dy = Math.max(0, 48 - v.y - card.y * v.k) - Math.max(0, v.y + (card.y + card.height) * v.k - h + 72)
    if (dx || dy) animateTo({ ...v, x: v.x + dx, y: v.y + dy })
  }
  const alone = interactive && !hand && !drawing.tool && sel.size === 1 ? [...sel][0] : null
  const web = useWebCards({ path, one: alone, store, editable, docRef, commit, follow, settle, select, show: (n) => showCard(n), focusBoard })
  const isPage = (n: CanvasNode) => (web.native ? holdsPage(n) : pages.isLive(n))
  const browse = async (n: CanvasNode) => {
    if (web.native) {
      commit(enlarge(docRef.current, n.id, pagePatch(n)))
      select([n.id])
      focusBoard()
      return
    }
    const card = () => docRef.current.nodes.find((x) => x.id === n.id && x.url === n.url)
    if (!await pages.show(n, () => idle.current() && !!card(), () => openNode(n))) return
    const now = card()!, big = usable(now)
    if (big !== now) commit(enlarge(docRef.current, n.id, { width: big.width, height: big.height }))
    select([n.id])
    focusBoard()
  }
  function patchNode(id: string, patch: Partial<CanvasNode>) {
    const d = docRef.current
    commit({ ...d, nodes: d.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) })
  }
  function openNode(n: CanvasNode, newTab = false) {
    if (n.type === "file" && n.file) openFile(String(n.file), { newTab })
    else if (n.type === "link" && web.native && isWeb(String(n.url))) openWebLink(String(n.url), { newTab, container: containerOf(n) === "" ? null : containerOf(n) })
    else if (n.type === "link" && n.url && /^https?:/i.test(String(n.url))) window.open(String(n.url), "_blank", "noopener,noreferrer")
  }

  const events = useRef<CardEvents>(null!)
  useLayoutEffect(() => {
    events.current = {
      closePage,
      typed: (id, t) => {
        editBase.current ??= docRef.current
        live({ ...docRef.current, nodes: docRef.current.nodes.map((n) => (n.id === id ? { ...n, text: t } : n)) })
      },
      done: (id) => { if (editingRef.current?.id === id) { endEdit(); focusBoard() } },
      open: (n, newTab) => openNode(n, newTab),
    }
  })
  const labelDone = useRef<(id: string, t: string | null) => void>(null!)
  useLayoutEffect(() => {
    labelDone.current = (id, t) => {
      setEditing(null)
      focusBoard()
      const n = docRef.current.nodes.find((x) => x.id === id)
      if (n && t !== null && t !== String(n.label ?? "")) patchNode(id, { label: t })
    }
  })
  const onGroupLabel = useCallback((id: string, t: string | null) => labelDone.current(id, t), [])
  const toggleGroup = useRef((_id: string) => {})
  useLayoutEffect(() => {
    toggleGroup.current = (id: string) => {
      const d = docRef.current
      setSel(new Set())
      commit({ ...d, nodes: d.nodes.map((n) => { if (n.id !== id) return n; const y = { ...n }; if (n.collapsed === true) delete y.collapsed; else y.collapsed = true; return y }) })
    }
  })
  const onGroupToggle = useCallback((id: string) => toggleGroup.current(id), [])

  const addNode = (node: Omit<Known<CanvasNode>, "id">, opts: { edit?: boolean; from?: { id: string; side: Side; toSide: Side } } = {}) => {
    const n: CanvasNode = { id: newId(taken()), ...node }
    const nodes = n.type === "group" ? [n, ...docRef.current.nodes] : [...docRef.current.nodes, n]
    const edges: CanvasEdge[] = opts.from ? [...docRef.current.edges, { id: newId(new Set([...taken(), n.id])), fromNode: opts.from.id, fromSide: opts.from.side, toNode: n.id, toSide: opts.from.toSide }] : docRef.current.edges
    commit({ ...docRef.current, nodes, edges })
    select([n.id])
    if (opts.edit) {
      if (n.type === "group") setEditing({ kind: "label", id: n.id })
      else if (n.type === "text") { editBase.current = NEW; setEditing({ kind: "text", id: n.id }) }
    } else focusBoard()
    return n
  }
  const addCard = (at?: Pt) => {
    const c = at ?? viewCentre()
    addNode({ type: "text", text: "", x: Math.round(c.x - 125), y: Math.round(c.y - 30), width: 250, height: 60 }, { edit: true })
  }
  const addFileAt = (file: string, c: Pt, from?: { id: string; side: Side; anchor: Pt }) => {
    const s = fileSize(file)
    if (from) {
      const { box: b, side } = placeFrom(c, from.anchor, s.width, s.height)
      return addNode({ type: "file", file, ...b }, { from: { id: from.id, side: from.side, toSide: side } })
    }
    return addNode({ type: "file", file, x: Math.round(c.x - s.width / 2), y: Math.round(c.y - s.height / 2), ...s })
  }
  const pickFile = (onPick: (p: string) => void) => {
    const all = [...store.files.files.map((f) => f.path), ...store.files.others.map((f) => f.path)].filter((p) => p !== path)
    choose({ title: "Add a note or a file", placeholder: "Find a note or a file", items: all.map((p) => ({ id: p, label: p })), onPick: (it) => onPick(it.id) })
  }
  const pickLink = (onPick: (url: string) => void) => choose({
    title: "Add a web page", placeholder: "Type or paste an address", items: [],
    empty: <p className="flex items-center gap-3 px-3 py-2 text-[14px] leading-[21px] text-muted-foreground max-md:py-[9px]">
      <span className="grid size-5 place-items-center"><Globe className="size-4" aria-hidden /></span>https://example.com
    </p>,
    other: (typed) => (typed.trim() ? { id: typed.trim(), label: `Add ${typed.trim()}`, icon: Globe } : null),
    onPick: (it) => onPick(/^[a-z][\w+.-]*:/i.test(it.id) ? it.id : `https://${it.id}`),
  })
  const addFile = (at?: Pt) => pickFile((p) => addFileAt(p, at ?? viewCentre()))
  const addLinkAt = (url: string, c: Pt) => addNode({ type: "link", url, x: Math.round(c.x - web.size.width / 2), y: Math.round(c.y - web.size.height / 2), ...web.size })
  const addLink = (at?: Pt) => pickLink((url) => addLinkAt(url, at ?? viewCentre()))
  const addGroup = (at?: Pt) => {
    const chosen = docRef.current.nodes.filter((n) => sel.has(n.id))
    const b = at ? null : bounds(chosen)
    const c = at ?? viewCentre()
    const g = b ? { x: b.x0 - 40, y: b.y0 - 60, width: b.x1 - b.x0 + 80, height: b.y1 - b.y0 + 100 } : { x: c.x - 250, y: c.y - 180, width: 500, height: 360 }
    addNode({ type: "group", label: "Group", ...g }, { edit: true })
  }
  const connectInto = (from: CanvasNode, side: Side, p: Pt, client: Pt) => {
    const a = anchor(from, side)
    openMenu(client, [
      { label: "Card", icon: StickyNote, run: () => {
        const { box: b, side: to } = placeFrom(p, a, 250, 60)
        addNode({ type: "text", text: "", ...b }, { edit: true, from: { id: from.id, side, toSide: to } })
      } },
      { label: "Note or file", icon: FileText, run: () => pickFile((f) => addFileAt(f, p, { id: from.id, side, anchor: a })) },
      { label: "Web page", icon: Globe, run: () => pickLink((url) => {
        const { box: b, side: to } = placeFrom(p, a, web.size.width, web.size.height)
        addNode({ type: "link", url, ...b }, { from: { id: from.id, side, toSide: to } })
      }) },
    ])
  }

  const removeSelected = () => {
    const d = docRef.current
    if (selEdge) { commit({ ...d, edges: d.edges.filter((e) => e.id !== selEdge) }); setSelEdge(null); return }
    if (!sel.size) return
    commit(remove(d, sel))
    setSel(new Set())
  }
  const coloured = (color: string | null): CanvasDoc => {
    const d = docRef.current
    const set = <T extends { color?: string }>(x: T): T => { const y = { ...x }; if (color) y.color = color; else delete y.color; return y }
    return selEdge ? { ...d, edges: d.edges.map((e) => (e.id === selEdge ? set(e) : e)) } : { ...d, nodes: d.nodes.map((n) => (sel.has(n.id) ? set(n) : n)) }
  }
  const recolour = (color: string | null) => commit(coloured(color))
  const colourItems = (): MenuItem[] => {
    const current = selEdge ? doc.edges.find((x) => x.id === selEdge)?.color : doc.nodes.find((n) => sel.has(n.id))?.color
    return [{ label: "No colour", checked: !current, run: () => recolour(null) },
      ...Object.entries(PRESET_NAMES).map(([id, label]) => ({ label, checked: current === id, run: () => recolour(id) }))]
  }
  const patchEdge = (id: string, change: (e: CanvasEdge) => CanvasEdge) => {
    const d = docRef.current
    commit({ ...d, edges: d.edges.map((e) => (e.id === id ? change(e) : e)) })
  }
  const setLabel = (id: string, t: string) => patchEdge(id, (e) => { const y: CanvasEdge = { ...e, label: t }; if (!t) delete y.label; return y })
  const directionItems = (id: string): MenuItem[] => {
    const e = doc.edges.find((x) => x.id === id)
    const now = e ? directionOf(e) : "forward"
    const set = (d: Direction) => () => patchEdge(id, (x) => setDirection(x, d))
    return [
      { label: "No arrows", icon: Minus, checked: now === "none", run: set("none") },
      { label: "One-way", icon: MoveRight, checked: now === "forward", run: set("forward") },
      { label: "Two-way", icon: ArrowLeftRight, checked: now === "both", run: set("both") },
      { label: "Reverse", icon: ArrowRight, sep: true, run: () => patchEdge(id, reverse) },
    ]
  }
  const alignItems = (): MenuItem[] => {
    const a = (how: Align) => () => commit(align(docRef.current, sel, how))
    return [
      ...(!doc.nodes.some(n => sel.has(n.id) && n.type === "group") ? [
        { label: "Arrange in a row", icon: Columns3, run: () => commit(arrange(docRef.current, sel, "row")) },
        { label: "Arrange in a column", icon: Rows3, run: () => commit(arrange(docRef.current, sel, "column")) },
      ] : []),
      { label: "Left", sep: true, icon: AlignStartVertical, run: a("left") }, { label: "Centre", icon: AlignCenterVertical, run: a("center") }, { label: "Right", icon: AlignEndVertical, run: a("right") },
      { label: "Top", icon: AlignStartHorizontal, sep: true, run: a("top") }, { label: "Middle", icon: AlignCenterHorizontal, run: a("middle") }, { label: "Bottom", icon: AlignEndHorizontal, run: a("bottom") },
    ]
  }
  const dup = () => {
    if (!sel.size) return
    const { doc: next, ids } = duplicate(docRef.current, sel)
    commit(next)
    select(ids)
  }
  const doUngroup = () => { commit(ungroup(docRef.current, sel)); setSel(new Set()) }
  const convertToFile = async (n: CanvasNode) => {
    try {
      const f = await createFile(newNoteFolder(store, path), nameFromText(dropHighlightEmoji(String(n.text ?? ""))), String(n.text ?? ""))
      const d = docRef.current
      commit({ ...d, nodes: d.nodes.map((x) => { if (x.id !== n.id) return x; const { text: _t, ...rest } = x; return { ...rest, type: "file", file: f.path } }) })
    } catch {}
  }
  const { selectionText, cutSelection, pasteText, pasteFiles, pasteFromMenu } = useClipboard({
    docRef, commit, select, store, path, sel, editable, enabled: interactive,
    pastePoint, addNode, addFileAt, addLinkAt, box,
  })

  const othersThan = (moving: Set<string>) => {
    const w = winRef.current
    return docRef.current.nodes.filter((n) => !moving.has(n.id) && !isInk(n) && (!w || overlaps(n, w)))
  }
  const dropId = `canvas:${useId()}`
  const canDrop = editable && interactive
  const insertTools = { text: addCard, group: addGroup, link: addLink, file: addFile }
  useDropTarget<Placement>(dropId, (item, x, y, el) => {
    if (!canDrop || item.folder || item.path === path || !el || !box.current?.contains(el) || el.closest("[data-canvas-toolbar]")) return null
    const hit = placement(item, toWorld(x, y), web.size)
    if (!hit) return null
    const { dx, dy } = snapMove(hit.box, othersThan(new Set()), { grid: snapToGrid, objects: snapToObjects, tol: SNAP_PX / viewRef.current.k })
    hit.box.x += dx
    hit.box.y += dy
    return hit
  }, (_, hit) => {
    setHand(false)
    setList(false)
    const at = center(hit.box)
    if (hit.file) addFileAt(hit.file, at)
    else insertTools[hit.kind](at)
  }, { hint: () => "Add to canvas" })
  const onDragOver = (e: RDragEvent) => {
    if (!canDrop) return
    const types = [...e.dataTransfer.types]
    if (types.includes("Files") || types.includes("text/uri-list") || types.includes("application/x-vaultite-embed")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy" }
  }
  const onDrop = (e: RDragEvent) => {
    if (!canDrop) return
    const at = toWorld(e.clientX, e.clientY)
    const files = [...e.dataTransfer.files]
    if (files.length) { e.preventDefault(); void pasteFiles(files, at); return }
    const embed = e.dataTransfer.getData("application/x-vaultite-embed")
    if (embed) { e.preventDefault(); pasteText(embed, at); return }
    const uri = e.dataTransfer.getData("text/uri-list").split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("#"))
    if (uri) { e.preventDefault(); addLinkAt(uri, at) }
  }

  const snapOpts = (e: { metaKey: boolean; ctrlKey: boolean }) => {
    const off = e.metaKey || e.ctrlKey
    return { grid: snapToGrid && !off, objects: snapToObjects && !off, tol: SNAP_PX / viewRef.current.k }
  }

  const nodeUnder = (target: Element, client: { clientX: number; clientY: number }) => {
    const el = target.closest<HTMLElement>("[data-canvas-node]"), id = el?.dataset.canvasNode
    if (el && el.dataset.type !== "group") return id
    const p = toWorld(client.clientX, client.clientY), hide = hiddenIn(docRef.current)
    return docRef.current.nodes.findLast((n) => isInk(n) && !hide.has(n.id) && inkNear(n, p, p, 6 / viewRef.current.k))?.id ?? id
  }
  const grabCard = (e: RPointerEvent<HTMLDivElement>, id: string, pan: () => void) => {
    endEdit()
    setSelEdge(null)
    const wasSelected = sel.has(id)
    let next = e.shiftKey || wasSelected ? new Set(sel) : new Set<string>()
    if (e.shiftKey && wasSelected) next.delete(id); else next.add(id)
    if (!next.size) { setSel(next); return }
    if (!editable) { setSel(next); pan(); return }
    const base = docRef.current
    if (e.altKey) {
      const copy = duplicate(base, next, 0, 0)
      docRef.current = copy.doc
      setDoc(copy.doc)
      next = copy.ids
    }
    setSel(next)
    const now = docRef.current
    const ids = withContents(now, next)
    const moving = new Map<string, Pt>()
    for (const n of now.nodes) if (ids.has(n.id)) moving.set(n.id, { x: n.x, y: n.y })
    const b = bounds(now.nodes.filter((n) => moving.has(n.id)))!
    setD({ kind: "move", sx: e.clientX, sy: e.clientY, start: moving, box: { x: b.x0, y: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0 },
      others: othersThan(ids), base, moved: false, wasSelected, id, touch: e.pointerType !== "mouse", free: now.nodes.every((n) => !ids.has(n.id) || isInk(n)) })
    return
  }
  const grabHandle = (e: RPointerEvent<HTMLDivElement>, handle: HTMLElement) => {
    endEdit()
    const id = handle.dataset.for!, kind = handle.dataset.handle!
    if (kind.startsWith("edge-")) {
      setD({ kind: "end", edge: id, end: kind === "edge-from" ? "from" : "to", to: toWorld(e.clientX, e.clientY), over: null })
    } else if (kind.startsWith("resize-")) {
      const n = docRef.current.nodes.find((x) => x.id === id)!, dir = DIRS.find((x) => x === kind.slice(7)) ?? "se"
      setD({ kind: "resize", id, dir, sx: e.clientX, sy: e.clientY, start: { x: n.x, y: n.y, width: n.width, height: n.height },
        others: othersThan(new Set([id])), base: docRef.current, image: n.type === "file" && isImage(String(n.file ?? "")) })
    } else { const side = SIDES.find((x) => x === kind); if (side) setD({ kind: "connect", start: toWorld(e.clientX, e.clientY), from: id, side, to: toWorld(e.clientX, e.clientY), over: null }) }
    e.stopPropagation()
    return
  }
  const dragConnection = (e: RPointerEvent<HTMLDivElement>, d: Extract<Drag, { kind: "connect" | "end" }>) => {
    const p = toWorld(e.clientX, e.clientY)
    const edge = d.kind === "end" ? docRef.current.edges.find(x => x.id === d.edge) : null
    const except = d.kind === "connect" ? d.from : (d.end === "to" ? edge?.fromNode : edge?.toNode)
    const over = connectionTarget(connectable, p, except ?? "", 14 / viewRef.current.k)
    setD({ ...d, to: p, over: over?.id ?? null })
  }
  const joinCards = (e: RPointerEvent<HTMLDivElement>, d: Extract<Drag, { kind: "connect" }>) => {
    const from = docRef.current.nodes.find((n) => n.id === d.from)
    if (!from) return
    if (d.over) {
      const to = docRef.current.nodes.find((n) => n.id === d.over)
      if (!to) return
      const edge: CanvasEdge = { id: newId(taken()), fromNode: from.id, fromSide: d.side, toNode: to.id, toSide: landingSide(to, d.to, anchor(from, d.side)) }
      commit({ ...docRef.current, edges: [...docRef.current.edges, edge] })
      setSelEdge(edge.id)
      setSel(new Set())
    } else {
      const a = anchor(from, d.side)
      if (Math.hypot(d.to.x - d.start.x, d.to.y - d.start.y) * viewRef.current.k < 4) {
        const delta = { right: [1, 0], left: [-1, 0], top: [0, -1], bottom: [0, 1] }[d.side]
        const p = { x: a.x + 80 * delta[0], y: a.y + 80 * delta[1] }
        const next = placeFrom(p, a, 250, 60)
        const card = addNode({ type: "text", text: "", ...next.box }, { edit: true, from: { id: from.id, side: d.side, toSide: next.side } })
        showCard(card)
      } else if (Math.hypot(d.to.x - a.x, d.to.y - a.y) * viewRef.current.k > 30) connectInto(from, d.side, d.to, { x: e.clientX, y: e.clientY })
    }
  }
  const reattach = (d: Extract<Drag, { kind: "end" }>) => {
    const edge = docRef.current.edges.find((x) => x.id === d.edge)
    const over = d.over ? docRef.current.nodes.find((n) => n.id === d.over) : null
    const other = edge ? (d.end === "from" ? edge.toNode : edge.fromNode) : null
    if (edge && over && over.id !== other) {
      const fixed = edgeOf(edge.id)
      if (!fixed) return
      const side = landingSide(over, d.to, d.end === "to" ? fixed.pa : fixed.pb)
      patchEdge(edge.id, (x) => (d.end === "from" ? { ...x, fromNode: over.id, fromSide: side } : { ...x, toNode: over.id, toSide: side }))
    }
  }
  const finishMove = (e: RPointerEvent<HTMLDivElement>, d: Extract<Drag, { kind: "move" }>) => {
    if (d.moved) commit(docRef.current, d.base)
    else {
      if (docRef.current !== d.base) { docRef.current = d.base; setDoc(d.base); setSel(new Set([d.id])) }
      const n = docRef.current.nodes.find((x) => x.id === d.id)
      // Phones have no double-click: a tap on a selected card edits it.
      if (n && d.touch && d.wasSelected && (n.type === "text" || n.type === "group" || isNote(n))) beginEdit(n)
      else if (n && !e.shiftKey && d.wasSelected && sel.size > 1) select([n.id])
    }
  }
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    const target = e.target instanceof Element ? e.target : e.currentTarget
    if (!interactive || target.closest("[data-canvas-toolbar]")) return
    stopAnimation()
    if (e.pointerType === "mouse" && e.button === 2) return
    if (target.closest("[data-editing], textarea, input, a, [data-no-drag]")) return
    setColours(false)
    setList(false)
    focusBoard()
    const panning = e.button === 1 || spacePan || hand
    if (!panning && drawing.down(e)) {
      if (e.pointerType === "touch") pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    e.currentTarget.setPointerCapture(e.pointerId)
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()]
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
      const d = dragRef.current
      if (d?.kind === "move" || d?.kind === "resize") { docRef.current = d.base; setDoc(d.base); setGuides([]) }
      setD(null)
      return
    }
    const pan = () => setD({ kind: "pan", sx: e.clientX, sy: e.clientY, view: viewRef.current, moved: false })
    if (panning || drawing.tool) { e.preventDefault(); pan(); return }
    const handle = target.closest<HTMLElement>("[data-handle]")
    if (editable && handle) {
      return grabHandle(e, handle)
    }
    const edgeEl = target.closest<HTMLElement>("[data-canvas-edge]")
    if (edgeEl) {
      endEdit()
      setSelEdge(edgeEl.dataset.canvasEdge!)
      setSel(new Set())
      return
    }
    const under = nodeUnder(target, e)
    if (under) return grabCard(e, under, pan)
    endEdit()
    if (!editable || e.pointerType !== "mouse") {
      if (!e.shiftKey) { setSel(new Set()); setSelEdge(null) }
      pan()
      return
    }
    const p = toWorld(e.clientX, e.clientY)
    const add = e.shiftKey ? new Set(sel) : new Set<string>()
    if (!e.shiftKey) { setSel(new Set()); setSelEdge(null) }
    setD({ kind: "marquee", x0: p.x, y0: p.y, x1: p.x, y1: p.y, add })
  }

  const pinchFrom = (was: { d: number; c: Pt }) => {
    const [a, b] = [...pts.current.values()]
    const d = Math.hypot(a.x - b.x, a.y - b.y), c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    const r = box.current!.getBoundingClientRect(), v = viewRef.current
    const z = zoomAbout(v, v.k * d / Math.max(1, was.d), was.c.x - r.left, was.c.y - r.top)
    setView({ ...z, x: z.x + (c.x - was.c.x), y: z.y + (c.y - was.c.y) })
    pinch.current = { d, c }
  }
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    lastPointer.current = { x: e.clientX, y: e.clientY }
    if (pts.current.has(e.pointerId)) pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (drawing.move(e)) return
    if (pinch.current && pts.current.size >= 2) return pinchFrom(pinch.current)
    const d = dragRef.current
    if (!d) return
    if (d.kind === "pan") {
      const dx = e.clientX - d.sx, dy = e.clientY - d.sy
      if (!d.moved && Math.hypot(dx, dy) < 3) return
      if (!d.moved) { d.moved = true; setDrag({ ...d }) }
      setView({ ...d.view, x: d.view.x + dx, y: d.view.y + dy })
    } else if (d.kind === "move") {
      const k = viewRef.current.k
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < (d.touch ? 8 : 3)) return
      d.moved = true
      let dx = (e.clientX - d.sx) / k, dy = (e.clientY - d.sy) / k
      const s = d.free ? { dx: 0, dy: 0, guides: [] } : snapMove({ ...d.box, x: d.box.x + dx, y: d.box.y + dy }, d.others, snapOpts(e))
      dx += s.dx; dy += s.dy
      setGuides(s.guides)
      const cur = docRef.current
      const next = { ...cur, nodes: cur.nodes.map((n) => { const st = d.start.get(n.id); return st ? { ...n, x: Math.round(st.x + dx), y: Math.round(st.y + dy) } : n }) }
      docRef.current = next
      setDoc(next)
    } else if (d.kind === "resize") {
      const k = viewRef.current.k
      const r = resizeBox(d.start, d.dir, (e.clientX - d.sx) / k, (e.clientY - d.sy) / k, d.others, { ...snapOpts(e), keep: e.shiftKey || (d.image && d.dir.length === 2) })
      setGuides(r.guides)
      const cur = docRef.current
      const next = { ...cur, nodes: cur.nodes.map((n) => (n.id === d.id ? { ...n, ...r.box } : n)) }
      docRef.current = next
      setDoc(next)
    } else if (d.kind === "connect" || d.kind === "end") {
      return dragConnection(e, d)
    } else if (d.kind === "marquee") {
      const p = toWorld(e.clientX, e.clientY)
      const m = { ...d, x1: p.x, y1: p.y }
      setD(m)
      const r = { x0: Math.min(m.x0, m.x1), y0: Math.min(m.y0, m.y1), x1: Math.max(m.x0, m.x1), y1: Math.max(m.y0, m.y1) }
      const hide = hiddenIn(docRef.current)
      const hit = docRef.current.nodes.filter((n) => !hide.has(n.id) && (n.type === "group" ? within(n.collapsed === true ? { ...n, height: COLLAPSED_H } : n, r) : isInk(n) ? inkIn(n, r) : overlaps(n, r))).map((n) => n.id)
      setSel(new Set([...m.add, ...hit]))
    }
  }

  const cancelDrag = () => {
    const d = dragRef.current
    if (d?.kind === "move" || d?.kind === "resize") {
      docRef.current = d.base
      setDoc(d.base)
      if (d.kind === "move" && !d.start.has(d.id)) select([d.id])
    }
    if (d?.kind === "marquee") select(d.add)
    letGo()
    setGuides([])
  }
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    pts.current.delete(e.pointerId)
    if (drawing.up(e)) return
    if (pinch.current) { if (pts.current.size < 2) pinch.current = null; return }
    const d = dragRef.current
    setD(null)
    setGuides([])
    if (!d) return
    if (d.kind === "move") {
      return finishMove(e, d)
    } else if (d.kind === "resize") {
      if (docRef.current !== d.base) commit(docRef.current, d.base)
    } else if (d.kind === "connect") {
      return joinCards(e, d)
    } else if (d.kind === "end") {
      return reattach(d)
    } else if (d.kind === "pan" && !d.moved && !editable) {
      const n = nodeAt(toWorld(e.clientX, e.clientY))
      if (n?.type === "file" || (n?.type === "link" && (e.metaKey || e.ctrlKey))) openNode(n, e.metaKey || e.ctrlKey)
    }
  }

  const doubleCard = (e: MouseEvent, id: string, p: Pt) => {
    const n = docRef.current.nodes.find((x) => x.id === id)
    if (!n || isInk(n)) return
    if (n.type === "group") { if (editable) addCard(p); return }
    if (isPage(n)) return
    if (web.native && editable && n.type === "link" && isWeb(String(n.url))) return void browse(n)
    if (editable && (n.type === "text" || isNote(n))) beginEdit(n)
    else openNode(n, e.metaKey || e.ctrlKey)
    return
  }
  const onDouble = (e: MouseEvent) => {
    if (!interactive || hand || drawing.tool) return
    // The board captured the pointer when it was pressed, so the event's target is the board.
    const target = document.elementFromPoint(e.clientX, e.clientY) ?? e.target
    if (!(target instanceof Element) || typing(target) || target.closest("[data-editing], [data-canvas-toolbar]")) return
    const edgeEl = target.closest<HTMLElement>("[data-canvas-edge], [data-edge-label]")
    if (edgeEl && editable) { const id = edgeEl.dataset.canvasEdge ?? edgeEl.dataset.edgeLabel!; setSelEdge(id); setEditing({ kind: "edge", id }); return }
    const labelEl = target.closest<HTMLElement>("[data-group-label]")
    if (labelEl && editable) { const id = labelEl.dataset.groupLabel!; select([id]); setEditing({ kind: "label", id }); return }
    const under = nodeUnder(target, e)
    const p = toWorld(e.clientX, e.clientY)
    if (under) return doubleCard(e, under, p)
    if (editable) addCard(p)
  }

  useWheel(box, !interactive, viewRef, setView)

  const nudge = (e: KeyboardEvent) => {
    const by = e.shiftKey ? 10 : 1
    const dx = e.key === "ArrowLeft" ? -by : e.key === "ArrowRight" ? by : 0, dy = e.key === "ArrowUp" ? -by : e.key === "ArrowDown" ? by : 0
    const ids = withContents(docRef.current, sel)
    commit({ ...docRef.current, nodes: docRef.current.nodes.map((n) => (ids.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)) })
  }
  const editKey = (e: KeyboardEvent, mod: boolean) => {
    const k = e.key.toLowerCase()
    if ((e.key === "Delete" || e.key === "Backspace") && (sel.size || selEdge)) { e.preventDefault(); removeSelected() }
    else if (mod && k === "z") { e.preventDefault(); step(!e.shiftKey) }
    else if (mod && k === "y") { e.preventDefault(); step(false) }
    else if (mod && k === "a") { e.preventDefault(); const h = hiddenIn(doc); select(doc.nodes.filter((n) => !h.has(n.id)).map((n) => n.id)) }
    else if (mod && k === "d") { e.preventDefault(); dup() }
    else if (mod && k === "g") { e.preventDefault(); if (e.shiftKey) doUngroup(); else addGroup() }
    else if (e.key === "Enter" && sel.size === 1) {
      const n = doc.nodes.find((x) => sel.has(x.id))
      if (n) { e.preventDefault(); beginEdit(n) }
    } else if (e.key.startsWith("Arrow") && sel.size && !mod) {
      e.preventDefault()
      nudge(e)
    }
  }
  const onKey = (e: KeyboardEvent) => {
    if (group) return show.key(e)
    if (!interactive || typing(e.target)) return
    if (e.key === "Escape") {
      if (drawing.escape()) return
      if (dragRef.current) cancelDrag()
      else if (colours) { setColours(false); focusBoard() }
      else if (list) { setList(false); focusBoard() }
      else { setHand(false); select([]) }
      return
    }
    if (dragRef.current || (e.target instanceof HTMLButtonElement && (e.key === " " || e.key === "Enter"))) return
    const mod = e.metaKey || e.ctrlKey
    if (e.key === " " && !mod) { e.preventDefault(); if (!spacePan) setSpacePan(true); return }
    if (e.shiftKey && !mod && e.code === "Digit1") { e.preventDefault(); fitAll(); return }
    if (e.shiftKey && !mod && e.code === "Digit2") { e.preventDefault(); fitSelection(); return }
    if (e.shiftKey && !mod && e.code === "Digit0") { e.preventDefault(); zoomTo100(); return }
    if (!editable) return
    editKey(e, mod)
  }
  const onKeyUp = (e: KeyboardEvent) => { if (e.key === " ") setSpacePan(false) }

  const linkAction = (n: CanvasNode) => {
    if (!isWeb(String(n.url)) || (web.native && !editable)) return null
    return isPage(n) ? { label: "Back to preview", icon: ImageIcon } : { label: "Browse here", icon: MonitorPlay }
  }
  const switchPage = (n: CanvasNode) => {
    if (!isPage(n)) return void browse(n)
    if (web.native) patchNode(n.id, previewPatch(n))
    closePage(n.id)
  }
  const linkItems = (n: CanvasNode): MenuItem[] => {
    const here = linkAction(n)
    return [...(here ? [{ ...here, run: () => switchPage(n) }] : []),
      { label: web.native ? "Open as tab" : "Open in browser", icon: ArrowUpRight, run: () => openNode(n) },
      { label: "Copy address", icon: Copy, run: () => { void navigator.clipboard.writeText(String(n.url ?? "")) } }]
  }
  const singleMenu = (n: CanvasNode, items: MenuItem[]) => {
    if (editable && (n.type === "text" || isNote(n))) items.push({ label: "Edit", icon: Pencil, run: () => beginEdit(n) })
    if (editable && n.type === "group") items.push({ label: "Rename", icon: Type, run: () => setEditing({ kind: "label", id: n.id }) })
    if (n.type === "file") {
      items.push({ label: "Open", icon: ArrowUpRight, run: () => openNode(n) })
      items.push({ label: "Open in new tab", run: () => openNode(n, true) })
    }
    if (n.type === "link") items.push(...linkItems(n))
    if (editable && n.type === "text") items.push({ label: "Convert to file", icon: FilePlus2, run: () => convertToFile(n) })
  }
  const nodeMenu = (n: CanvasNode): MenuItem[] => {
    const many = sel.size > 1
    const items: MenuItem[] = []
    if (!many) {
      singleMenu(n, items)
    }
    if (editable) {
      items.push({ label: "Colour", icon: Palette, sep: items.length > 0, run: () => {}, items: colourItems() })
      if (many) items.push({ label: "Align", icon: AlignStartVertical, run: () => {}, items: alignItems() })
      items.push({ label: "Create group", icon: GroupIcon, run: () => addGroup() })
      if ([...sel].some((id) => byId.get(id)?.type === "group")) items.push({ label: "Ungroup", icon: Ungroup, run: doUngroup })
    }
    items.push({ label: "Zoom to selection", icon: Scan, sep: !editable && items.length > 0, run: fitSelection })
    if (editable) {
      items.push({ label: "Copy", icon: Copy, sep: true, run: () => { void navigator.clipboard.writeText(selectionText()) } })
      items.push({ label: "Cut", icon: Scissors, run: () => { void navigator.clipboard.writeText(selectionText()); cutSelection() } })
      items.push({ label: "Duplicate", icon: CopyPlus, run: dup })
      items.push({ label: "Delete", icon: Trash2, danger: true, sep: true, run: removeSelected })
    }
    if (!many && n.type === "file" && n.file) items.push(...fileMenu(String(n.file), { inside: true, phone: !isDesktop() }).map((it, i) => (i ? it : { ...it, sep: true })))
    return items
  }
  const edgeMenu = (id: string): MenuItem[] => (editable ? [
    { label: "Edit label", icon: Type, run: () => setEditing({ kind: "edge", id }) },
    { label: "Direction", icon: ArrowLeftRight, run: () => {}, items: directionItems(id) },
    { label: "Colour", icon: Palette, run: () => {}, items: colourItems() },
    { label: "Zoom to selection", icon: Scan, run: fitSelection },
    { label: "Delete", icon: Trash2, danger: true, sep: true, run: removeSelected },
  ] : [{ label: "Zoom to selection", icon: Scan, run: fitSelection }])
  const backgroundMenu = (p: Pt): MenuItem[] => [
    ...(editable ? [
      { label: "Add card", icon: StickyNote, run: () => addCard(p) },
      { label: "Add note or file", icon: FileText, run: () => addFile(p) },
      { label: "Add web page", icon: Globe, run: () => addLink(p) },
      { label: "Add group", icon: GroupIcon, run: () => { setSel(new Set()); addNode({ type: "group", label: "Group", x: Math.round(p.x - 250), y: Math.round(p.y - 180), width: 500, height: 360 }, { edit: true }) } },
      { label: "Paste", icon: ClipboardPaste, sep: true, run: () => pasteFromMenu(p) },
    ] : []),
    { label: "Zoom to fit", icon: Maximize, sep: editable, run: fitAll },
    { label: "Zoom to 100%", run: zoomTo100 },
    ...(editable ? [{ label: "Select all", run: () => { const h = hiddenIn(docRef.current); select(docRef.current.nodes.filter((n) => !h.has(n.id)).map((n) => n.id)) } }] : []),
  ]
  const pendingMenu = useRef<{ at: Pt; node?: string; edge?: string } | null>(null)
  useEffect(() => {
    const m = pendingMenu.current
    if (!m) return
    pendingMenu.current = null
    const n = m.node ? byId.get(m.node) : undefined
    openMenu(m.at, m.edge ? edgeMenu(m.edge) : n ? nodeMenu(n) : [])
  })
  const onContext = (e: MouseEvent) => {
    if (!interactive || typing(e.target)) return
    e.preventDefault()
    e.stopPropagation()
    if (drawing.tool) return
    endEdit()
    const target = e.target instanceof Element ? e.target : e.currentTarget
    const at = { x: e.clientX, y: e.clientY }
    const edgeEl = target.closest<HTMLElement>("[data-canvas-edge], [data-edge-label]")
    if (edgeEl) {
      const id = edgeEl.dataset.canvasEdge ?? edgeEl.dataset.edgeLabel!
      setSelEdge(id); setSel(new Set())
      pendingMenu.current = { at, edge: id }
      setHistory((h) => h + 1)
      return
    }
    const under = nodeUnder(target, e)
    const n = under ? docRef.current.nodes.find((x) => x.id === under) : null
    if (n) {
      if (!sel.has(n.id)) select([n.id])
      pendingMenu.current = { at, node: n.id }
      setHistory((h) => h + 1)
      return
    }
    openMenu(at, backgroundMenu(toWorld(e.clientX, e.clientY)))
  }

  const one = sel.size === 1 ? doc.nodes.find((n) => sel.has(n.id)) : undefined

  const drawn = (n: CanvasNode | undefined) => (n?.collapsed === true ? { ...n, height: COLLAPSED_H } : n)
  const shown = (n: CanvasNode) => !!win && !hidden.has(n.id) && (overlaps(n, win) || sel.has(n.id) || editing?.id === n.id || pages.isLive(n) || web.stays(n) || (!!group && inside(n, group)))
  const groups = scene.nodes.filter((n) => n.type === "group" && shown(n))
  const cards = scene.nodes.filter((n) => n.type !== "group" && !isInk(n) && shown(n))
  const strokes = scene.nodes.filter(isInk).filter(shown)
  const ready = useDrawn(cards, win)
  useEffect(() => web.met(cards))
  const dim = (n: CanvasNode) => !!group && n.id !== group.id && !inside(n, group)
  const aside = hand || !!drawing.tool
  const handles = editable && interactive && !aside && (!drag || drag.kind === "move" || drag.kind === "pan")
  const movingEdge = drag?.kind === "end" ? drag.edge : null
  const linkTool = one?.type === "link" && (web.native || !isPage(one)) ? linkAction(one) : null
  const browseOnly = !editable && !!linkTool && !!one
  const toolbarOn = (editable || browseOnly) && interactive && !aside && !list && !drag && !editing && (sel.size > 0 || !!selEdge)
  const colour = selEdge ? doc.edges.find(e => e.id === selEdge)?.color : doc.nodes.find(n => sel.has(n.id))?.color
  const chooseColour = (c: string | null) => { recolour(c); setColours(false); focusBoard() }
  const quiet = () => { setList(false); setColours(false) }
  const startShow = (id?: string) => {
    if (!id) return setList(true)
    endEdit()
    quiet()
    setHand(false)
    drawing.choose(null)
    select([])
    show.start(id)
    focusBoard()
  }
  const fullScreen = () => void (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen())?.catch(() => {})
  const options = (): MenuItem[] => [
    { label: "Find on canvas", icon: Search, run: findCard },
    ...(slides.length ? [{ label: "Presentation order", icon: ListOrdered, run: () => { setColours(false); setList(true) } }] : []),
    ...(editable ? [
      { label: "Snap to grid", sep: true, checked: snapToGrid, run: () => setSetting({ snapToGrid: !snapToGrid }) },
      { label: "Snap to cards", checked: snapToObjects, run: () => setSetting({ snapToObjects: !snapToObjects }) },
      { label: "File names and frames", checked: framed, run: () => setSetting({ fileFrames: !framed }) },
    ] : []),
  ]
  const edgeOf = (id: string | null) => {
    const e = id ? doc.edges.find((x) => x.id === id) : undefined
    const a = e && drawn(byId.get(e.fromNode)), b = e && drawn(byId.get(e.toNode))
    return e && a && b ? { e, ...edgePath(e, a, b) } : null
  }
  function positionSelection() {
    let at: Parameters<typeof positionBar>[0] = null
    if (toolbarOn && selEdge) {
      const p = edgeOf(selEdge)
      if (p) at = { x: p.mid.x, top: p.mid.y - 12, bottom: p.mid.y + 12 }
    } else if (toolbarOn) {
      const b = bounds(doc.nodes.filter((n) => sel.has(n.id)))
      const named = !framed && doc.nodes.some((n) => n.type === "file" && n.y === b?.y0 && sel.has(n.id))
      if (b) at = { x: (b.x0 + b.x1) / 2, top: b.y0 - (one?.type === "group" || (framed && one?.type === "file") ? 26 : 0), bottom: b.y1, above: named ? 20 : 0 }
    }
    positionBar(at)
  }
  useLayoutEffect(positionSelection)
  if (error !== null && !doc.nodes.length) return <p className="p-4 text-[15px] text-muted-foreground">This canvas couldn't be read{error ? `: ${error}` : ""}. Source mode shows its text.</p>



  return (
    <div ref={box} data-own-clicks tabIndex={embed ? -1 : 0} data-canvas-board={place} data-canvas-nodes={doc.nodes.length} data-canvas-edges={doc.edges.length} data-canvas-selected={sel.size}
      data-drawing={drawing.tool ?? undefined} data-own-hold={drawing.tool ? "" : undefined} data-canvas-dragging={drag ? "" : undefined} data-keeps-keys={group ? "" : undefined}
      data-file-drop={canDrop ? "" : undefined} data-drops={canDrop ? "" : undefined}
      className={cn("absolute inset-0 overflow-hidden bg-background outline-none select-none", !embed && "touch-none",
        (drag?.kind === "pan" || drag?.kind === "move") && drag.moved ? "cursor-grabbing [&_*]:cursor-grabbing" : spacePan || hand ? "cursor-grab" : !drawing.tool && "cursor-default", embed && "pointer-events-none")}
      style={K_ONE}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={(e) => { if (!drawing.cancel(e.pointerId)) cancelDrag() }} onDoubleClick={onDouble} onKeyDown={onKey} onKeyUp={onKeyUp}
      onBlur={(e) => { if (!box.current?.contains(e.relatedTarget)) setSpacePan(false) }}
      onContextMenu={onContext} onClickCapture={web.linkClicked} onDragOver={onDragOver} onDrop={onDrop}>
      <div ref={stage} inert={!!group} className={cn("absolute top-0 left-0 origin-top-left", aside && "pointer-events-none")} data-canvas-stage>
        {groups.map((n) => (
          <Group key={n.id} node={n} selected={sel.has(n.id)} editingLabel={editing?.kind === "label" && editing.id === n.id} dim={dim(n)}
            resizable={handles && one?.id === n.id} onLabel={onGroupLabel} onToggle={editable && interactive ? onGroupToggle : undefined} LabelEditor={LabelEditor} />
        ))}
        <svg className="pointer-events-none absolute top-0 left-0 overflow-visible" width="1" height="1" data-canvas-edges-layer>
          {doc.edges.map((e) => {
            const a = drawn(byId.get(e.fromNode)), b = drawn(byId.get(e.toNode))
            if (!a || !b || hidden.has(a.id) || hidden.has(b.id)) return null
            const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y)
            if (win && !overlaps({ x: x0, y: y0, width: Math.max(a.x + a.width, b.x + b.width) - x0, height: Math.max(a.y + a.height, b.y + b.height) - y0 }, win)) return null
            return <Edge key={e.id} edge={e} from={a} to={b} selected={selEdge === e.id} editingLabel={editing?.kind === "edge" && editing.id === e.id} interactive={interactive} moving={movingEdge === e.id} dim={dim(a) || dim(b)} />
          })}
          {drag?.kind === "connect" && (() => {
            const a = byId.get(drag.from)
            if (!a) return null
            const over = drag.over ? byId.get(drag.over) : null
            const sb = over ? landingSide(over, drag.to, anchor(a, drag.side)) : null
            return <Preview pa={anchor(a, drag.side)} sa={drag.side} pb={over && sb ? anchor(over, sb) : drag.to} sb={sb} />
          })()}
          {drag?.kind === "end" && (() => {
            const p = edgeOf(drag.edge)
            if (!p) return null
            const over = drag.over ? byId.get(drag.over) : null
            const s = over ? landingSide(over, drag.to, drag.end === "to" ? p.pa : p.pb) : null
            const loose = over && s ? anchor(over, s) : drag.to
            const fromHead = p.e.fromEnd === "arrow", toHead = p.e.toEnd !== "none"
            return drag.end === "to"
              ? <Preview pa={p.pa} sa={p.sa} pb={loose} sb={s} start={fromHead} end={toHead} />
              : <Preview pa={p.pb} sa={p.sb} pb={loose} sb={s} start={toHead} end={fromHead} />
          })()}
          {guides.map((g, i) => g.axis === "x"
            ? <line key={i} x1={g.at} x2={g.at} y1={g.a - 20} y2={g.b + 20} stroke="var(--primary)" style={{ strokeWidth: px(1) }} strokeDasharray="4 3" />
            : <line key={i} y1={g.at} y2={g.at} x1={g.a - 20} x2={g.b + 20} stroke="var(--primary)" style={{ strokeWidth: px(1) }} strokeDasharray="4 3" />)}
        </svg>
        {editing?.kind === "edge" && (() => {
          const p = edgeOf(editing.id)
          if (!p) return null
          return <div className="absolute" style={{ left: p.mid.x - 110, top: p.mid.y - 16 }}>
            <LabelEditor value={String(p.e.label ?? "")} className="h-8 w-[220px] rounded-[6px] border border-border bg-card px-2 text-center text-[14px]"
              onDone={(t) => { setEditing(null); focusBoard(); if (t !== String(p.e.label ?? "")) setLabel(p.e.id, t) }} />
          </div>
        })()}
        <WebBoardContext.Provider value={web.board}>
        {cards.map((n) => (
          <Card key={n.id} node={!editable && pages.isLive(n) ? usable(n) : n} browsing={pages.isLive(n)} framed={framed} ready={ready.has(n.id) || sel.has(n.id)}
            moving={movingCard(drag, n.id)} store={store} canvas={path} selected={sel.has(n.id)} editing={(editing?.kind === "text" || editing?.kind === "file") && editing.id === n.id}
            dim={dim(n)} lite={embed} editable={editable} target={(drag?.kind === "connect" || drag?.kind === "end") && drag.over === n.id}
            handles={handles && !movingCard(drag, n.id)} resizable={handles && one?.id === n.id && editing?.id !== n.id} on={events} />
        ))}
        </WebBoardContext.Provider>
        <InkLayer ref={inkLayer} strokes={strokes} selected={sel} moving={(id) => movingCard(drag, id)} dim={dim} interactive={interactive && !aside} />
        {canDrop && <DropPreview id={dropId} />}
        {selEdge && editable && interactive && !drag && !aside && (() => {
          const p = edgeOf(selEdge)
          if (!p) return null
          return ([["from", p.pa], ["to", p.pb]] as const).map(([end, at]) => (
            <div key={end} data-handle={`edge-${end}`} data-for={p.e.id} data-tip="Drag to another card" className="absolute z-[2] cursor-move rounded-full border-primary bg-card canvas-endpoint"
              style={{ left: at.x, top: at.y, width: px(16), height: px(16), borderWidth: px(3), transform: "translate(-50%, -50%)" }} />
          ))
        })()}
        {drag?.kind === "marquee" && (
          <div className="pointer-events-none absolute rounded-[2px] bg-primary/10" data-canvas-marquee
            style={{ left: Math.min(drag.x0, drag.x1), top: Math.min(drag.y0, drag.y1), width: Math.abs(drag.x1 - drag.x0), height: Math.abs(drag.y1 - drag.y0), border: `${px(1)} solid var(--primary)` }} />
        )}
      </div>
      {drawing.tool && <svg ref={wet} className="pointer-events-none absolute inset-0 size-full will-change-transform" data-canvas-wet><g><path d="" strokeLinecap="round" strokeLinejoin="round" /></g></svg>}
      {toolbarOn && (
        <div ref={bar} className="glass absolute top-0 left-0 z-[3] border border-border flex h-10 canvas-actions overflow-x-auto items-center gap-0.5 rounded-[10px] px-1 max-md:h-11" data-canvas-toolbar="selection"
          onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          {browseOnly ? <>
            <Tool {...linkTool} onClick={() => switchPage(one)} />
            <Tool icon={ArrowUpRight} label="Open" onClick={() => openNode(one)} />
          </> : colours ? <>
            <Tool icon={ChevronLeft} label="Back" onClick={() => { setColours(false); focusBoard() }} />
            <Colours value={colour} choose={chooseColour} follow={(c) => follow(coloured(c))} settle={settle} />
          </> : selEdge ? <>
            <Tool icon={ArrowLeftRight} label="Direction" onClick={(e) => menuBelow(e, directionItems(selEdge))} />
            <Tool icon={Type} label="Edit label" onClick={() => setEditing({ kind: "edge", id: selEdge })} />
            <Tool icon={Palette} label="Colour" onClick={() => { setColours(true); focusBoard() }} swatch={colorOf(colour)} />
            <Tool icon={Scan} label="Zoom to selection" onClick={fitSelection} />
            <Tool icon={Trash2} label="Delete" onClick={removeSelected} />
          </> : <>
            {one && (one.type === "text" || isNote(one)) && <Tool icon={Pencil} label="Edit" onClick={() => beginEdit(one)} />}
            {one && linkTool && <Tool {...linkTool} onClick={() => switchPage(one)} />}
            {one?.type === "group" && play.some(s => s.node.id === one.id) && <Tool icon={Presentation} label="Present from here" onClick={() => startShow(one.id)} />}
            {one && (one.type === "file" || one.type === "link") && <Tool icon={ArrowUpRight} label="Open" onClick={(e) => openNode(one, e.metaKey || e.ctrlKey)} />}
            <Tool icon={Palette} label="Colour" onClick={() => { setColours(true); focusBoard() }} swatch={colorOf(colour)} />
            {sel.size > 1 && <Tool icon={AlignStartVertical} label="Align" onClick={(e) => menuBelow(e, alignItems())} />}
            {(sel.size > 1 || (one && one.type !== "group")) && <Tool icon={GroupIcon} label="Create group" onClick={() => addGroup()} />}
            <Tool icon={Scan} label="Zoom to selection" onClick={fitSelection} />
            <Tool icon={Trash2} label="Delete" onClick={removeSelected} />
          </>}
        </div>
      )}
      {!embed && !doc.nodes.length && !drawing.tool && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center p-6 text-center text-[14px] text-muted-foreground">
          {editable ? <div className="flex flex-col items-center gap-2">
            <div className="relative mb-3 h-14 w-20">
              <span className="absolute canvas-back left-0 w-11 rounded-lg border border-teal/40 bg-teal/10" />
              <span className="absolute inset-y-0 right-1 grid w-12 canvas-front place-items-center rounded-lg border border-primary/30 bg-card text-primary shadow-sm"><Plus size={20} /></span>
            </div>
            <strong className="text-[18px] font-semibold text-foreground">Start with a card</strong>
            <span className="canvas-hint">Double-click anywhere or drag a tool from below. Drop a file or paste a link to add it.</span>
          </div> : "An empty canvas."}
        </div>
      )}
      {interactive && <>
        {list && <SlideList slides={slides} editable={editable} onChange={(next) => commit(setSlides(doc, next))}
          onClose={() => { setList(false); focusBoard() }} onStart={startShow} onLocate={(s) => locate(s.node)} />}
        <ZoomBar {...{ zoomBy, zoomTo100, fitAll, zoomLabel, options }} present={slides.length ? () => startShow(play[0]?.node.id) : null} />
        {editable && drawing.tool && <DrawBar drawing={drawing} focus={focusBoard} step={step} canUndo={!!undo.current.length} canRedo={!!redo.current.length} />}
        {editable && !drawing.tool && <EditBar draw={() => draw("pen")} {...{ hand, quiet, step }} setHand={(on) => { setHand(on); focusBoard() }} add={insertTools} canUndo={!!undo.current.length} canRedo={!!redo.current.length} />}
      </>}
      {show.slide && <SlideControls slide={show.slide} index={show.index} count={play.length} jump={(i) => { show.jump(i); focusBoard() }} end={show.end} fullScreen={fullScreen} />}
    </div>
  )
}
