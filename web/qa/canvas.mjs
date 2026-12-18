// WRITES "Qa canvas": throwaway server only.
//   node web/qa/canvas.mjs <base url> <vault path> [out dir]
import { existsSync, readFileSync, utimesSync, writeFileSync } from "node:fs"
import { SHOTS, palette, qa } from "./lib/qa.mjs"
import { app } from "./lib/app.mjs"
import { setAsideWorkspaces } from "./lib/wsfiles.mjs"
const { args: [B, VAULT, OUT = SHOTS], browser, check, watch, noErrors, done } = await qa(import.meta.url)
const req = (method, path, body) => fetch(`${B}api/${path}`, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) })
const BOARD = "Qa canvas/Board.canvas", NOTE = "Qa canvas/With a board.md", TARGET = "Qa canvas/Target note.md", BIG = "Qa canvas/Big.canvas", FILES = "Qa canvas/Files.canvas", PICTURE = "Qa canvas/Dot.png"
const read = () => JSON.parse(readFileSync(`${VAULT}/${BOARD}`, "utf8"))
const written = async (test, file = BOARD) => { await ui.saved(); return test(file === BOARD ? read() : readFileSync(`${VAULT}/${file}`, "utf8")) }
const putBackWs = setAsideWorkspaces(B)

const board = {
  nodes: [
    { id: "grp", type: "group", label: "Qa group", x: -40, y: -80, width: 760, height: 360, color: "5" },
    { id: "a", type: "text", text: "## First card\nSome **bold** text.", x: 0, y: 0, width: 260, height: 120, mine: "kept" },
    { id: "f", type: "file", file: TARGET, x: 400, y: -20, width: 280, height: 220 },
    { id: "l", type: "link", url: "https://example.com", x: 0, y: 400, width: 260, height: 100 },
  ],
  edges: [{ id: "e1", fromNode: "a", fromSide: "right", toNode: "f", toSide: "left", label: "then", extra: 7 }],
  custom: { keep: true },
}
await req("DELETE", `file?path=${encodeURIComponent("Qa canvas")}`)
await req("PATCH", "config/plugin/canvas", { snapToGrid: true, snapToObjects: true })
await req("POST", "file", { path: TARGET, text: "# Target\n\nThe note a card shows.\n" })
await req("POST", "file", { path: BOARD, text: JSON.stringify(board, null, "\t") + "\n" })
await req("POST", "file", { path: NOTE, text: `A board:\n\n![[Board.canvas|300]]\n` })
const big = { nodes: [], edges: [] }
for (let i = 0; i < 1600; i++) big.nodes.push({ id: `n${i}`, type: "text", text: `Card ${i}`, x: (i % 40) * 300, y: Math.floor(i / 40) * 160, width: 250, height: 100 })
for (let i = 1; i < 1600; i++) if (i % 40) big.edges.push({ id: `e${i}`, fromNode: `n${i - 1}`, toNode: `n${i}` })
await req("POST", "file", { path: BIG, text: JSON.stringify(big) })

writeFileSync(`${VAULT}/${PICTURE}`, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"))
const fileCard = (id, file, x, more) => ({ id, type: "file", file, x, y: 0, width: 200, height: 160, ...more })
await req("POST", "file", { path: FILES, text: JSON.stringify({ nodes: [fileCard("note", TARGET, 0), fileCard("pic", PICTURE, 300), fileCard("red", TARGET, 600, { color: "1" }), fileCard("dash", TARGET, 900, { styleAttributes: { border: "dashed" } }), fileCard("gone", "Qa canvas/Gone.md", 1200)], edges: [] }) })

const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 })
const page = watch(await ctx.newPage()), ui = app(page)
await page.route("**/api/canvas/link?**", route => {
  const url = new URL(route.request().url()).searchParams.get("url")
  return route.fulfill({ json: { url, title: "Example Domain", framed: url.includes("refuses") ? false : undefined } })
})
const node = (id) => page.locator(`[data-canvas-node="${id}"]`)
const center = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
const emptyPoint = () => page.evaluate(() => {
  const el = document.querySelector("[data-canvas-board=page]"), r = el.getBoundingClientRect()
  const free = (x, y) => document.elementFromPoint(x, y) === el
  for (let y = r.top + 60; y < r.bottom - 80; y += 20) for (let x = r.right - 140; x > r.left + 100; x -= 20) {
    if ([[0, 0], [-80, 0], [80, 0], [0, -40], [0, 40]].every(([dx, dy]) => free(x + dx, y + dy))) return { x, y }
  }
  return null
})
const dragTo = async (from, to, steps = 10) => { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps }); await page.mouse.up() }

