import type { App } from "../app.ts"
import { topic, topics } from "../docs.ts"
import { defineOp, type Op, opDoc, OpError } from "../ops.ts"

export function docsOps(app: App): Op[] {
  return [defineOp({
    id: "docs.list",
    summary: "List the docs topics: the vault in full, the app's settings, each plugin's file formats.",
    kind: "read",
    run: () => [{ id: "api", title: "Operations (the API)", plugin: null }, ...topics(app.plugins).map(({ id, title, plugin }) => ({ id, title, plugin }))],
    text: (rows) => rows.map((t) => `- \`${t.id}\`: ${t.title}`).join("\n"),
  }), defineOp({
    id: "docs.read",
    cli: "docs",
    mcp: "docs",
    summary: "The docs, read when needed: a kind of file's format (read it before writing one), the app's settings, the API.",
    help: `Omit the topic to list guides. Use a plugin id, title words, api for the catalog or an operation id for one entry.

  vau docs
  vau docs people
  vau docs note.create`,
    kind: "read",
    params: { topic: { type: "string", description: "topic, operation id (note.create) or title words; leave out for the list" } },
    args: ["topic"],
    run: ({ topic: t }) => {
      if (!t) return { topics: [{ id: "api", title: "Operations (the API)" }, ...topics(app.plugins).map(({ id, title }) => ({ id, title }))] }
      if (t.trim().toLowerCase() === "api") return { id: "api", text: app.opsDoc() }
      const id = t.trim().toLowerCase()
      const op = id.includes(".") && app.catalog().find((e) => e.id === id)
      if (op) return { id, text: opDoc(op, "##") }
      try {
        const d = topic(app.plugins, t)
        return { id: d.id, text: d.text }
      } catch (e) {
        throw new OpError(e instanceof Error ? e.message : String(e), 404)
      }
    },
    text: (r) => (r.topics ? r.topics.map((t) => `- \`${t.id}\`: ${t.title}`).join("\n") : r.text),
  })]
}
