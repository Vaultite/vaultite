import { useMemo } from "react"
import { Folder } from "lucide-react"
import { useBurst } from "@/core/burst"
import { kindIcon } from "@/core/filekinds"
import { get } from "@/core/http"
import type { Hit } from "@/core/namesearch"
import { useStateFor } from "@/core/statefor"
import type { HiddenRow } from "../../../core/hidden.ts"
import { lowerFolded } from "../../../core/fold.ts"
import { marksOf, wordRanges } from "../../../core/searchquery.ts"
import { typesHidden } from "../../../core/typedpath.ts"

const lastOf = (path: string) => path.slice(path.lastIndexOf("/") + 1)

function rowHit({ path, folder }: HiddenRow, last: string): Hit {
  const title = lastOf(path)
  return {
    id: `${folder ? "folder" : "file"}-${path}`, title, meta: path.slice(0, -title.length - 1).split("/").join(" / "), kind: "File", icon: folder ? Folder : kindIcon(path),
    tint: "var(--muted-foreground)", text: "", recent: 0, marks: last ? marksOf(wordRanges(title, [last])) : [], score: 0, ...(folder ? { fills: `${path}/` } : { file: path }),
  }
}

export function useHidden(query: string) {
  const q = query.trim(), on = typesHidden(q), last = lowerFolded(lastOf(q.replace(/\\/g, "/")))
  const [rows, setRows] = useStateFor<HiddenRow[]>([on], () => [])
  useBurst(on ? (signal) => {
    get<HiddenRow[]>(`files/hidden?q=${encodeURIComponent(q)}`, signal).then((r) => { if (!signal.aborted) setRows(r) }, () => { if (!signal.aborted) setRows([]) })
  } : null, [q, on, setRows], "the switcher's hidden files", { wait: 40 })
  const hits = useMemo(() => rows.filter((r) => lowerFolded(r.path).includes(last)).map((r) => rowHit(r, last)), [rows, last])
  return { asked: on, hits }
}