await page.goto(`${B}#file/${encodeURIComponent(BOARD)}`)
const boardEl = page.locator("[data-canvas-board=page]")
await boardEl.waitFor({ timeout: 15000 })
await ui.idle()
check("draws its cards and arrows", await boardEl.getAttribute("data-canvas-nodes") === "4" && await boardEl.getAttribute("data-canvas-edges") === "1")
check("a text card's Markdown is drawn", await page.locator("[data-canvas-node=a] strong").textContent() === "bold")
await page.waitForFunction(() => document.querySelector("[data-canvas-node=f]")?.textContent?.includes("The note a card shows"), null, { timeout: 5000 }).then(() => check("a file card shows the note", true), () => check("a file card shows the note", false))
check("an arrow's label is drawn", (await page.locator("[data-edge-label=e1]").textContent()).includes("then"))
const box = await page.locator("[data-format-pane]").boundingBox()
const paneBox = await page.locator("[data-pane-body]").first().boundingBox()
check(`fills the pane, edge to edge (${Math.round(box?.width ?? 0)} x ${Math.round(box?.height ?? 0)} of ${Math.round(paneBox?.width ?? 0)} x ${Math.round(paneBox?.height ?? 0)})`,
  box && paneBox && Math.abs(box.width - paneBox.width) < 2 && Math.abs(box.y + box.height - (paneBox.y + paneBox.height)) < 2 && box.height > paneBox.height - 70)
check("no box and no title around it", !(await page.$("[data-format-box]")) && !(await page.$("article[data-layout=pane] textarea")))
await page.waitForFunction(() => document.querySelector("[data-canvas-node=l]")?.textContent?.includes("Example Domain"), null, { timeout: 10000 })
  .then(() => check("a web page card shows the page's title", true), () => check("a web page card shows the page's title", false))
await page.screenshot({ path: `${OUT}canvas-edit.png` })

await page.route("https://example.com/", route => route.fulfill({ contentType: "text/html", body: "<h1>Live document</h1>" }))
check("quiet background and no eager frames", !await boardEl.locator("iframe").count() && await boardEl.evaluate(el => getComputedStyle(el).backgroundImage === "none"))
await node("l").click({ position: { x: 20, y: 20 } })
const camera = () => page.evaluate(() => document.querySelector("[data-canvas-stage]").style.transform)
const aimed = await camera()
await page.click('[data-canvas-tool="Browse here"]')
await boardEl.frameLocator("iframe").getByText("Live document").waitFor({ timeout: 5000 })
check("an opted-in page renders in a sandbox", await boardEl.locator("iframe").getAttribute("sandbox") === "allow-scripts")
check("the page opens in its own card: the camera stays and the tools too", await camera() === aimed && await page.locator("[data-canvas-toolbar=add]").count() === 1)
check("a card too small for a page grows from its corner", await written((d) => { const l = d.nodes.find((n) => n.id === "l"); return l.x === 0 && l.y === 400 && l.width === 640 && l.height === 480 }))
const takesPointer = () => boardEl.locator("iframe").evaluate((el) => getComputedStyle(el).pointerEvents !== "none")
check("the selected card's page takes the pointer", await takesPointer())
await node("a").click()
check("another card can be selected meanwhile, the page still loaded and letting drags by", await boardEl.locator("iframe").count() === 1 && !await takesPointer())
await node("l").getByLabel("Back to preview").click()
await boardEl.locator("iframe").waitFor({ state: "detached" })
check("returning to the preview unloads the page, the camera still", await camera() === aimed)
await page.keyboard.press("ControlOrMeta+z")
check("one ⌘Z gives the card its size back", await written((d) => { const l = d.nodes.find((n) => n.id === "l"); return l.width === 260 && l.height === 100 }))

const source = await center(page.locator('[data-canvas-tool="Add card"]'))
const dest = await emptyPoint()
await page.mouse.move(source.x, source.y)
await page.mouse.down()
await page.mouse.move(dest.x, dest.y, { steps: 12 })
check("dragging out shows a card at the drop point", await page.locator("[data-canvas-preview=text]").count() === 1)
await page.keyboard.press("Escape")
await page.mouse.up()
check("Escape cancels insertion", !await page.locator("[data-canvas-preview]").count() && await boardEl.getAttribute("data-canvas-nodes") === "4")

