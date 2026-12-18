import { useWebCard } from "@vaultite"
import { containerOf, holdsPage } from "./beside"
import type { CanvasNode } from "./codec"
import { LinkCard, LivePage } from "./LinkCard"
import { useWebBoard } from "./webboard"

function cardId(path: string, node: string) {
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (const ch of `${path}\n${node}`) {
    const c = ch.codePointAt(0) ?? 0
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  return `card-${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`
}

export function WebNode({ node: n, browsing, selected, close }: { node: CanvasNode; browsing?: boolean; selected: boolean; close: () => void }) {
  const draw = useWebCard(), board = useWebBoard(), url = String(n.url ?? "")
  const preview = <LinkCard url={url} width={n.width} height={n.height} />
  if (!draw || !board || !holdsPage(n)) return browsing ? <LivePage url={url} active={selected} close={close} /> : preview
  const { on } = board
  return draw({ card: cardId(board.path, n.id), url, container: containerOf(n), active: board.one === n.id, children: preview,
    onMove: (to, container) => on.current.moved(n.id, to, container), onContainer: (c) => on.current.inContainer(n.id, c),
    onOpen: (to, container, front) => on.current.open(n.id, to, container, front), onLeave: () => on.current.leave() })
}
