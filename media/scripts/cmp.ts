// Two folders of PNGs compared pixel by pixel: how many pixels differ in each, and where (a bounding box).
import fs from "node:fs"
const { decodePng } = await import("/Users/lucas/Documents/personal/Projects/vaultite-jc17ud1w/plugins/core/terminal/termd/png.ts")
const [a, b] = process.argv.slice(2)
let same = 0
for (const f of fs.readdirSync(a).filter((f) => f.endsWith(".png")).sort()) {
  const x = decodePng(fs.readFileSync(`${a}/${f}`), 1 << 28), y = fs.existsSync(`${b}/${f}`) ? decodePng(fs.readFileSync(`${b}/${f}`), 1 << 28) : null
  if (!x || !y || x.width !== y.width || x.height !== y.height) { console.log(`${f}: size or missing`); continue }
  let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1
  const c = x.channels
  for (let p = 0; p < x.width * x.height; p++) {
    let d = false
    for (let k = 0; k < c; k++) if (x.data[p * c + k] !== y.data[p * c + k]) d = true
    if (d) { n++; const px = p % x.width, py = Math.floor(p / x.width); x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py) }
  }
  if (n) console.log(`${f}: ${n} pixels in ${x0},${y0} to ${x1},${y1}`); else same++
}
console.log(`identical: ${same}`)