const bb = await boardEl.boundingBox()
const spot = await emptyPoint()
await page.mouse.dblclick(spot.x, spot.y)
await page.waitForSelector("[data-editing] .cm-content")
await page.keyboard.type("Hello from **QA** [[Targ")
await page.waitForSelector(".cm-tooltip-autocomplete", { timeout: 3000 }).then(() => check("[[ suggests notes in a card", true), () => check("[[ suggests notes in a card", false))
await page.keyboard.press("Escape")
await page.keyboard.press("Escape")
check("a double-click adds a card and what's written in the editor is saved", await written((d) => d.nodes.length === 5 && d.nodes.some((n) => String(n.text).startsWith("Hello from **QA**"))))
check("Escape ends editing", !(await page.$("[data-editing]")))
let doc = read()
const added = doc.nodes.find((n) => String(n.text).startsWith("Hello from"))
check("unknown keys stay on the file, cards and arrows", doc.custom?.keep === true && doc.nodes.find((n) => n.id === "a").mine === "kept" && doc.edges[0].extra === 7)
check("the file keeps its tab indent", readFileSync(`${VAULT}/${BOARD}`, "utf8").includes('\n\t"nodes"'))
await page.keyboard.press("ControlOrMeta+z")
check("one ⌘Z takes the new card and its text away", await written((d) => d.nodes.length === 4))
await page.keyboard.press("ControlOrMeta+Shift+z")
check("⇧⌘Z brings it back", await written((d) => d.nodes.length === 5))

await ui.menu.open(page.locator('[data-canvas-tool="Canvas options"]'))
await page.getByText("Snap to grid", { exact: true }).click(); await ui.saved()
const aBox = await node("a").boundingBox()
const k0 = aBox.width / 260
await dragTo({ x: aBox.x + 40, y: aBox.y + 60 }, { x: aBox.x + 40 + 4 * k0, y: aBox.y + 160 })
check(`a dragged card moves in the file and snaps to another's edge (x ${read().nodes.find((n) => n.id === "a").x})`, await written((d) => { const a = d.nodes.find((n) => n.id === "a"); return a.x === 0 && a.y > 40 }))
await ui.menu.open(page.locator("[data-canvas-tool='Canvas options']"))
await page.getByText("Snap to grid", { exact: true }).click(); await ui.saved()
await ui.menu.open(page.locator("[data-canvas-tool='Canvas options']"))
check("snapping to the grid is back on (kept in the plugin's settings)", await page.locator("[role=menu] [aria-checked=true]").filter({ hasText: "Snap to grid" }).count() === 1)
await page.keyboard.press("Escape")
const was = read().nodes.find((n) => n.id === "a"), aAt = await node("a").boundingBox()
await dragTo({ x: aAt.x + 40, y: aAt.y + 60 }, { x: aAt.x + 40 + 57 * k0, y: aAt.y + 60 + 33 * k0 })
const followed = await written((d) => { const a = d.nodes.find((n) => n.id === "a"); return Math.abs(a.x - was.x - 57) <= 3 && Math.abs(a.y - was.y - 33) <= 3 })
check(`a card dragged with the grid on follows the pointer (moved ${read().nodes.find((n) => n.id === "a").x - was.x}, ${read().nodes.find((n) => n.id === "a").y - was.y} for 57, 33)`, followed)
await page.keyboard.press("ControlOrMeta+z")
check("...and ⌘Z puts it back", await written((d) => { const a = d.nodes.find((n) => n.id === "a"); return a.x === was.x && a.y === was.y }))

await node("a").click()
const wa = read().nodes.find((n) => n.id === "a").width
const lh = await page.locator('[data-handle="resize-w"][data-for="a"]').boundingBox()
await dragTo({ x: lh.x + lh.width / 2, y: lh.y + 12 }, { x: lh.x - 60, y: lh.y + 12 })
check("a card's left edge resizes it", await written((d) => { const a = d.nodes.find((n) => n.id === "a"); return a.width > wa + 40 && a.x < 0 }))

const aC = await center(node("a")), lB = await node("l").boundingBox(), gB = await node("grp").boundingBox()
await dragTo({ x: gB.x - 30, y: lB.y + lB.height + 30 }, aC)
await ui.idle()
check("a selection box selects several cards (the bar offers Align)", await page.locator("[data-canvas-toolbar=selection] [data-canvas-tool=Align]").count() === 1)
const picked = Number(await boardEl.getAttribute("data-canvas-selected"))
await page.keyboard.press("ControlOrMeta+d")
check(`⌘D duplicates the selection (${picked} cards)`, picked >= 2 && await written((d) => d.nodes.length === 5 + picked))
await page.keyboard.press("ControlOrMeta+z")
check("and ⌘Z undoes it", await written((d) => d.nodes.length === 5))

