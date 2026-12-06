import { notify } from "@vaultite"
import { type Comment, viewOf } from "./client.ts"
import { changeAt } from "./text.ts"

export const unsent = () => { notify("Couldn't send it: not connected to the server. Try again in a moment", { kind: "error", id: "comments-unsent" }) }
export const cut = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
export const DRAFT = "draft"
export const coarse = matchMedia("(pointer: coarse)")

export function stepTo(c: Comment, dir: 1 | -1) {
  const v = c.path ? viewOf(c.path) : null
  if (!v) return
  const text = v.state.doc.toString(), head = v.state.selection.main.head
  const at = (c.changes ?? []).filter((x) => !x.intent && !x.stale).map((x) => changeAt(text, x)).filter((i) => i >= 0).map((i) => v.state.doc.lineAt(i).from).sort((a, b) => a - b)
  if (!at.length) return
  const to = dir > 0 ? at.find((x) => x > head) ?? at[0] : [...at].reverse().find((x) => x < head) ?? at[at.length - 1]
  v.dispatch({ selection: { anchor: to }, scrollIntoView: true })
  v.focus()
}

export const proposes = (c: Comment) => ((c.changes ?? []).some((x) => !x.intent) ? "proposes" : "is writing")

const shallow = (x: unknown, y: unknown) => !!x && !!y && typeof x === "object" && typeof y === "object"
  && Object.keys(x).length === Object.keys(y).length && Object.entries(x).every(([k, v]) => Object.is(v, (y as Record<string, unknown>)[k]))
export const sameProps = <P extends object>(a: P, b: P) => Object.entries(b).every(([k, v]) => typeof v === "function" || Object.is((a as Record<string, unknown>)[k], v) || shallow((a as Record<string, unknown>)[k], v))
