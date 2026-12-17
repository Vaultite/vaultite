export const palettes = [
  { name: "Vault", background: "var(--vault-background)", text: "var(--vault-foreground)", links: "var(--vault-primary)" },
  { name: "Paper", background: "#fbf3e2", text: "#413327", links: "#a84b2b" },
  { name: "Sage", background: "#eaf1e8", text: "#243e36", links: "#196953" },
  { name: "Ink", background: "#20232d", text: "#e7e6ed", links: "#aabfff" },
]
export const fonts = {
  Site: "",
  Sans: "system-ui, sans-serif",
  Serif: "Georgia, serif",
  Mono: "ui-monospace, monospace",
}
const prose = "body, article, p, li, blockquote"
const headings = prose + ", h1, h2, h3, h4, h5, h6"
const fields = [
  ["background", "html, body, main, article", "background-color"],
  ["text", headings, "color"],
  ["links", "a, a *", "color"],
  ["font", headings, "font-family"],
  ["size", prose, "font-size"],
  ["spacing", prose, "line-height"],
  ["width", "article, main:not(:has(article))", "max-width"],
] as const
type Key = typeof fields[number][0]
type Values = Partial<Record<Key, string>>
const start = "/* Vaultite visual style */"
const end = "/* End visual style */"

function rule(key: Key, value: string) {
  const [, target, property] = fields.find(([k]) => k === key)!
  const center = key === "width" ? " margin-inline: auto;" : ""
  return `${target} { ${property}: ${value};${center} }`
}

function supported(key: Key, value: string) {
  if (key === "font") return Object.values(fonts).includes(value)
  if (key === "spacing") return /^\d+(\.\d+)?$/.test(value)
  if (key === "size" || key === "width") return /^\d+px$/.test(value)
  return /^#[\da-f]{6}$/i.test(value) || value === palettes[0][key]
}

function read(line: string): [Key, string] | undefined {
  const value = line.slice(line.indexOf(": ", line.indexOf("{")) + 2, line.indexOf(";"))
  for (const [key] of fields) {
    if (rule(key, value) === line && supported(key, value)) return [key, value]
  }
}

function section(css: string) {
  const at = css.lastIndexOf(start)
  const stop = css.indexOf(end, at)
  if (at < 0 || stop < 0) return { before: css, lines: [], after: "" }
  const lines = css.slice(at + start.length, stop).replace(/^\n|\n$/g, "").split("\n")
  return { before: css.slice(0, at), lines, after: css.slice(stop + end.length).replace(/^\n/, "") }
}

export function controls(css: string) {
  const values: Values = {}
  for (const line of section(css).lines) {
    const pair = read(line)
    if (pair) values[pair[0]] = pair[1]
  }
  return values
}

export function adjust(css: string, changes: Values) {
  const { before, lines, after } = section(css)
  const keep = lines.filter((line) => {
    const pair = read(line)
    return !pair || !(pair[0] in changes)
  })
  for (const [key] of fields) {
    const value = changes[key]
    if (value) keep.push(rule(key, value))
  }
  if (!keep.length) return before + after
  const gap = before && !before.endsWith("\n") ? "\n" : ""
  return before + gap + [start, ...keep, end, ""].join("\n") + after
}

export const resetVisual = (css: string) => adjust(css, Object.fromEntries(fields.map(([k]) => [k, ""])))
