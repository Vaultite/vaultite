import { check } from "../lib.ts"
import { same } from "./lib.ts"

// ---------- Canvas: web cards as live pages ----------
{
  const { seated, SEATS } = await import("../../../plugins/core/web-viewer/cardseats.ts")
  type Card = Parameters<typeof seated>[0][number]
  const NOW = 1_000_000
  const card = (key: string, o: Partial<Card> = {}): Card => ({ key, active: false, busy: false, unseen: false, used: 0, outOfSightSince: 0, live: false, ...o })
  const on = (cards: Card[]) => [...seated(cards, NOW)].toSorted().join("")
  const many = ["a", "b", "c", "d", "e", "f"]
  check("web cards: at most a few are live", seated(many.map((k) => card(k)), NOW).size === SEATS)
  check("web cards: the live ones stay while nothing else needs a place", on(many.map((k) => card(k, { live: "cdef".includes(k) }))) === "cdef")
  check("web cards: one with no picture yet gets its turn first", on(many.map((k) => card(k, { live: "abcd".includes(k), unseen: "ef".includes(k) }))).includes("ef"))
  check("web cards: the one in use is always live, then the last used", on(many.map((k, i) => card(k, { unseen: i < 4, active: k === "f", used: k === "f" ? 2 : 0 }))).includes("f") &&
    on(many.map((k, i) => card(k, { used: i }))) === "cdef")
  check("web cards: one playing or typed in isn't let go for others", on([...many.map((k) => card(k, { unseen: true })), card("z", { live: true, busy: true, outOfSightSince: NOW - 600_000 })]).includes("z"))
  check("web cards: out of sight, a page stays a minute and never starts", on([card("a", { live: true, outOfSightSince: NOW - 5000 }), card("b", { live: true, outOfSightSince: NOW - 90_000 }), card("c", { outOfSightSince: NOW - 5000, unseen: true })]) === "a")

  const { openedBeside, holdsPage, containerOf, pagePatch, previewPatch } = await import("../../../plugins/core/canvas/beside.ts")
  const link = (id: string, x: number, y: number) => ({ id, type: "link", url: "https://example.com", x, y, width: 800, height: 600 })
  const doc: Parameters<typeof openedBeside>[0] = { nodes: [link("a", 0, 0), link("b", 900, 100)], edges: [], mine: 1 }
  const made = openedBeside(doc, doc.nodes[0], { type: "link", url: "https://example.com/2", width: 800, height: 600, container: "work" })
  const n = made.doc.nodes.at(-1)!, e = made.doc.edges[0]
  check("web cards: a link opened goes to the right, clear of other cards, an arrow to it", n.id === made.id && n.x === 880 && n.y === 740 && n.container === "work" && e.fromNode === "a" && e.toNode === n.id, n)
  check("web cards: the rest of the canvas is as it was", same(made.doc.nodes.slice(0, 2), doc.nodes) && made.doc.mine === 1)
  check("web cards: only a web address with room shows its page", holdsPage(link("a", 0, 0)) && !holdsPage({ ...link("a", 0, 0), height: 100 }) && !holdsPage({ ...link("a", 0, 0), url: "file:///etc/hosts" }))
  const { parseCanvas, writeCanvas } = await import("../../../plugins/core/canvas/codec.ts")
  const large = { ...doc.nodes[0], width: 590, height: 460, container: "work" }
  const preview = { ...large, ...previewPatch(large) }
  const saved = parseCanvas(writeCanvas({ nodes: [preview], edges: [] })).nodes[0]
  const back = { ...saved, ...pagePatch(saved) }
  check("web cards: a full-size preview stays a preview when saved, and can browse again in place",
    !holdsPage(saved) && holdsPage(back) && same(back, large))
  const small = { ...large, width: 270, height: 115 }
  const grown = { ...small, ...pagePatch(small) }
  const restored = { ...grown, ...previewPatch(grown) }
  const resized = { ...grown, width: 675 }
  check("web cards: a small preview gets its size back unless the page was resized",
    holdsPage(grown) && restored.width === small.width && restored.height === small.height && !holdsPage(restored) &&
    { ...resized, ...previewPatch(resized) }.width === resized.width)
  check("web cards: none said isn't nothing said", containerOf({ ...link("a", 0, 0), container: "" }) === "" && containerOf(link("a", 0, 0)) === undefined)
}
