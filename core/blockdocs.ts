import { type BlockDecls, optionText } from "./blocks.ts"

export function blocksDoc(decls: BlockDecls): string {
  const names = Object.keys(decls)
  if (!names.length) return ""
  const lines = [names.length > 1 ? "Blocks:" : "Block:"]
  const uses = new Map<string, string[]>()
  for (const n of names) {
    for (const [key, option] of Object.entries(decls[n].options ?? {})) {
      const text = optionText(key, option)
      if (!uses.has(text)) uses.set(text, [])
      uses.get(text)!.push(n)
    }
  }
  for (const n of names) {
    lines.push(`- \`${n}\`: ${decls[n].description}`)
    for (const [text, blocks] of uses) if (blocks.length === 1 && blocks[0] === n) lines.push(`  - ${text}`)
  }
  for (const [text, blocks] of uses) {
    if (blocks.length > 1) lines.push(`- For ${blocks.length === names.length ? "all blocks above" : blocks.join(", ")}: ${text}`)
  }
  return lines.join("\n")
}
