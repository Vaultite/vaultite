import { diffLines } from "../../../core/linediff.ts"

export function nearest(text: string, find: string, line?: number) {
  if (!find) return -1
  let best = -1, bestD = Infinity
  for (let i = text.indexOf(find); i >= 0; i = text.indexOf(find, i + 1)) {
    const d = line ? Math.abs(text.slice(0, i).split("\n").length - line) : 0
    if (d < bestD) { best = i; bestD = d }
    if (!line) break
  }
  return best
}

// Yjs turns each half of a split surrogate pair into U+FFFD.
export function span(a: string, b: string): [number, number] {
  const low = (s: string, i: number) => { const c = s.charCodeAt(i); return c >= 0xdc00 && c <= 0xdfff }
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  if (head > 0 && (low(a, head) || low(b, head))) head--
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  if (tail > 0 && (low(a, a.length - tail) || low(b, b.length - tail))) tail--
  return [head, tail]
}

export type Change = { id: string; find: string; text: string; line: number; intent?: string; stale?: boolean }

export const changeAt = (text: string, c: Pick<Change, "find" | "line">) => (c.find ? nearest(text, c.find, c.line) : text ? -1 : 0)

const linesOf = (s: string): string[] => s.match(/[^\n]*\n|[^\n]+$/g) ?? []

export function changesOf(cur: string, next: string, newId: () => string): Change[] {
  const a = linesOf(cur), b = linesOf(next), out: Change[] = []
  for (const [tag, i1, i2, j1, j2] of diffLines(a, b)) {
    if (tag === "equal") continue
    let find = a.slice(i1, i2).join(""), text = b.slice(j1, j2).join(""), line = i1 + 1
    if (!find && i1 > 0) {
      find = a[i1 - 1]!; line = i1
      text = find.endsWith("\n") ? find + text : `${find}\n${text.replace(/\n$/, "")}`
    } else if (!find && a.length) { find = a[0]!; text += find }
    out.push({ id: newId(), find, text, line })
  }
  return out
}

export function tally(c: Pick<Change, "find" | "text">) {
  const [a, b] = [c.find, c.text].map((s) => linesOf(s))
  const gone = a.filter((l) => !b.includes(l)).length, come = b.filter((l) => !a.includes(l)).length
  return { come, gone }
}

export const linesIn = (s: string) => linesOf(s).length