await node("a").click()
const beforeNudge = read().nodes.find(n => n.id === "a").x
await page.keyboard.press("ArrowRight")
check("an arrow key moves a selected card by one pixel", await written(d => d.nodes.find(n => n.id === "a").x === beforeNudge + 1))
await page.keyboard.press("ControlOrMeta+z")
check("one undo puts the card back", await written(d => d.nodes.find(n => n.id === "a").x === beforeNudge))
const pasted = await page.evaluate(() => {
  const data = new DataTransfer()
  document.dispatchEvent(new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true }))
  const text = data.getData("text/plain")
  const into = new DataTransfer()
  into.setData("text/plain", text)
  document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: into, bubbles: true, cancelable: true }))
  return text
})
check("copy and paste make a copy of the card (as JSON Canvas)", pasted.includes('"nodes"') && await written((d) => d.nodes.filter((n) => n.text === "## First card\nSome **bold** text.").length === 2))
await page.evaluate(() => {
  const into = new DataTransfer()
  into.setData("text/plain", "https://example.org/page")
  document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: into, bubbles: true, cancelable: true }))
})
check("a pasted web address is a web page card", await written((d) => d.nodes.some((n) => n.type === "link" && n.url === "https://example.org/page")))
doc = read()
const copyId = doc.nodes.filter((n) => n.text === "## First card\nSome **bold** text.").find((n) => n.id !== "a").id
const linkId = doc.nodes.find((n) => n.url === "https://example.org/page").id
await page.evaluate(() => {
  const into = new DataTransfer()
  into.setData("text/plain", "https://refuses.example.org/")
  document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: into, bubbles: true, cancelable: true }))
})
await page.click('[data-canvas-tool="Browse here"]')
await page.locator("[data-sonner-toast]", { hasText: "refuses.example.org can't be shown inside other apps" }).waitFor({ timeout: 5000 })
  .then(() => check("a site that refuses frames says so and keeps its preview", true), () => check("a site that refuses frames says so and keeps its preview", false))
check("...with nothing loaded", !await boardEl.locator("iframe").count())
await boardEl.focus(); await page.keyboard.press("Backspace")
await node(linkId).click(); await page.keyboard.press("Backspace")
await node(copyId).click(); await page.keyboard.press("Backspace")
check("Delete removes them", await written((d) => d.nodes.length === 5))

await node(added.id).hover()
const dot = page.locator(`[data-handle=bottom][data-for="${added.id}"]`)
await dragTo(await center(dot), await center(node("l")), 12)
check("dragging a side dot to a card connects them", await written((d) => d.edges.length === 2 && d.edges.some((e) => e.fromNode === added.id && e.toNode === "l" && e.fromSide === "bottom")))
const edgeId = read().edges.find((e) => e.fromNode === added.id).id

const lab = await page.evaluate((id) => {
  const p = document.querySelector(`[data-edge="${id}"] path:nth-of-type(2)`), l = p.getTotalLength(), r = p.getScreenCTM()
  for (let t = 0.5, k = 0; k < 40; k++, t = 0.5 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.02) {
    const m = p.getPointAtLength(l * t), pt = { x: m.x * r.a + r.e, y: m.y * r.d + r.f }
    if (document.elementFromPoint(pt.x, pt.y)?.closest(`[data-canvas-edge="${id}"]`)) return pt
  }
  return null
}, edgeId)
await page.mouse.click(lab.x, lab.y)
await ui.menu.open(page.locator("[data-canvas-toolbar=selection] [data-canvas-tool=Direction]"))
await page.getByText("Two-way", { exact: true }).click()
check("an arrow made two-way from the bar above it", await written((d) => d.edges.find((e) => e.id === edgeId)?.fromEnd === "arrow"))

await node("a").hover()
const right = page.locator('[data-handle=right][data-for="a"]')
const rc = await center(right)
await dragTo(rc, { x: rc.x + 250, y: rc.y + 260 }, 12)
await page.getByText("Card", { exact: true }).click()
await page.waitForSelector("[data-editing] .cm-content")
await page.keyboard.type("Next step")
await page.keyboard.press("Escape")
check("an arrow let go in empty space makes a connected card there", await written((d) => { const n = d.nodes.find((x) => x.text === "Next step"); return !!n && d.edges.some((e) => e.fromNode === "a" && e.toNode === n.id) }))

