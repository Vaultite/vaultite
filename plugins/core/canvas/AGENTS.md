## Canvases (`*.canvas`, JSON Canvas)
A board of cards joined by arrows, in the open JSON Canvas format (jsoncanvas.org, spec 1.0), so other apps open the
same files. New ones go next to the note being written, else in the vault's root ("New canvas" in the palette, `/canvas`
in a note), or in the folder right-clicked in the file tree (its New canvas). The app draws it as an infinite canvas;
`![[Canvases/Plan.canvas]]` on a line of its own in a note or a dashboard shows a picture of it (`|400`: its height).
`GET /api/render?path=Canvases/Plan.canvas` reads it as text: its cards (by group), notes as [[links]], and its
connections. The graph view draws a line from a canvas to every note it shows.

The shape (other apps write it indented with tabs; keep keys you don't know):

    {"nodes": [
       {"id": "g1", "type": "group", "label": "Launch", "x": -40, "y": -80, "width": 700, "height": 320, "color": "4"},
       {"id": "t1", "type": "text", "text": "## Plan\nShip the beta to [[Alice Park]].", "x": 0, "y": 0, "width": 260, "height": 120},
       {"id": "f1", "type": "file", "file": "Projects/Lighthouse.md", "x": 340, "y": -20, "width": 280, "height": 220},
       {"id": "l1", "type": "link", "url": "https://example.com", "x": 0, "y": 320, "width": 260, "height": 100}
     ],
     "edges": [
       {"id": "e1", "fromNode": "t1", "fromSide": "right", "toNode": "f1", "toSide": "left", "label": "then"}
     ]}

- Nodes: `text` (Markdown), `file` (a vault path; `subpath: "#Heading"` for part of a note; images show as pictures),
  `link` (a web address; from 320x240 up the desktop app shows its page, live in the Browser (below); smaller, and
  elsewhere, the app shows its page's preview, like a link unfurl: title, site, description, icon and, on a
  tall card, its image; `GET /api/canvas/link?url=<address>` gives it as `{url, title, site, description, image, icon}`,
  nothing kept in the vault), `group` (`label`; the cards inside its box belong to it). Every node has a unique `id` and
  `x`, `y`, `width`, `height` in pixels (y grows downwards); groups come first in the list (they're drawn behind).
- Edges: `fromNode` / `toNode` (node ids), optional `fromSide` / `toSide` (top, right, bottom, left), `fromEnd` /
  `toEnd` (`none` or `arrow`; default: an arrow where it ends only) and `label`.
- `color` on a node or an edge: `"1"` red, `"2"` orange, `"3"` yellow, `"4"` green, `"5"` cyan, `"6"` purple, or a hex
  colour like `"#4a90d9"`. Leave it out for none.
- A file's card shows its name only while hovered or selected, and no border unless it has a `color` or a `border`
  style; the setting `fileFrames` (File names and frames) shows both on every one.
- `styleAttributes` (other canvas apps' keys): a card's `shape` (`pill`, `circle`, `diamond`, `parallelogram`) and
  `border` (`dashed`, `dotted`, `invisible`); an edge's `path` (`long-dashed`, `short-dashed`, `dotted`). Others are kept.
- A group with `collapsed: true` is folded: the app draws it as its bar and hides the cards inside it (and their arrows)
  until it's unfolded; the cards stay in the file as they are.
- Presenting (Present in the board's zoom bar) goes from group to group on the board itself, dimming the rest: in the order arrows between groups give, the
  rest in reading order. To make a deck, put each slide's cards in a group and join the groups with arrows.
- Keep the JSON valid: a canvas that doesn't parse isn't drawn. Sentence case on cards, no emojis.
- The board's settings (below) are also `GET`/`PUT /api/canvas/settings`.
- After you reorder or skip groups in Presentation order (the zoom bar's options),
  `vaultitePresentation` on the document holds `order` (group ids) and `hidden` (group ids skipped during playback).
  New groups follow the ordered ones. Missing ids are ignored. The order of `nodes` still controls stacking.
- `vaultiteDrawing` on the document holds what's drawn with the pen, drawn over the cards: one object a stroke, its
  `points` as "x,y x,y …" from the stroke's own `x`, `y`, which is its box's top left (a curve goes through them).
  `size` is its width in pixels, `color` as a card's (none: the text's colour), `tool: "highlighter"` a wide see-through
  one, `pressure` a number from 0 to 100 for each point where the pen gave it. It's a key of its own because Obsidian
  deletes nodes whose `type` it doesn't know and keeps keys it doesn't. A stroke inside a group's box belongs to it.
  As text a canvas says only how many strokes it has, by group:

      "vaultiteDrawing": [{"id": "s1", "x": 20, "y": 40, "size": 4, "color": "1", "points": "2,2 40.5,18 90,2"}]

- In the desktop app (the Browser on) a web card is a page of the Browser: logins, Shields, dark pages and prompts as in
  a tab; a few are live at once, the rest are their last picture. `container` on a `link` node is the Browser's container
  it opens in (an id, or a name in any case; `""`: none); left out, its site's rule, else the workspace's, else none.
  A link followed in it changes its `url`; one meant for a new tab, and a ⌘-click on a link in any card, is a card beside it,
  joined by an arrow. Agents can't see or use these pages: open a tab for that. Make new ones about 800x600.
  Back to preview in the toolbar or card menu sets `vaultitePreview: true` to keep the link preview even on a large card.
  Browse here clears it. If the card needs to grow, `vaultitePreviewSize` keeps its original width and height for the
  return to preview, unless you resize the page yourself.
- On the web and phones a web card is a preview. Browse here loads the page in the card, sandboxed, until it goes back;
  which cards show one isn't in the file. A card under 480x360 grows to fit a page (an edit, undone like one). A site
  that refuses to be embedded (`framed: false` in its preview) keeps its preview and opens in the browser instead.
- Zooming and presenting never change the canvas.
