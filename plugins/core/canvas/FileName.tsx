import { cn } from "@vaultite"
import type { CanvasNode } from "./codec"
import { fileName, px } from "./look"

type Props = { node: CanvasNode; always: boolean; selected: boolean; open: (newTab: boolean) => void }

export function FileName({ node: n, always, selected, open }: Props) {
  const file = String(n.file ?? "")
  return (
    <button type="button" data-no-drag className={cn("absolute bottom-full left-0 cursor-pointer truncate text-left font-medium text-muted-foreground hover:text-foreground hover:underline", always ? "max-w-full" : "canvas-name")}
      style={{ paddingBottom: always ? 4 : px(4), fontSize: always ? `clamp(13px, ${px(13)}, 24px)` : px(13) }} data-shown={selected ? "" : undefined}
      onClick={(e) => { e.stopPropagation(); open(e.metaKey || e.ctrlKey) }} data-opens data-canvas-open={file}>
      {always ? <Label node={n} file={file} /> : <span className="rounded-[4px] bg-background"><Label node={n} file={file} /></span>}
    </button>
  )
}

const Label = ({ node: n, file }: { node: CanvasNode; file: string }) => <>{fileName(file).replace(/\.md$/i, "")}{typeof n.subpath === "string" ? n.subpath : ""}</>