const corner = { position: { x: 6, y: 6 } }
await node(added.id).click(corner)
await page.locator("[data-canvas-toolbar=selection] [data-canvas-tool=Colour]").click()
await page.getByRole("button", { name: "Red", exact: true }).click()
check("a colour from the bar above the card (Red = preset 1)", await written((d) => d.nodes.find((n) => n.id === added.id)?.color === "1"))
await node(added.id).click(corner)
await page.locator("[data-canvas-toolbar=selection] [data-canvas-tool=Colour]").click()
const pick = (colour) => page.evaluate((c) => {
  const el = document.querySelector("[data-canvas-toolbar=selection] input[type=color]")
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, c)
  el.focus()
  el.dispatchEvent(new Event("input", { bubbles: true }))
}, colour)
const border = () => node(added.id).locator("> div").first().evaluate((el) => getComputedStyle(el).borderTopColor)
await pick("#112233")
await page.waitForFunction((id) => getComputedStyle(document.querySelector(`[data-canvas-node="${id}"] > div`)).borderTopColor === "rgb(17, 34, 51)", added.id, { timeout: 3000 }).catch(() => {})
check(`a custom colour shows on the card as it's picked (${await border()})`, await border() === "rgb(17, 34, 51)")
await pick("#445566"); await pick("#778899")
check("...the palette still open, the last colour in the file", await page.locator("input[type=color]").count() === 1 && await written((d) => d.nodes.find((n) => n.id === added.id)?.color === "#778899"))
await page.keyboard.press("ControlOrMeta+z")
check("one ⌘Z, the picker still focused, undoes the whole pick", await written((d) => d.nodes.find((n) => n.id === added.id)?.color === "1"))
await page.keyboard.press("Escape")
check("Escape closes the palette", !await page.locator("input[type=color]").count())
await node(added.id).click(corner)
await page.keyboard.press("Backspace")
check("Delete removes the card and its arrows", await written((d) => !d.nodes.some((n) => n.id === added.id) && !d.edges.some((e) => e.id === edgeId)))
await page.keyboard.press("ControlOrMeta+z")
check("⌘Z brings it back", await written((d) => d.nodes.some((n) => n.id === added.id) && d.edges.some((e) => e.id === edgeId)))

await ui.menu.context(node(added.id), corner)
await page.getByText("Convert to file", { exact: true }).click()
check("Convert to file makes a note of a text card (where new notes go)", await written((d) => { const n = d.nodes.find((x) => x.id === added.id); return n?.type === "file" && /Hello from QA/.test(n.file) && !("text" in n) }))
const made = read().nodes.find((x) => x.id === added.id).file
check(`the note has the card's text (${made})`, existsSync(`${VAULT}/${made}`) && readFileSync(`${VAULT}/${made}`, "utf8").includes("Hello from **QA**"))

await node("f").dblclick({ position: { x: 100, y: 120 } })
await page.waitForSelector('[data-canvas-node="f"][data-editing] .cm-content')
await page.keyboard.press("ControlOrMeta+End")
await page.keyboard.type("\nWritten on the canvas.")
await page.keyboard.press("Escape")
check("a note's card edits the note in place", await written((t) => t.includes("Written on the canvas."), TARGET))
check("after Escape the card is selected, with its bar", await page.locator("[data-canvas-toolbar=selection]").count() === 1)

const row = page.locator(`[data-tree-path="${TARGET}"]`).first()
if (!(await row.isVisible())) await page.locator('aside [role=tree] [data-tree-path="Qa canvas"] > button').first().click().catch(() => {})
await row.waitFor({ timeout: 3000 }).catch(() => {})
if (await row.count() && await row.isVisible()) {
  const n0 = read().nodes.length
  await row.scrollIntoViewIfNeeded()
  const to = await emptyPoint()
  const from = await center(row)
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 15 })
  await page.mouse.up()
  check(`a note dragged from the file tree becomes a card (${read().nodes.length - n0} added, at ${JSON.stringify(to)})`, await written((d) => d.nodes.length === n0 + 1 && d.nodes.at(-1).file === TARGET))
} else console.log("skip a note dragged from the file tree (the tree doesn't show it)")

