import type { VaultTest } from "./harness.ts"

export default async ($: VaultTest) => {
  const { api, check, read, write } = $
  const { board } = $.vars
  // ---------- Canvas: JSON Canvas files; read as text; written back keeping what the app doesn't know ----------
  const { parseCanvas, writeCanvas, canvasMarkdown } = await import("../../../plugins/core/canvas/codec.ts")
  const [, ctext] = await api("GET", "render?path=Graph test/Board.canvas")
  check("canvas: render gives its cards, files as links, and connections", ctext.startsWith("# Board\n") && ctext.includes("- Web page: <https://example.com>") && ctext.includes("### Plan (green)") && ctext.includes("- Card (red): Start with [[Far]]") && ctext.includes("- File: [[Graph test/Spoke one]]") && ctext.includes('"Start with [[Far]]" → [[Graph test/Spoke one]]: then'), ctext)
  write("Graph test/Embeds a board.md", "Look:\n\n![[Board.canvas]]\n")
  const [, etext] = await api("GET", "render?path=Graph test/Embeds a board.md")
  check("canvas: an embedded canvas reads as its text", etext.includes("**Graph test/Board.canvas**") && etext.includes("Start with [[Far]]"), etext)
  const boardText = read("Graph test/Board.canvas")
  const cdoc = parseCanvas(boardText)
  check("canvas: written back unchanged when nothing changed", writeCanvas(cdoc, boardText) === boardText)
  cdoc.nodes[1] = { ...cdoc.nodes[1], x: 40.4 }
  const moved = JSON.parse(writeCanvas(cdoc, boardText))
  check("canvas: a change keeps unknown keys on the file, nodes and edges", moved.custom.keep === true && moved.nodes[0].mine === "kept" && moved.edges[0].extra === 1 && moved.nodes[1].x === 40, moved)
  check("canvas: keeps the file's indent (tabs)", writeCanvas(cdoc, boardText).includes('\n\t"nodes"') && writeCanvas(cdoc, JSON.stringify(board, null, 2)).includes('\n  "nodes"'))
  check("canvas: an empty file is an empty canvas; not JSON throws", parseCanvas("").nodes.length === 0 && (() => { try { parseCanvas("{nope"); return false } catch { return true } })())
  check("canvas: an empty canvas as text says so", canvasMarkdown('{"nodes":[],"edges":[]}') === "_An empty canvas._")
  {
    const { hiddenIn } = await import("../../../plugins/core/canvas/codec.ts")
    const fold = { nodes: [{ id: "g", type: "group", label: "Later", x: 0, y: 0, width: 400, height: 300, collapsed: true }, { id: "in", type: "text", text: "Inside", x: 20, y: 60, width: 100, height: 60 },
      { id: "out", type: "text", text: "Outside", x: 500, y: 0, width: 100, height: 60 }], edges: [] }
    check("canvas fold: a collapsed group hides what's inside it, nothing else", [...hiddenIn(fold)].join() === "in" && hiddenIn({ ...fold, nodes: fold.nodes.map((n) => ({ ...n, collapsed: undefined })) }).size === 0)
    const { unfoldOnDrop } = await import("../../../plugins/core/canvas/codec.ts")
    const moved = { ...fold, nodes: fold.nodes.map((n) => (n.id === "out" ? { ...n, x: 200, y: 100 } : n)) }
    check("canvas fold: a card dropped onto a folded group unfolds it; moving the folded group doesn't", unfoldOnDrop(fold, moved).nodes[0].collapsed === undefined &&
      unfoldOnDrop(fold, { ...fold, nodes: fold.nodes.map((n) => (n.id === "out" ? n : { ...n, x: n.x + 10 })) }).nodes[0].collapsed === true)
    check("canvas fold: the text says it's collapsed and still lists its cards", canvasMarkdown(JSON.stringify(fold)).includes("### Later (collapsed)\n\n- Card: Inside"), canvasMarkdown(JSON.stringify(fold)))
  }
  {
    const { styleOf, withStyle } = await import("../../../plugins/core/canvas/codec.ts")
    const n = { id: "a", type: "text", x: 0, y: 0, width: 1, height: 1, styleAttributes: { shape: "diamond", other: 1 } }
    check("canvas styles: shapes and line styles read, unknown ones are none, setting one keeps the rest", styleOf(n, "shape") === "diamond" && styleOf({ styleAttributes: { shape: "hexagon" } }, "shape") === "" &&
      JSON.stringify(withStyle(n, "border", "dashed").styleAttributes) === '{"shape":"diamond","other":1,"border":"dashed"}' && !("styleAttributes" in withStyle({ styleAttributes: { path: "dotted" } }, "path", "")))
    const styled = canvasMarkdown(JSON.stringify({ nodes: [{ id: "a", type: "text", text: "Start", x: 0, y: 0, width: 1, height: 1, color: "4", styleAttributes: { shape: "pill" } },
      { id: "b", type: "text", text: "End", x: 0, y: 0, width: 1, height: 1 }], edges: [{ id: "e", fromNode: "a", toNode: "b", styleAttributes: { path: "dotted" } }] }))
    check("canvas styles: in the text, a card's shape and an arrow's dashes", styled.includes("- Card (green, pill): Start") && styled.includes("(dotted line)"), styled)
    const { slidesOf } = await import("../../../plugins/core/canvas/present.ts")
    const g = (id: string, x: number, y: number) => ({ id, type: "group", x, y, width: 100, height: 100 })
    const nodes = [g("c", 0, 300), g("a", 400, 0), g("b", 0, 0), { id: "t", type: "text", x: 0, y: 0, width: 10, height: 10 }, g("d", 200, 20)]
    const ids = (edges: { fromNode: string; toNode: string }[]) => slidesOf({ nodes, edges: edges.map((e, i) => ({ id: `e${i}`, ...e })) }).map((n) => n.id).join("")
    check("canvas present: groups are the slides, in reading order", ids([]) === "bdac", ids([]))
    check("canvas present: arrows between groups give the order, the rest follow in reading order", ids([{ fromNode: "c", toNode: "a" }, { fromNode: "a", toNode: "b" }]) === "cabd" &&
      ids([{ fromNode: "a", toNode: "c" }, { fromNode: "c", toNode: "a" }]) === "acbd", ids([{ fromNode: "c", toNode: "a" }, { fromNode: "a", toNode: "b" }]))
  }
  {
    const ink = await import("../../../plugins/core/canvas/ink.ts"), { inkPath } = await import("../../../plugins/core/canvas/inkpath.ts")
    const { copyText, duplicate, pastedCanvas, withContents } = await import("../../../plugins/core/canvas/edit.ts")
    const drawn = { nodes: [{ id: "g", type: "group", label: "Plan", x: 0, y: 0, width: 400, height: 300 }, { id: "c", type: "text", text: "Card", x: 500, y: 0, width: 100, height: 60 }], edges: [], mine: 1,
      vaultiteDrawing: [{ id: "s", x: 20, y: 40, size: 4, color: "1", points: "2,2 40.5,18 90,2", own: "kept" }, { id: "far", x: 600, y: 600, size: 20, tool: "highlighter", points: "10,10 90,10", pressure: "nope" }, { odd: true }] }
    const text = JSON.stringify(drawn, null, "\t"), d = parseCanvas(text), s = d.nodes.find((n) => n.id === "s")!
    check("canvas ink: strokes join the cards with a box round their ink", d.nodes.length === 4 && ink.isInk(s) && [s.x, s.y, s.width, s.height].join() === "20,40,92,20", s)
    const saved = JSON.parse(writeCanvas(d, text))
    check("canvas ink: in the file they're a key of their own, never nodes, with what isn't understood kept", saved.nodes.length === 2 && saved.mine === 1 && saved.vaultiteDrawing.length === 3 &&
      JSON.stringify(saved.vaultiteDrawing.find((x: { id?: string }) => x.id === "s")) === JSON.stringify(drawn.vaultiteDrawing[0]) && saved.vaultiteDrawing.some((x: { odd?: boolean }) => x.odd), saved.vaultiteDrawing)
    const whole = JSON.stringify({ ...drawn, vaultiteDrawing: drawn.vaultiteDrawing.slice(0, 2) }, null, "\t")
    check("canvas ink: written back unchanged when nothing changed", writeCanvas(parseCanvas(whole), whole) === whole)
    check("canvas ink: the text counts strokes by group, without their points", canvasMarkdown(text).includes("### Plan\n\n- Drawing: 1 stroke") && canvasMarkdown(text).includes("- Drawing: 1 stroke (1 highlighter)") && !canvasMarkdown(text).includes("40.5"), canvasMarkdown(text))
    check("canvas ink: the last stroke gone, so is the key", !("vaultiteDrawing" in JSON.parse(writeCanvas({ ...d, nodes: d.nodes.filter((n) => !ink.isInk(n)), vaultiteDrawing: [] }))))
    const copied = pastedCanvas(copyText({ nodes: [s], edges: [] }))!, both = duplicate(d, new Set(["g"]))
    check("canvas ink: copied and pasted, and it goes with its group", !("type" in JSON.parse(copyText({ nodes: [s], edges: [] })).vaultiteDrawing[0]) && copied.nodes.length === 1 && ink.isInk(copied.nodes[0]) &&
      [...withContents(d, new Set(["g"]))].join() === "g,s" && both.doc.nodes.filter(ink.isInk).length === 3)
    const far = ink.inkThrough("a", [{ x: -10.04, y: 5 }, { x: 30.26, y: 5.5 }], { size: 4 }), again = parseCanvas(writeCanvas({ nodes: [far], edges: [] })).nodes[0]
    check("canvas ink: a stroke reads back where it was drawn", far.x === -12 && [again.x, again.y, again.width, again.height, again.points].join() === [far.x, far.y, far.width, far.height, far.points].join(), [far, again])
    const firm = ink.inkThrough("p", [{ x: 0, y: 0, p: 0.2 }, { x: 50, y: 0, p: 0.8 }], { size: 4 })
    check("canvas ink: pressure is kept and makes an outline; without it the stroke is one line", firm.pressure === "20 80" && inkPath(ink.pointsOf(firm), 4).filled && !inkPath(ink.pointsOf(far), 4).filled && inkPath([{ x: 1, y: 1 }], 4).d.startsWith("M1 1"))
    const wave = Array.from({ length: 200 }, (_, i) => ({ x: i, y: Math.sin(i / 20) * 30 })), few = ink.simplify(wave, 0.5)
    const off = Math.max(...wave.map((q) => { const i = Math.max(1, few.findIndex((f) => f.x >= q.x)), a = few[i - 1], b = few[i]; return Math.abs(a.y + (b.y - a.y) * (q.x - a.x) / (b.x - a.x) - q.y) }))
    check(`canvas ink: simplified to few points that stay on the line (${few.length} of 200, ${off.toFixed(2)} off)`, few.length < 40 && off < 1 && few[0] === wave[0] && few.at(-1) === wave.at(-1))
    check("canvas ink: a press between two points is kept", ink.simplify([{ x: 0, y: 0, p: 0.1 }, { x: 5, y: 0, p: 0.9 }, { x: 10, y: 0, p: 0.1 }], 0.5, 8).length === 3)
    check("canvas ink: near its line, not just in its box", ink.isInk(s) && ink.inkNear(s, { x: 60, y: 58 }, { x: 60, y: 58 }, 3) && !ink.inkNear(s, { x: 60, y: 43 }, { x: 60, y: 43 }, 3) && ink.inkNear(s, { x: 60, y: 0 }, { x: 60, y: 200 }, 0))
    check("canvas ink: a box picks a stroke it crosses, not one whose corner it's in", ink.isInk(s) && ink.inkIn(s, { x0: 40, y0: 0, x1: 45, y1: 200 }) && !ink.inkIn(s, { x0: 50, y0: 41, x1: 70, y1: 45 }))
  }
  const [cmade] = await api("POST", "file", { path: "Canvases/New.canvas", text: '{\n\t"nodes": [],\n\t"edges": []\n}\n' })
  const [, cread] = await api("GET", "file?path=Canvases/New.canvas")
  check("canvas: a .canvas is a JSON text file", cmade < 300 && cread.kind === null && cread.text.includes('"nodes"'), cread)

  // Link cards' previews (plugins/core/canvas/preview.ts): what a page's HTML says, and the addresses never fetched.
  const { parsePreview, decodeEntities, refusesFrames } = await import("../../../plugins/core/canvas/preview.ts")
  const { blockedHost, blockedAddress, publicUrl: previewable } = await import("../../../core/web.ts")
  const pageHtml = `<!doctype html><html><head><meta charset="utf-8">
<title>Lighthouse &amp; friends</title>
<!-- <meta property="og:title" content="Commented out"> -->
<meta property="og:title" content="Lighthouse &#8212; a plant reminder">
<meta property='og:site_name' content='Lighthouse'>
<meta name="description" content="Plain description">
<meta property="og:description" content="See   which plants
 need water &quot;at a glance&quot;">
<meta property="og:image" content="/img/card.png">
<link rel="apple-touch-icon" href="/touch.png">
<link rel="icon" type="image/png" sizes="16x16" href="/fav16.png">
<link rel="icon" type="image/png" sizes="32x32" href="/fav32.png">
<script>document.title = "<title>Not this</title>"</script>
</head><body><svg><title>Icon title</title></svg></body></html>`
  const pv = parsePreview(pageHtml, "https://lighthouse.example.com/docs/intro")
  check("link preview: og tags over <title>, entities decoded, whitespace folded", pv.title === "Lighthouse — a plant reminder" && pv.site === "Lighthouse" && pv.description === 'See which plants need water "at a glance"', pv)
  check("link preview: image and icon made absolute; a 32 px icon over 16 px and the touch icon", pv.image === "https://lighthouse.example.com/img/card.png" && pv.icon === "https://lighthouse.example.com/fav32.png", pv)
  const bare = parsePreview(`<html><head><base href="https://cdn.example.org/x/"><TITLE>  Just a   title </TITLE><meta name=twitter:image content=pic.jpg></head><body><p>Hi</p></body></html>`, "http://plain.example.org/a")
  check("link preview: <title> when no og:title; <base href>; twitter:image; /favicon.ico when no icon", bare.title === "Just a title" && bare.image === "https://cdn.example.org/x/pic.jpg" && bare.icon === "http://plain.example.org/favicon.ico" && !bare.site && !bare.description, bare)
  check("link preview: a page that says nothing has only its favicon", JSON.stringify(parsePreview("not html at all", "https://example.org/")) === '{"icon":"https://example.org/favicon.ico"}')
  check("link preview: images that aren't http(s) are left out", !parsePreview(`<meta property="og:image" content="javascript:alert(1)">`, "https://example.org/").image)
  const unframed = [{ "x-frame-options": "DENY" }, { "x-frame-options": "SAMEORIGIN" }, { "content-security-policy": "default-src *; frame-ancestors 'none'" }, { "content-security-policy": "frame-ancestors 'self' https://a.example" }]
  const framed = [{}, { "content-security-policy": "default-src 'self'" }, { "content-security-policy": "frame-ancestors *", "x-frame-options": "DENY" }, { "content-security-policy": "frame-ancestors https:" }]
  check("link preview: pages whose headers refuse frames are known", unframed.every((h) => refusesFrames(h)) && !framed.some((h) => refusesFrames(h)))
  const ents = decodeEntities("a &amp; b &lt;c&gt; &#39;d&#x27; &nbsp;&bogus; &#0;")
  check("link preview: entities", ents === "a & b <c> 'd'  &bogus; &#0;", ents)
  const localHosts = ["localhost", "app.localhost", "printer.local", "box.tail1234.ts.net", "nas", "router.lan", "127.0.0.1", "10.1.2.3",
    "172.20.0.1", "192.168.1.10", "169.254.169.254", "100.100.100.100", "100.64.0.1", "0.0.0.0", "[::1]", "[::]", "[fe80::1]",
    "[fd7a:115c:a1e0::1]", "[::ffff:127.0.0.1]", "[::ffff:7f00:1]", "[64:ff9b::a00:1]", "[2002:c0a8:101::1]", "[::ffff:0:7f00:1]", "[64:ff9b:1::a00:1]", "[2001:0:4136:e378::1]", "224.0.0.1", "255.255.255.255", "localhost."]
  const leaked = localHosts.filter((h) => !blockedHost(h))
  check("link preview: local, private and tailnet hosts are refused", leaked.length === 0, leaked)
  const publicHosts = ["example.com", "www.example.org", "93.184.215.14", "[2606:4700::6810:84e5]", "100.128.0.1", "172.32.0.1"]
  const refused = publicHosts.filter((h) => blockedHost(h))
  check("link preview: public hosts are fetched", refused.length === 0, refused)
  const sneaky = ["http://2130706433/", "http://0x7f.1/", "http://017700000001/", "http://127.1/", "http://[::ffff:127.0.0.1]/", "http://0/"].filter((u) => typeof previewable(u) !== "string")
  check("link preview: local addresses written as numbers are refused", !sneaky.length, sneaky)
  check("link preview: DNS answers are checked as addresses", blockedAddress("10.0.0.5") && blockedAddress("fd00::5") && blockedAddress("::ffff:192.168.0.1") && blockedAddress("not an ip") && !blockedAddress("8.8.8.8") && !blockedAddress("2001:4860:4860::8888"))
  check("link preview: only http(s), no logins", typeof previewable("ftp://example.com/") === "string" && typeof previewable("https://ana:pw@example.com/") === "string" && typeof previewable("file:///etc/hosts") === "string" && previewable("https://example.com/a#b") instanceof URL)
  const [lbad] = await api("GET", "canvas/link?url=ftp://example.com/x") // (this helper doesn't decode the query)
  const [lnone] = await api("GET", "canvas/link")
  const [llocal, llocalBody] = await api("GET", "canvas/link?url=http://127.0.0.1:8793/api/state")
  check("link preview route: not http(s) or no url is a 400; a local address answers just the url, unfetched", lbad === 400 && lnone === 400 && llocal === 200 && JSON.stringify(llocalBody) === JSON.stringify({ url: "http://127.0.0.1:8793/api/state" }), [lbad, lnone, llocal, llocalBody])

  // The board's edits (plugins/core/canvas/edit.ts) and snapping (geometry.ts): pure, on a made-up canvas.
  {
    const ed = await import("../../../plugins/core/canvas/edit.ts")
    const geo = await import("../../../plugins/core/canvas/geometry.ts")
    const base = {
      nodes: [
        { id: "g", type: "group", label: "G", x: 0, y: 0, width: 400, height: 300 },
        { id: "a", type: "text", text: "A", x: 20, y: 20, width: 100, height: 60, mine: 1 },
        { id: "b", type: "text", text: "B", x: 200, y: 100, width: 100, height: 60 },
        { id: "c", type: "text", text: "C", x: 600, y: 0, width: 100, height: 60 },
      ],
      edges: [{ id: "e1", fromNode: "a", toNode: "b", label: "x" }, { id: "e2", fromNode: "b", toNode: "c" }],
      extra: true,
    }
    const grown = ed.enlarge(base, "b", { width: 640, height: 480 }), box = (id: string) => { const n = grown.nodes.find((n) => n.id === id)!; return [n.x, n.y, n.width, n.height].join() }
    check("canvas: a card enlarged takes its group with it, nothing else", box("b") === "200,100,640,480" && box("g") === "0,0,860,600" && box("a") === "20,20,100,60" && box("c") === "600,0,100,60")
    const { deckOf, opened, setSlides } = await import("../../../plugins/core/canvas/present.ts")
    const another = { ...base.nodes[0], id: "other", y: -500 }
    const two = { ...base, nodes: [...base.nodes, another], vaultitePresentation: { extra: 1 } }
    const slides = deckOf(two)
    const custom = setSlides(two, [slides[1], { ...slides[0], hidden: true }])
    const backSlides = deckOf(parseCanvas(writeCanvas(custom)))
    check("canvas: presentation follows reading order until customized, without reordering the board", slides[0].node.id === "other" &&
      backSlides[0].node.id === "g" && backSlides[1].hidden && custom.nodes === two.nodes && JSON.parse(writeCanvas(custom)).vaultitePresentation.extra === 1)
    const folded = parseCanvas(JSON.stringify({ ...two, nodes: two.nodes.map((n) => (n.id === "g" ? { ...n, collapsed: true } : n)) })), g = folded.nodes.find((n) => n.id === "g")!
    check("canvas: a folded group is open while it's presented, the document unchanged", opened(folded, g).nodes.find((n) => n.id === "g")?.collapsed === false && g.collapsed === true && opened(two, two.nodes[0]) === two)
    const { smoothFlight } = await import("../../../plugins/core/canvas/geometry.ts")
    const from = { x: 100, y: 50, k: 1 }, to = { x: -4000, y: 300, k: 0.4 }, near = (a: typeof from, b: typeof from) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.k - b.k) < 1e-3
    const way = smoothFlight(from, to, 1000, 800), still = smoothFlight(from, { x: -400, y: -350, k: 2 }, 1000, 800)
    check("canvas: the camera's way starts and ends at its views, zooming out between far ones", near(way.at(0), from) && near(way.at(1), to) && way.at(0.5).k < 0.4 + 0.6 && way.length > 0 && near(still.at(0), from) && near(still.at(1), { x: -400, y: -350, k: 2 }))
    check("canvas: removed groups fall out of the presentation, new ones join at the end",
      deckOf({ ...custom, nodes: [another, { ...another, id: "new", y: -600 }] }).map(s => s.node.id).join() === "other,new")
    const target = { id: "target", type: "text", x: 100, y: 100, width: 400, height: 100 }
    const source = { x: 0, y: 150 }
    check("canvas: centre drops face the source and edge drops respect the pointer",
      geo.landingSide(target, geo.center(target), source) === "left" && geo.landingSide(target, { x: 300, y: 102 }, source) === "top")
    check("canvas: a near miss connects, except to the source or a group",
      geo.connectionTarget([target], { x: 95, y: 150 }, "a", 10) === target &&
      !geo.connectionTarget([target, base.nodes[0]], { x: 105, y: 150 }, "target", 10))
    const spaced = ed.arrange(base, new Set(["a", "b"]), "row")
    check("canvas: arranging keeps unselected cards and spaces a row", spaced.nodes[2].x === 180 && spaced.nodes[2].y === 20 && spaced.nodes[3] === base.nodes[3])
    const dup = ed.duplicate(base, new Set(["g"]))
    const copies = dup.doc.nodes.filter((n) => dup.ids.has(n.id))
    check("canvas edit: duplicating a group copies what's in it and the arrows between them, with new ids",
      copies.length === 3 && dup.doc.nodes[0].type === "group" && dup.doc.edges.length === 3 && copies.some((n) => n.mine === 1 && n.x === 50) &&
      !copies.some((n) => ["g", "a", "b"].includes(n.id)) && dup.doc.extra === true, dup.doc)
    const text = ed.copyText(ed.slice(base, new Set(["a", "b"])))
    const back = ed.pastedCanvas(text)!
    const ins = ed.insert(base, back, 1000, 0)
    check("canvas edit: a copy pastes back as JSON Canvas, moved, with its arrow", back.nodes.length === 2 && back.edges.length === 1 &&
      ins.doc.nodes.length === 6 && ins.doc.edges.length === 3 && ins.doc.nodes.some((n) => ins.ids.has(n.id) && n.x === 1020), ins.doc)
    check("canvas edit: text that isn't a piece of a canvas doesn't paste as one", ed.pastedCanvas("hello") === null && ed.pastedCanvas('{"nodes": []}') === null && ed.pastedCanvas("{nope") === null)
    const rm = ed.remove(base, new Set(["b"]))
    check("canvas edit: removing a card removes its arrows", rm.nodes.length === 3 && rm.edges.length === 0)
    const ug = ed.ungroup(base, new Set(["g", "a"]))
    check("canvas edit: ungroup removes only the group", ug.nodes.length === 3 && ug.nodes.some((n) => n.id === "a") && ug.edges.length === 2)
    const al = ed.align(base, new Set(["a", "c"]), "left")
    check("canvas edit: align lines cards up on the selection's edge", al.nodes.find((n) => n.id === "c")!.x === 20 && al.nodes.find((n) => n.id === "b")!.x === 200)
    const e = base.edges[0]
    check("canvas edit: arrow directions write only what isn't the default", JSON.stringify(ed.setDirection(e, "both")) === JSON.stringify({ ...e, fromEnd: "arrow" }) &&
      JSON.stringify(ed.setDirection({ ...e, fromEnd: "arrow" }, "forward")) === JSON.stringify(e) && ed.setDirection(e, "none").toEnd === "none" &&
      ed.directionOf(ed.setDirection(e, "none")) === "none" && ed.directionOf(e) === "forward")
    const rv = ed.reverse({ ...e, fromSide: "right", toSide: "left" })
    check("canvas edit: reverse swaps the cards and their sides", rv.fromNode === "b" && rv.toNode === "a" && rv.fromSide === "left" && rv.toSide === "right", rv)
    check("canvas edit: a note's name from a card's first line", ed.nameFromText("## Plan: the [[Alice Park|launch]]\nmore") === "Plan the launch" && ed.nameFromText("   \n") === "Untitled" && ed.nameFromText("- [ ] Buy *milk*") === "Buy milk")
    const others = [{ x: 300, y: 0, width: 100, height: 100 }]
    const sm = geo.snapMove({ x: 197, y: 23, width: 100, height: 40 }, others, { grid: true, objects: true, tol: 6 })
    check("canvas snap: a box near another's edge snaps to it, with a guide; else to the grid", sm.dx === 3 && sm.guides.length === 1 && sm.guides[0].axis === "x" && sm.dy === -3, sm)
    const free = geo.snapMove({ x: 151, y: 70, width: 100, height: 40 }, others, { grid: true, objects: true, tol: 6 })
    check("canvas snap: between grid lines and away from cards, a dragged box stays where the pointer has it", free.dx === 0 && free.dy === 0 && !free.guides.length, free)
    const off = geo.snapMove({ x: 197, y: 50, width: 100, height: 40 }, others, { grid: false, objects: false, tol: 6 })
    check("canvas snap: off, nothing moves", off.dx === 0 && off.dy === 0 && !off.guides.length)
    const rs = geo.resizeBox({ x: 0, y: 0, width: 200, height: 100 }, "nw", 150, 90, [], { grid: false, objects: false, tol: 6 })
    check("canvas resize: never smaller than the minimum, the far corner stays", rs.box.width === geo.MIN_W && rs.box.height === geo.MIN_H && rs.box.x + rs.box.width === 200 && rs.box.y + rs.box.height === 100, rs.box)
    const keep = geo.resizeBox({ x: 0, y: 0, width: 200, height: 100 }, "se", 200, 0, [], { grid: false, objects: false, tol: 6, keep: true })
    check("canvas resize: a corner with Shift keeps the proportions", keep.box.width === 400 && keep.box.height === 200, keep.box)
    const pf = geo.placeFrom({ x: 500, y: 100 }, { x: 300, y: 100 }, 250, 60)
    check("canvas connect: a card made where an arrow was let go faces where it came from", pf.side === "left" && pf.box.x === 500 && pf.box.y === 70, pf)
  }

  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  Object.assign($.vars, { same })
}
