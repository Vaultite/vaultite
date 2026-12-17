import { definePlugin, rawUrl, type Store } from "@vaultite"

const portrait = (path: string) => `Qa people/Portraits/${path.split("/").pop()!.split(/[-.]/)[0]}.svg`

const portraits = definePlugin({
  add: {
    "note.top": {
      banner: { sort: 0, render: ({ type }) => (type === "person" ? <div data-qa-banner style={{ height: 6, borderRadius: 3, background: "var(--blue)", margin: "4px 0 12px" }} /> : null) },
      met: { render: ({ type }) => (type === "person" ? <p data-qa-met>Met this spring</p> : null) },
    },
    "note.title": { role: { render: ({ type }) => (type === "person" ? <p data-qa-subtitle style={{ opacity: 0.6, margin: "2px 0 0" }}>Keeper of the lighthouse</p> : null) } },
  },
  noteTop: { earlier: { sort: 0, render: ({ type }) => (type === "person" ? <p data-qa-earlier>Added by its earlier name</p> : null) } },
  noteEnd: { end: { render: ({ type }) => (type === "person" ? <p data-qa-end>Under the text</p> : null) } },
  wrap: {
    "note.title": {
      portrait: {
        sort: 10,
        render: ({ path, type, children }) => {
          if (type !== "person") return children
          if (path.endsWith("Carol Diaz.md")) throw new Error("a portrait that fails")
          if (path.endsWith("Bob Lee.md")) return <header data-qa-portrait>A portrait that leaves the title out</header>
          return (
            <header data-qa-portrait style={{ display: "flex", alignItems: "center", gap: 20, margin: "8px 0 12px" }}>
              <img src={rawUrl(portrait(path))} alt="" style={{ width: 88, height: 88, borderRadius: 9999, flex: "none" }} />
              <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
            </header>
          )
        },
      },
      frame: { sort: 20, render: ({ type, children }) => (type === "person" ? <div data-qa-frame>{children}</div> : children) },
    },
  },
  fileIcons: (store: Store) => Object.fromEntries(store.files.files.filter((f) => f.type === "person" || f.type === "organization")
    .map((f) => [f.path, { icon: "user", image: { path: portrait(f.path), round: f.type === "person" } }])),
})

export default portraits
