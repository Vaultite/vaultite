// Vaulty's face, from design/companion-vaulty (reference/pixel-gem-2d.html, model.js): the 28-cell pixel gem, its facet
// shades and eyes, drawn with a transparent background and cropped to the gem and its outline (18 x 17 cells).
// <canvas data-vaulty="awake|up|happy" data-cell="1"> : one cell per CSS px is crisp at 2x (2 device px a cell).
(() => {
  const F = { tl: [[95,150],[150,98],[218,103],[207,140],[108,165]], top: [[218,103],[378,123],[422,180],[330,245],[237,166],[207,140]],
    left: [[82,175],[95,150],[108,165],[130,262],[152,352],[97,350]], ctr: [[108,165],[207,140],[237,166],[330,245],[318,328],[152,352],[130,262]],
    right: [[422,180],[430,226],[390,327],[318,328],[330,245]], bd: [[152,352],[318,328],[178,413]], bot: [[318,328],[390,327],[349,363],[178,413]],
    bl: [[97,350],[152,352],[178,413],[110,382]] }
  const OUT = [[82,175],[95,150],[150,98],[218,103],[378,123],[422,180],[430,226],[390,327],[349,363],[178,413],[110,382],[97,350]]
  const SHADE = { tl: "#b5f2e8", left: "#7fe7d8", top: "#3fcfbc", ctr: "#3fcfbc", bl: "#2fb8a6", right: "#23998b", bot: "#23998b", bd: "#1a7d71" }
  const OUTLINE = "#061014", EYE = "#0b1a1f", SHINE = "#ffffff"
  const inP = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > y) != (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c } return c }
  const N = 28, s = 16 / 348, ox = (N - 348 * s) / 2 - 82 * s, oy = (N - 315 * s) / 2 - 98 * s + 0.5
  const G = [...Array(N)].map(() => Array(N).fill(null))
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const X = (i + 0.5 - ox) / s, Y = (j + 0.5 - oy) / s; if (inP(X, Y, OUT)) { const k = Object.keys(F).find((k) => inP(X, Y, F[k])) || "ctr"; G[j][i] = SHADE[k] } }
  for (let pass = 0; pass < 2; pass++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (G[j][i] && [[1,0],[-1,0],[0,1],[0,-1]].filter(([a, b]) => G[j + b]?.[i + a]).length <= 1) G[j][i] = null
  const eyes = {
    awake: () => { const m = {}; for (const ex of [11, 14]) { for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) m[`${ex + a},${14 + b}`] = EYE; m[`${ex + 1},14`] = SHINE } return m },
    up: () => { const m = {}; for (const ex of [12, 15]) { for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) m[`${ex + a},${13 + b}`] = EYE; m[`${ex + 1},13`] = SHINE } return m },
    happy: () => { const m = {}; for (const ex of [10, 14]) { m[`${ex},16`] = EYE; m[`${ex + 1},15`] = EYE; m[`${ex + 2},16`] = EYE } return m },
  }
  function draw(canvas) {
    const face = eyes[canvas.dataset.vaulty] ? canvas.dataset.vaulty : "awake", cell = Number(canvas.dataset.cell || 1)
    const px = []
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      if (G[j][i]) px.push([i, j, G[j][i]])
      else if ([[1,0],[-1,0],[0,1],[0,-1]].some(([a, b]) => G[j + b]?.[i + a])) px.push([i, j, OUTLINE])
    }
    const e = eyes[face]()
    const xs = px.map((p) => p[0]), ys = px.map((p) => p[1])
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 + 1, h = Math.max(...ys) - y0 + 1
    const dpr = devicePixelRatio || 1, k = Math.round(cell * dpr)
    canvas.width = w * k; canvas.height = h * k
    canvas.style.width = `${(w * k) / dpr}px`; canvas.style.height = `${(h * k) / dpr}px`
    const x = canvas.getContext("2d")
    for (const [i, j, c] of px) { x.fillStyle = e[`${i},${j}`] || c; x.fillRect((i - x0) * k, (j - y0) * k, k, k) }
  }
  window.drawVaulty = (root = document) => root.querySelectorAll("canvas[data-vaulty]").forEach(draw)
})()
