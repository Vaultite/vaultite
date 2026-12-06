// compare two folders of PNGs pixel by pixel
import fs from "node:fs"
import { PNG } from "/Users/lucas/Documents/personal/Projects/vaultite-jc17ud1w/node_modules/pngjs/lib/png.js"
const [a, b] = process.argv.slice(2)
let same = 0, diff = []
for (const f of fs.readdirSync(a).filter((f) => f.endsWith(".png"))) {
  if (!fs.existsSync(`${b}/${f}`)) { diff.push(`${f} missing`); continue }
  const x = PNG.sync.read(fs.readFileSync(`${a}/${f}`)), y = PNG.sync.read(fs.readFileSync(`${b}/${f}`))
  if (x.width !== y.width || x.height !== y.height) { diff.push(`${f} size`); continue }
  let n = 0; for (let i = 0; i < x.data.length; i++) if (x.data[i] !== y.data[i]) n++
  if (n) diff.push(`${f} ${n} bytes`); else same++
}
console.log(`${same} identical, ${diff.length} differ`); for (const d of diff) console.log(" ", d)