await page.click('[data-canvas-tool="Add group"]')
await page.locator("[data-canvas-label-editor]").fill("Second group")
await page.keyboard.press("Enter")
await ui.menu.open(page.locator('[data-canvas-tool="Canvas options"]'))
await page.getByText("Presentation order", { exact: true }).click()
const rows = page.locator("[data-canvas-slide]"), order = () => rows.evaluateAll((els) => els.map((el) => el.dataset.canvasSlide))
const [first, second] = await order()
const one = await rows.nth(0).boundingBox(), two = await rows.nth(1).boundingBox()
await dragTo({ x: two.x + 80, y: two.y + two.height / 2 }, { x: one.x + 80, y: one.y + 3 }, 12)
check("a group dragged up the list is presented first", await written((d) => d.vaultitePresentation?.order.join() === [second, first].join()) && (await order())[0] === second)
await rows.nth(0).locator("button").first().focus()
await page.keyboard.press("Alt+ArrowDown")
check("⌥↓ moves the focused group down", await written((d) => d.vaultitePresentation.order.join() === [first, second].join()))
await page.keyboard.press("Alt+ArrowUp")
check("...and ⌥↑ back up, the focus still on it", await written((d) => d.vaultitePresentation.order.join() === [second, first].join()))
await rows.nth(0).getByLabel("Skip").click()
await rows.nth(1).getByLabel("Skip").click()
check("skipped groups are saved", await written((d) => d.vaultitePresentation.hidden.length === 2))
await page.locator("[data-canvas-toolbar=slides]").getByLabel("Close").click()
await page.click('[data-canvas-tool="Present"]')
check("with every group skipped, Present opens the list", await rows.count() === 2)
await rows.nth(0).getByLabel("Include").click()
await rows.nth(1).getByLabel("Include").click()
check("including a group clears its skip flag", await written((d) => d.vaultitePresentation.hidden.length === 0))
const restAt = await camera(), unplayed = readFileSync(`${VAULT}/${BOARD}`, "utf8")
await page.click('[data-canvas-tool="Present"]')
const controls = page.locator("[data-canvas-toolbar=present]")
check("Present starts at the first chosen group, on the board itself", (await controls.textContent()).includes("1 / 2") && await camera() !== restAt && !await page.locator("[data-canvas-toolbar=add], [data-canvas-toolbar=view]").count())
check("the other groups dim, the one shown doesn't", await node(second).getAttribute("data-dim") === null && await node(first).getAttribute("data-dim") === "")
const atFirst = await camera()
await page.keyboard.press("ArrowRight")
check("the right arrow goes to the next group, moving the camera", (await controls.textContent()).includes("2 / 2") && await camera() !== atFirst)
await page.keyboard.press("ArrowLeft")
await page.locator("[data-canvas-toolbar=present] [data-canvas-tool=Next]").click()
check("a click on Next to the last group", (await controls.textContent()).includes("2 / 2"))
await page.keyboard.press("Escape")
await controls.waitFor({ state: "detached" })
check("Escape goes back to where the board was", await camera() === restAt)
check("presenting writes nothing", await written((t) => JSON.stringify(t) === JSON.stringify(JSON.parse(unplayed))))

const onDisk = read()
onDisk.nodes.find((n) => n.id === "a").text = "Changed on disk"
writeFileSync(`${VAULT}/${BOARD}`, JSON.stringify(onDisk, null, "\t") + "\n")
const t = Date.now() / 1000 + 2
utimesSync(`${VAULT}/${BOARD}`, t, t)
await page.waitForFunction(() => document.querySelector("[data-canvas-node=a]")?.textContent?.includes("Changed on disk"), null, { timeout: 8000 })
  .then(() => check("a change made on disk is drawn", true), () => check("a change made on disk is drawn", false))

await ui.saved()
const before = readFileSync(`${VAULT}/${BOARD}`, "utf8")
await page.mouse.move(bb.x + 100, bb.y + bb.height - 120)
await page.mouse.wheel(0, 200)
await page.keyboard.down("Control"); await page.mouse.wheel(0, -100); await page.keyboard.up("Control")
await boardEl.focus()
await page.keyboard.down(" ")
await dragTo({ x: bb.x + 100, y: bb.y + bb.height - 120 }, { x: bb.x + 300, y: bb.y + bb.height - 200 }, 6)
await page.keyboard.up(" ")
await page.click("[data-canvas-tool='Zoom in']")
await ui.saved()
check("scrolling, zooming and panning don't write the file", readFileSync(`${VAULT}/${BOARD}`, "utf8") === before)
check("the space bar pans rather than selecting", !(await page.$("[data-canvas-marquee]")))

