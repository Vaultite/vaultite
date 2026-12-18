import { colorOf, styleOf, type CanvasNode } from "./codec"
import { isImage, tint } from "./look"

type State = { framed: boolean; known: boolean; target: boolean; moving: boolean }

export function frameOf(n: CanvasNode, { framed, known, target, moving }: State) {
  const c = colorOf(n.color), border = styleOf(n, "border"), dash = border === "dashed" ? "6 4" : border === "dotted" ? "0 5" : undefined
  const plain = n.type === "file" && !framed && !c && !dash
  const bare = plain && known && isImage(String(n.file ?? ""))
  const edge = border !== "invisible" && !plain
  return {
    ink: target ? "var(--primary)" : edge ? c ?? "var(--border)" : "transparent",
    background: bare ? "transparent" : tint(c, 10),
    shadow: moving && !bare ? "shadow-xl" : edge && !moving ? "shadow-[0_1px_3px_rgb(0_0_0/0.08)]" : "",
    borderStyle: dash && border, dash,
  }
}
