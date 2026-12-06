import { type Extension, Prec, RangeSetBuilder, StateEffect, type Text } from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, keymap, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view"
import { share } from "@vaultite"
import { accept, answer, bump, type Comment, getState, sayFocus, subscribe, tintOf, views } from "./client"
import { decide, proposals } from "./proposed"
import { nearest } from "./text"

class Ghost extends WidgetType {
  readonly text: string
  readonly tint: string
  constructor(text: string, tint: string) { super(); this.text = text; this.tint = tint }
  eq(o: Ghost) { return o.text === this.text && o.tint === this.tint }
  toDOM() {
    const s = document.createElement("span")
    s.className = "cm-comment-ins"
    s.style.setProperty("--c", this.tint)
    s.textContent = this.text
    return s
  }
  ignoreEvent() { return false }
}

function placeOf(doc: Text, n: { line?: number; find?: string }): { from: number; to: number } | null {
  if (n.find) {
    const i = nearest(doc.toString(), n.find, n.line)
    return i < 0 ? null : { from: i, to: i + n.find.length }
  }
  if (!n.line) return null
  const l = doc.line(Math.max(1, Math.min(n.line, doc.lines)))
  return { from: l.from, to: l.from }
}

const litOf = (c: Pick<Comment, "by" | "tint" | "agent">) => (c.by === "user" ? "var(--yellow)" : c.tint ? `var(--${c.tint})` : tintOf(c.agent))

function decorate(view: EditorView, path: string): DecorationSet {
  const st = getState(), draft = st.draft?.path === path ? st.draft : null
  const mine = st.comments.filter((c) => c.path === path && c.kind !== "proposal")
  if (!mine.length && !draft) return Decoration.none
  const marks: { from: number; to: number; deco: Decoration }[] = []
  const doc = view.state.doc
  const anchor = (id: string, p: { from: number; to: number }, tint: string) => {
    const line = doc.lineAt(p.from)
    const r = p.to > p.from ? p : { from: line.from + (line.text.length - line.text.trimStart().length), to: line.to }
    if (r.to > r.from) marks.push({ ...r, deco: Decoration.mark({ class: "cm-comment-anchor", attributes: { style: `--c: ${tint}`, "data-comment-mark": id } }) })
    else marks.push({ from: line.from, to: line.from, deco: Decoration.line({ class: "cm-comment-line", attributes: { style: `--c: ${tint}` } }) })
  }
  if (draft) { const p = placeOf(doc, draft); if (p) anchor("draft", p, litOf({ by: share ? "guest" : "user", agent: share?.guest ?? "" })) }
  for (const c of mine) {
    const p = placeOf(doc, c)
    if (!p) continue
    if (c.kind === "comment") { anchor(c.id, p, litOf(c)); continue }
    const style = `--c: ${tintOf(c.agent)}`
    if (c.id === st.picked) {
      const a = doc.lineAt(p.from), b = doc.lineAt(p.to)
      for (let l = a.number; l <= b.number; l++) marks.push({ from: doc.line(l).from, to: doc.line(l).from, deco: Decoration.line({ class: "cm-comment-picked", attributes: { style } }) })
    }
    if (p.to === p.from) {
      const line = doc.lineAt(p.from)
      marks.push({ from: line.from, to: line.from, deco: Decoration.line({ class: "cm-comment-line", attributes: { style } }) })
      continue
    }
    marks.push({ ...p, deco: Decoration.mark({ class: "cm-comment-del", attributes: { style } }) })
    if (c.replace) marks.push({ from: p.to, to: p.to, deco: Decoration.widget({ widget: new Ghost(c.replace, tintOf(c.agent)), side: 1 }) })
  }
  marks.sort((a, b) => a.from - b.from || a.to - b.to)
  const b = new RangeSetBuilder<Decoration>()
  for (const m of marks) b.add(m.from, m.to, m.deco)
  return b.finish()
}

function suggestionAt(view: EditorView, path: string): Comment | null {
  const head = view.state.doc.lineAt(view.state.selection.main.head).number
  for (const c of getState().comments) {
    if (c.kind !== "suggestion" || c.path !== path) continue
    const p = placeOf(view.state.doc, c)
    if (p && head >= view.state.doc.lineAt(p.from).number && head <= view.state.doc.lineAt(p.to).number) return c
  }
  return null
}

const refresh = StateEffect.define<null>()
function marks(path: string) {
  return ViewPlugin.fromClass(class {
    decorations: DecorationSet
    stop: () => void
    height = 0
    readonly view: EditorView
    constructor(view: EditorView) {
      this.view = view
      this.decorations = decorate(view, path)
      views.set(view, path)
      bump()
      this.stop = subscribe(() => requestAnimationFrame(() => { if (view.dom.isConnected) view.dispatch({ effects: refresh.of(null) }) }))
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.transactions.some((t) => t.effects.some((e) => e.is(refresh)))) this.decorations = decorate(u.view, path)
      const was = u.startState.selection.main, now = u.state.selection.main
      const moved = u.selectionSet && (!was.empty || !now.empty || u.startState.doc.lineAt(was.head).number !== u.state.doc.lineAt(now.head).number)
      const tall = u.view.contentHeight !== this.height
      this.height = u.view.contentHeight
      if (tall || (u.viewportChanged && !u.docChanged) || u.focusChanged || moved) bump()
      if (u.focusChanged || u.selectionSet) {
        if (u.view.hasFocus) sayFocus({ path, line: u.state.doc.lineAt(u.state.selection.main.head).number })
      }
    }
    destroy() { this.stop(); views.delete(this.view); bump() }
  }, { decorations: (v) => v.decorations })
}

const theme = EditorView.baseTheme({
  ".cm-comment-anchor": { backgroundColor: "color-mix(in srgb, var(--c) 18%, transparent)", borderRadius: "2px", transition: "background-color .2s, box-shadow .2s" },
  ".cm-comment-line": { boxShadow: "inset 2px 0 0 color-mix(in srgb, var(--c) 70%, transparent)" },
  ".cm-comment-picked": { backgroundColor: "color-mix(in srgb, var(--c) 13%, transparent)", transition: "background-color .3s" },
  ".cm-comment-del": { textDecoration: "line-through", textDecorationColor: "var(--c)", textDecorationThickness: "2px", opacity: ".6" },
  ".cm-comment-ins": { color: "var(--c)", backgroundColor: "color-mix(in srgb, var(--c) 12%, transparent)", borderRadius: "3px", padding: "0 2px", marginLeft: "2px",
    animation: "cm-comment-in .3s ease-out" },
  "@keyframes cm-comment-in": { from: { backgroundColor: "transparent" } },
})

export function commentsExtension(path: string): Extension {
  const keys = Prec.high(keymap.of([
    { key: "Tab", run: (v) => { const c = suggestionAt(v, path); if (!c) return decide(v, path, "accept"); void accept(c); return true } },
    { key: "Escape", run: (v) => { const c = suggestionAt(v, path); if (c) { answer(c.id, "reject"); return true } return decide(v, path, "reject") } },
  ]))
  return [marks(path), proposals(path), keys, theme]
}