await page.goto(`${B}#file/${encodeURIComponent(BIG)}`)
await page.waitForSelector("[data-canvas-board=page]", { timeout: 15000 })
await ui.idle()
const drawn = () => page.evaluate(() => document.querySelectorAll("[data-canvas-board=page] [data-canvas-node]").length)
const fitDrawn = await drawn()
await page.click("[data-canvas-tool='Zoom to 100%']")
await page.waitForFunction(() => document.querySelectorAll("[data-canvas-board=page] [data-canvas-node]").length < 400, null, { timeout: 5000 }).catch(() => {})
const near = await drawn()
check(`a 1,600-card board at 100% draws only the cards near the screen (${near}; fitted ${fitDrawn})`, near < 400)
// (main-thread time a frame, not frame rate: headless Chrome draws frames slowly whatever the page does)
const cdp = await page.context().newCDPSession(page)
await cdp.send("Performance.enable")
const metric = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value])).TaskDuration
await ui.idle()
const pass = async (dx, dy) => {
  const t0 = await metric()
  await page.evaluate(async ([dx, dy]) => {
    const el = document.querySelector("[data-canvas-board=page]")
    const r = el.getBoundingClientRect()
    for (let i = 0; i < 60; i++) {
      el.dispatchEvent(new WheelEvent("wheel", { deltaX: dx, deltaY: dy, clientX: r.left + 200, clientY: r.top + 200, bubbles: true, cancelable: true }))
      await new Promise((res) => requestAnimationFrame(res))
    }
  }, [dx, dy])
  return (await metric() - t0) * 1000 / 60
}
const panMs = Math.min(await pass(40, 25), await pass(-40, -25))
check(`scrolling a big board is light work (${panMs.toFixed(1)} ms of the main thread a frame)`, panMs < 12)
await page.click("[data-canvas-tool='Zoom to fit']")
await page.waitForFunction(() => { const all = [...document.querySelectorAll("[data-canvas-board=page] [data-canvas-node]")]; return all.length > 1000 && all.every((n) => n.querySelector(".canvas-md")) }, null, { timeout: 30000 })
  .then(() => check("zoomed far out, every card still shows its content", true), () => check("zoomed far out, every card still shows its content", false))
await page.screenshot({ path: `${OUT}canvas-big.png` })

await page.goto(`${B}#file/${encodeURIComponent(FILES)}`)
await node("note").waitFor({ timeout: 15000 })
await ui.idle()
const look = (id) => node(id).evaluate((el) => {
  const name = getComputedStyle(el.querySelector("[data-canvas-open]")), card = getComputedStyle(el.querySelector(":scope > div")), clear = "rgba(0, 0, 0, 0)"
  return { name: name.opacity === "1", border: card.borderTopColor !== clear, back: card.backgroundColor !== clear, at: JSON.stringify(el.querySelector(":scope > div > *").getBoundingClientRect()) }
})
const isLook = async (id, want) => { const l = await look(id); return Object.entries(want).every(([k, v]) => l[k] === v) }
await page.mouse.move(bb.x + 20, bb.y + 20)
const resting = await look("note")
check("a note's card has no name and no frame, only its background", await isLook("note", { name: false, border: false, back: true }))
check("a picture's card is just the picture", await isLook("pic", { name: false, border: false, back: false }))
check("a coloured card and one with a border style keep their borders", await isLook("red", { border: true }) && await isLook("dash", { border: true }))
check("a missing file still says its name", (await node("gone").textContent()).includes("No file Gone.md"))
await node("note").hover()
check("hovering shows the name, nothing moves", await isLook("note", { name: true, at: resting.at }))
await node("pic").click()
await page.mouse.move(bb.x + 20, bb.y + 20)
check("a selected card shows its name", await isLook("pic", { name: true }) && await isLook("note", { name: false }))
const bars = [await page.locator("[data-canvas-toolbar=selection]").boundingBox(), await node("pic").locator("[data-canvas-open]").boundingBox()]
check("...clear of the bar above it", bars[0].y + bars[0].height <= bars[1].y + 1)
await ui.menu.open(page.locator("[data-canvas-tool='Canvas options']"))
await page.getByText("File names and frames", { exact: true }).click(); await ui.saved()
check("File names and frames brings both back on every card", await isLook("note", { name: true, border: true, at: resting.at }) && await isLook("pic", { border: true, back: true }))
await page.screenshot({ path: `${OUT}canvas-files.png` })
await req("PATCH", "config/plugin/canvas", { fileFrames: false })
await page.waitForFunction(() => getComputedStyle(document.querySelector("[data-canvas-node=note] [data-canvas-open]")).opacity === "0", null, { timeout: 5000 }).catch(() => {})
await node("note").hover()
await node("note").locator("[data-canvas-open]").click()
await page.waitForFunction((f) => decodeURIComponent(location.hash).includes(f), TARGET, { timeout: 5000 }).then(() => check("the name opens the file", true), () => check("the name opens the file", false))

