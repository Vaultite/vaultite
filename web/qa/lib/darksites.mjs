import http from "node:http"

const PICTURE = encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="60" height="60" fill="#ff0000"/><rect x="60" width="60" height="60" fill="#ffffff"/></svg>`)
const LIGHT = `<!doctype html><title>Light</title>
<style>body { margin: 0; font: 16px sans-serif; color: #222; background: #fff } header { position: fixed; top: 0; left: 0; right: 0; height: 40px; background: #f6f8fa }
main { padding: 60px 20px; height: 2000px } a { color: #0969da } #pic, #cv, #vid { display: block; margin: 10px 0 }</style>
<header>Header</header><main id="reading"><h1 id="title">A light page</h1><p>Text with <a href="#">a link</a>.</p>
<img id="pic" width="120" height="60" src="data:image/svg+xml,${PICTURE}"><canvas id="cv" width="120" height="60"></canvas><video id="vid" width="120" height="60" muted></video>
<div id="ink" style="font: 40px/1 sans-serif">
<span style="color: transparent">█</span> <span>█</span> <small style="color: #828282">█</small>
<a href="#" style="color: #2a7ae2">█</a> <b style="color: #b22">█</b> <span style="-webkit-text-fill-color: transparent">█</span>
<h2 style="display:inline; font: inherit">█</h2>
</div>
<svg id="diagram" width="160" height="60"><path d="M5 10 H150" style="stroke:black;stroke-width:6;fill:none"/><text x="10" y="44" fill="rgb(0,0,0)">Label</text></svg>
<svg id="icon" width="24" height="24"><path d="M0 0 L24 24" stroke="black" fill="none"/></svg>
<img src="/chart.png" id="chart" width="100" height="50">
</main>
<script>const c = document.getElementById("cv").getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, 120, 60); c.fillStyle = "#000"; c.fillRect(0, 0, 60, 60)</script>`
const NATIVE = `<!doctype html><title>Dark itself</title><meta name="color-scheme" content="light dark">
<style>body { margin: 0; font: 16px sans-serif; background: #fff; color: #222 } @media (prefers-color-scheme: dark) { body { background: #0d1117; color: #e6edf3 } }</style>
<main style="padding: 60px 20px"><h1>Dark of itself</h1><img id="pic" width="120" height="60" src="data:image/svg+xml,${PICTURE}"></main>`
const SLOW_HEAD = `<!doctype html><title>Slow</title><style>body { margin: 0; background: #fff; color: #222; font: 16px sans-serif }</style>`
const SPLASH = `<!doctype html><meta name="theme-color" content="white">
<style>:root { color-scheme: dark; background: white } body { margin: 0; background: #0d1117; min-height: 100vh }
aside { position: fixed; inset: 0; background: white } header { height: 44px; background: white }</style>
<body>`

export async function darkSites(chart) {
  const server = http.createServer((req, res) => {
    if (req.url === "/chart.png") { res.writeHead(200, { "Content-Type": "image/png" }); return res.end(chart()) }
    if (req.url.startsWith("/late")) return void setTimeout(() => { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }); res.end(LIGHT) }, 600)
    if (req.url.startsWith("/isolated")) return void (res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
      "Cross-Origin-Opener-Policy": "same-origin" }), res.end(LIGHT))
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" })
    if (req.url === "/reading") return res.end(LIGHT.replace("background: #fff", "background: #fdfdfd").replace("main {", "main { background: #f6f6ef;"))
    if (req.url.startsWith("/native")) return res.end(NATIVE)
    if (req.url.startsWith("/editor")) return res.end(`<!doctype html><title>Editor</title><body class="editor" style="margin: 0"><main style="padding: 60px 20px; height: 2000px"><h1>Editor</h1></main>`)
    if (req.url.startsWith("/framed")) return res.end(`<!doctype html><style>body { margin: 0; background: #fff }</style><iframe id="fr" src="http://[::1]:${PORT}/inner" style="border: 0; width: 600px; height: 300px; margin: 60px 20px"></iframe>`)
    if (req.url.startsWith("/inner")) return res.end(`<!doctype html><style>body { margin: 0; background: #fff; color: #222 }</style><p>Another site's frame</p>`)
    if (req.url.startsWith("/splash")) {
      res.write(SPLASH)
      setTimeout(() => res.write("<aside>Loading</aside>"), 300)
      return setTimeout(() => res.end(`<script>document.querySelector("aside").remove()</script><header>Inbox</header>`), 900)
    }
    if (req.url.startsWith("/slow")) { res.write(SLOW_HEAD); setTimeout(() => res.end(`<main style="padding: 60px 20px; height: 2000px"><h1>Slow</h1><p>Words.</p></main>`), 900); return }
    res.end(LIGHT)
  })
  // (on every address: [::1] is another site to 127.0.0.1, so its frame is a process of its own)
  await new Promise((ok, fail) => { server.once("error", fail); server.listen(0, ok) })
  const PORT = server.address().port
  return { server, PORT }
}
