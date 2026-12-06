import { EditorState, type Extension } from "@codemirror/state"
import { keymap, type Command, type KeyBinding } from "@codemirror/view"

export function boundKeys(ext: Extension, platform: "mac" | "win" | "linux", appNameOf: (plusJoinedKeys: string) => string): Map<string, Command[]> {
  const out = new Map<string, Command[]>()
  let bindings: readonly KeyBinding[] = []
  try { bindings = EditorState.create({ extensions: ext }).facet(keymap).flat() } catch { return out }
  for (const b of bindings) {
    const keys = b[platform] ?? b.key, run = b.run
    if (!keys || keys.includes(" ") || !run) continue
    const step = appNameOf(keys.replace(/-(?!$)/g, "+"))
    out.set(step, [...(out.get(step) ?? []), run])
  }
  return out
}