await page.goto(`${B}#file/${encodeURIComponent(NOTE)}`)
await page.waitForSelector("[data-format-embed] [data-canvas-board=embed]", { timeout: 10000 }).then(() => check("![[Board.canvas]] shows the board in a note", true), () => check("![[Board.canvas]] shows the board in a note", false))
await ui.idle()
await page.screenshot({ path: `${OUT}canvas-embed.png` })

const newCanvas = async () => {
  await palette(page, "New canvas", 0)
  await page.waitForFunction(() => /^#file\/.*\.canvas$/.test(location.hash), null, { timeout: 10000 }).catch(() => {})
  await ui.idle()
  return decodeURIComponent(await page.evaluate(() => location.hash)).replace(/^#file\//, "")
}
const beside = await newCanvas()
check(`New canvas makes one beside the open note and opens it (${beside})`, /^Qa canvas\/[^/]+\.canvas$/.test(beside) && !!(await page.$("[data-canvas-board=page]")))
const inRoot = []
for (const nth of ["first", "second"]) {
  await page.goto("about:blank")
  await page.goto(`${B}#new`)
  await page.locator("[data-newtab-section]").first().waitFor({ timeout: 15000 })
  await ui.idle()
  inRoot.push(await newCanvas())
  check(`with no note open, the ${nth} New canvas goes in the vault's root (${inRoot.at(-1)})`, /^[^/]+\.canvas$/.test(inRoot.at(-1)) && existsSync(`${VAULT}/${inRoot.at(-1)}`))
}
check("each canvas in the root gets a name of its own", new Set(inRoot).size === 2)
noErrors()

const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
const pp = await phone.newPage(), pui = app(pp)
await pp.goto(`${B}#file/${encodeURIComponent(BOARD)}`)
await pp.waitForSelector("[data-canvas-board]", { timeout: 15000 })
await pui.idle()
const over = await pp.evaluate(() => document.documentElement.scrollWidth - innerWidth)
check(`no sideways scroll at 390px (${over})`, over <= 0)
await pp.click("[data-view-toggle=read]")
await pp.waitForSelector("[data-view-toggle=live]", { timeout: 5000 })
await pui.idle()
const pa = await pp.locator("[data-canvas-node=a]").boundingBox()
if (pa) {
  await pp.touchscreen.tap(pa.x + pa.width / 2, pa.y + pa.height / 2)
  await pp.waitForSelector("[data-canvas-toolbar=selection]", { timeout: 3000 }).then(() => check("a tap on a card selects it and shows the bar", true), () => check("a tap on a card selects it and shows the bar", false))
  const fill = await pp.evaluate(() => { const r = document.querySelector("[data-format-pane]").getBoundingClientRect(); return [r.left, r.width] })
  check(`on a phone it fills the screen edge to edge (${fill})`, fill[0] === 0 && fill[1] === 390)
}
await pp.screenshot({ path: `${OUT}canvas-phone.png` })
await pp.goto("about:blank")
await pp.goto(`${B}#file/${encodeURIComponent(FILES)}`)
const tapped = pp.locator("[data-canvas-node=dash]"), tappedName = () => tapped.locator("[data-canvas-open]").evaluate((el) => getComputedStyle(el).opacity === "1")
await tapped.waitFor({ timeout: 15000 })
await pui.idle()
const unnamed = !await tappedName(), dashAt = await center(tapped)
await pp.touchscreen.tap(dashAt.x, dashAt.y)
await pp.waitForSelector("[data-canvas-toolbar=selection]", { timeout: 3000 }).catch(() => {})
check("on a phone a file's name shows once it's tapped", unnamed && await tappedName())

await browser.close()
putBackWs()
await req("DELETE", `file?path=${encodeURIComponent("Qa canvas")}`)
if (made && !made.startsWith("Qa canvas/")) await req("DELETE", `file?path=${encodeURIComponent(made)}`)
for (const path of inRoot) if (path.endsWith(".canvas")) await req("DELETE", `file?path=${encodeURIComponent(path)}`)
await done()
