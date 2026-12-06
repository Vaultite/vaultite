// Builds icons.js from the app's own lucide-react (node design/vaulty-log/reference/make-icons.mjs from the repo root).
import { readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import path from "node:path"
const here = path.dirname(fileURLToPath(import.meta.url))
const dir = path.join(here, "../../../node_modules/lucide-react/dist/esm/icons")
const names = ["mic","arrow-up","arrow-down","plus","paperclip","maximize-2","ellipsis","chevron-right","chevron-down","chevron-left","corner-down-right","check","circle-check","circle-dot","circle-pause","circle-alert","circle-stop","circle-dashed","loader-circle","search","list-filter","file-text","pencil","crosshair","mouse-pointer-2","square-terminal","cloud","x","at-sign","message-circle","arrow-up-right","smartphone","git-pull-request","panel-right","panel-left","folder","hash","audio-lines","laptop","settings","chart-column","download","brain","sliders-horizontal","messages-square","list","link","copy","sparkles","undo-2","bell","inbox","calendar","house","clock"]
const out = {}
for (const n of names) {
  const src = readFileSync(path.join(dir, `${n}.mjs`), "utf8")
  const data = src.slice(src.indexOf("const __iconData = ") + 19, src.indexOf("};", src.indexOf("const __iconData")) + 1)
  const arr = Function(`return ${data}`)().node
  out[n] = arr.map(([tag, a]) => `<${tag} ${Object.entries(a).filter(([k]) => k !== "key").map(([k, v]) => `${k}="${v}"`).join(" ")}/>`).join("")
}
writeFileSync(path.join(here, "icons.js"), `// lucide ${JSON.parse(readFileSync(path.join(dir, "../../../package.json"), "utf8")).version} (ISC), from the app's node_modules by make-icons.mjs\nwindow.ICONS = ${JSON.stringify(out, null, 0)}\n`)
console.log(Object.keys(out).length)
