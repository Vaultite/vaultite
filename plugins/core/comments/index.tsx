import { Suspense } from "react"
import { MessageSquarePlus, MessageSquareText } from "lucide-react"
import { Arriving, currentEditor, definePlugin, share } from "@vaultite"
import { startComment } from "./client"
import { CommentsIcon } from "./Icon"
import { CommentsPanel, CommentsView, Layer } from "./lazy"

const editor = () => import("./editor")
const comments = () => !share || share.role !== "read"
const noteEditor = () => { const ed = currentEditor(); return ed?.path && ed.kind === "markdown" ? { ...ed, path: ed.path } : null }
function addComment() {
  const ed = noteEditor()
  if (!ed) return
  const v = ed.view, sel = v.state.selection.main, find = v.state.sliceDoc(sel.from, sel.to).trim().slice(0, 200)
  startComment({ path: ed.path, line: v.state.doc.lineAt(sel.from).number, ...(find ? { find } : {}) })
}
const ADD = { id: "comments:add", name: "Add comment", label: "Comment", keys: ["Mod+Alt+M"], when: () => !!noteEditor(), run: addComment, icon: MessageSquarePlus }

// oxlint-disable-next-line react/only-export-components -- a plugin's entry, as every plugin's index.tsx; fast refresh is dev-only
export default definePlugin({
  editor: async (ctx) => (ctx.kind === "markdown" && ctx.path ? [(await editor()).commentsExtension(ctx.path)] : []),
  background: () => <Suspense fallback={<Arriving />}><Layer /></Suspense>,
  sidebar: { comments: { title: "Comments", sort: 21, side: "right", hidden: true, view: "comments", names: ["margin comments", "suggestions", "threads"], flyout: { icon: CommentsIcon, width: 320 },
    render: (ctx) => <Suspense fallback={<Arriving />}><CommentsPanel {...ctx} /></Suspense> } },
  views: { comments: { icon: MessageSquareText, title: () => "Comments", render: () => <Suspense fallback={<Arriving />}><CommentsView /></Suspense> } },
  commands: comments() ? [ADD] : [],
  editorMenu: ({ path }) => (path && comments() ? [{ label: "Add comment", icon: MessageSquarePlus, run: addComment }] : []),
})

