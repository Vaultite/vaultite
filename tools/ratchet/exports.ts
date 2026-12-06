import { z } from "zod"
import type { Finding } from "./lint.ts"

const PLUGIN_API_FILES = new Set(["web/src/api.ts", ...["plugins", "vault", "client", "timeline", "agents", "layout"].map((m) => `core/${m}.ts`)])
const A_PLUGINS_ENTRY_IS_READ_BY_ITS_EXPORTS_NAMES = /^(plugins|examples|bundles)\/.*\/(plugin|index|import|cli)\.tsx?$/
const MADE_UP_PLUGINS_AND_WHAT_OTHER_REPOSITORIES_TESTS_IMPORT = /^tools\/(fixtures\/|test\/agentkit\.ts$)/
const NAMES_THINGS = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/

const DECLARED = /^export\s+(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:const|let|var|function\*?|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/
const LISTED = /^export\s+(?:type\s+)?\{([^}]*)\}\s*(from\b)?/
const WORD = /[A-Za-z_$][\w$]*/g

function exportedOn(line: string): string[] {
  const declared = DECLARED.exec(line)
  if (declared) return [declared[1]]
  const listed = LISTED.exec(line)
  if (!listed || listed[2]) return []
  return listed[1].split(",").flatMap((part) => { const name = part.trim().split(/\s+as\s+/).pop()?.replace(/^type\s+/, ""); return name && name !== "default" ? [name] : [] })
}

export const RULE = "vaultite(export-no-other-file-names)"
const MESSAGE = "No other file names this export. Two fixes: drop `export` when its own file uses it, or delete it when nothing does. A plugin's public module is listed in its manifest's `exports`."

const Exporting = z.object({ exports: z.array(z.string()).catch([]) })
function modulesOtherPluginsImport(files: Map<string, string>) {
  const out = new Set<string>()
  for (const [file, text] of files) {
    if (!file.endsWith("/manifest.json") || !text.includes('"exports"')) continue
    const read = Exporting.safeParse(JSON.parse(text))
    for (const name of read.success ? read.data.exports : []) for (const ext of [".ts", ".tsx"]) out.add(`${file.slice(0, -"manifest.json".length)}${name}${ext}`)
  }
  return out
}

export function exportsNoOtherFileNames(files: Map<string, string>, leftAsReleased: string[] = []): Finding[] {
  const offered = modulesOtherPluginsImport(files)
  const filesNaming = new Map<string, number>()
  const code = [...files].filter(([file]) => NAMES_THINGS.test(file))
  for (const [, text] of code) for (const word of new Set(text.match(WORD))) filesNaming.set(word, (filesNaming.get(word) ?? 0) + 1)
  const out: Finding[] = []
  for (const [file, text] of code) {
    if (!/\.tsx?$/.test(file) || file.endsWith(".d.ts") || leftAsReleased.some((d) => file.startsWith(d)) || MADE_UP_PLUGINS_AND_WHAT_OTHER_REPOSITORIES_TESTS_IMPORT.test(file) || PLUGIN_API_FILES.has(file) || offered.has(file) || A_PLUGINS_ENTRY_IS_READ_BY_ITS_EXPORTS_NAMES.test(file)) continue
    for (const [i, line] of text.split("\n").entries()) {
      if (!line.startsWith("export")) continue
      for (const name of exportedOn(line)) if (filesNaming.get(name) === 1) out.push({ rule: RULE, file, line: i + 1, text: `${file}: ${name}`, weight: 1, message: MESSAGE })
    }
  }
  return out
}
