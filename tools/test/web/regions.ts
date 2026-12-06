import { check } from "../lib.ts"
import { same, web } from "./lib.ts"

type Part = { key: string; sort: number }
type Wrapper = { key: string; sort?: number }
type Image = { path: string; round: boolean; v: number }
type Linked = { type: string | null; glyph?: { src: string; round: boolean } }

{
  const r: {
    inOrder: (own: Part[], added: Part[]) => Part[]; afterProperties: (sort: number | undefined) => number; PROPERTIES_SORT: number
    nesting: (wrappers: Wrapper[]) => Wrapper[]; placedOnce: (times: number) => boolean
  } = await web("core/regions.ts")
  const own = [{ key: "title", sort: 10 }, { key: "notices", sort: 15 }, { key: "properties", sort: r.PROPERTIES_SORT }]
  const added = [{ key: "later", sort: 100 }, { key: "banner", sort: 0 }, { key: "between", sort: 12 }, { key: "tie", sort: 10 }]
  check("regions: the core's parts and added items by sort, the core's first on a tie", same(r.inOrder(own, added).map((p) => p.key), ["banner", "title", "tie", "between", "notices", "properties", "later"]))
  check("regions: noteTop's items stay after the properties whatever their sort", r.afterProperties(0) > r.PROPERTIES_SORT && r.afterProperties(undefined) === 100 && r.afterProperties(250) === 250)
  check("regions: wrappers nest by sort, the lowest outermost, then as listed", same(r.nesting([{ key: "frame", sort: 20 }, { key: "plain" }, { key: "portrait", sort: 10 }, { key: "again", sort: 20 }]).map((w) => w.key),
    ["portrait", "frame", "again", "plain"]))
  check("regions: a wrapper keeps the region only by placing it once", r.placedOnce(1) && !r.placedOnce(0) && !r.placedOnce(2))
}

{
  const { imageOf }: { imageOf: (given: { path: string; round?: boolean } | undefined, find: (p: string) => { path: string; mtime: number } | undefined) => Image | undefined } =
    await web("core/fileimage.ts")
  const files = new Map([["People/Portraits/Alice Park.png", { path: "People/Portraits/Alice Park.png", mtime: 42 }], ["People/Alice Park.md", { path: "People/Alice Park.md", mtime: 1 }]])
  const find = (p: string) => files.get(p)
  check("image: a vault image file with its modified time, square unless round", same(imageOf({ path: "People/Portraits/Alice Park.png" }, find), { path: "People/Portraits/Alice Park.png", v: 42, round: false }) &&
    imageOf({ path: "People/Portraits/Alice Park.png", round: true }, find)?.round === true)
  check("image: an address, a missing file or one that isn't an image draws nothing", imageOf({ path: "https://example.com/a.png" }, find) === undefined &&
    imageOf({ path: "People/Portraits/Bob Lee.png" }, find) === undefined && imageOf({ path: "People/Alice Park.md" }, find) === undefined && imageOf(undefined, find) === undefined)
}

{
  const md: { renderMarkdown(text: string, opts: { resolves: (t: string) => { kind: string; file?: string } | null; linked: (file: string) => Linked | null }): string } = await web("core/markdown.ts")
  const resolves = (t: string) => (t === "Alice Park" ? { kind: "person", file: "People/Alice Park.md" } : t === "Plan" ? { kind: "file", file: "Plan.md" } : null)
  const linked = (file: string): Linked => (file === "People/Alice Park.md" ? { type: "person", glyph: { src: "api/raw/a.png?path=x", round: true } } : { type: null })
  const html = md.renderMarkdown("Met [[Alice Park]] about [[Plan]] and [[Nobody]].", { resolves, linked })
  check("links: a file's path and type on its link, its kind's class kept", html.includes('class="wikilink person" data-wiki="Alice Park" data-file="People/Alice Park.md" data-type="person"'), html)
  check("links: the picture before a link to a file that has one", /data-type="person"><img class="link-glyph" data-round src="api\/raw\/a.png\?path=x"[^>]*>Alice Park<\/a>/.test(html), html)
  check("links: none for a file without, nor a missing one", html.includes('data-file="Plan.md">Plan</a>') && html.includes('class="wikilink missing" data-wiki="Nobody">Nobody</a>'), html)
}
