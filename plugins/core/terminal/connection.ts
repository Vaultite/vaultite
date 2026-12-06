import { CLOSE } from "./closes"

export type Away = { label: string; reason: string; in?: boolean }

export type Status = { kind: "live"; blocked?: boolean } | { kind: "connecting"; tries: number } | { kind: "exited"; code: number; signal: number }
  | { kind: "ended" }
  | { kind: "refused"; reason: string }
  | ({ kind: "away" } & Away)

type Replay = "none" | "awaited" | "drawing"

export type Phase =
  | { kind: "unopened" }
  | { kind: "opening" }
  | { kind: "attached"; replay: Replay }
  | { kind: "waiting" }
  | { kind: "over" }
  | { kind: "disposed" }

export type Conn = { at: Phase; socketsAsked: number; triesSinceAttached: number; attachOnly: boolean; away: Away | null }

export type ConnEvent =
  | { type: "open" }
  | { type: "restart" }
  | { type: "attached"; sock: number; fresh: boolean; drawn: boolean }
  | { type: "blocked"; sock: number }
  | { type: "unreachable"; sock: number; away: Away }
  | { type: "refused"; sock: number; reason: string }
  | { type: "gone"; sock: number; ended: boolean }
  | { type: "exit"; sock: number; code: number; signal: number; lost: boolean; ended: boolean; agent: boolean }
  | { type: "bytes"; sock: number }
  | { type: "replayed"; sock: number }
  | { type: "closed"; sock: number; code: number }
  | { type: "retry" }
  | { type: "shown" }
  | { type: "dispose" }

export type ConnEffect =
  | { do: "connect"; sock: number; attachOnly: boolean }
  | { do: "close" }
  | { do: "status"; status: Status }
  | { do: "retry"; ms: number }
  | { do: "cancel retry" }
  | { do: "over" }
  | { do: "close tab" }
  | { do: "reset" }
  | { do: "hold" }
  | { do: "settle" }
  | { do: "write"; replay: boolean }

export type ConnStep = { state: Conn; effects: ConnEffect[] }

export const unopened = (attachOnly: boolean): Conn => ({ at: { kind: "unopened" }, socketsAsked: 0, triesSinceAttached: 0, attachOnly, away: null })

// A replay holds programs' old questions to the terminal: answered again, the answers would reach the shell as typing.
export const answers = (c: Conn) => c.at.kind !== "attached" || c.at.replay !== "drawing"

export const connName = (c: Conn) => (c.at.kind === "attached" && c.at.replay !== "none" ? `attached (replay ${c.at.replay})` : c.at.kind)

const stay = (state: Conn): ConnStep => ({ state, effects: [] })
const effects = (...all: (ConnEffect | false)[]) => all.filter((x): x is ConnEffect => x !== false)
const heard = (c: Conn) => c.at.kind === "opening" || c.at.kind === "attached"

function connect(c: Conn, attachOnly = c.attachOnly): ConnStep {
  const sock = c.socketsAsked + 1
  return { state: { ...c, at: { kind: "opening" }, socketsAsked: sock, attachOnly, away: null }, effects: [{ do: "connect", sock, attachOnly }] }
}

function over(c: Conn, how: Status | "close tab"): ConnStep {
  return { state: { ...c, at: { kind: "over" } }, effects: how === "close tab" ? [{ do: "close tab" }] : [{ do: "status", status: how }, { do: "over" }] }
}

function closed(c: Conn, code: number): ConnStep {
  if (c.at.kind === "over") return { state: c, effects: [{ do: "settle" }] }
  const how: Status | null = code === CLOSE.refused ? { kind: "refused", reason: "" } : code === CLOSE.gone ? { kind: "ended" } : code === CLOSE.exited ? { kind: "exited", code: -1, signal: 0 } : null
  if (how) { const s = over(c, how); return { state: s.state, effects: [{ do: "settle" }, ...s.effects] } }
  const tries = c.triesSinceAttached + 1
  return { state: { ...c, at: { kind: "waiting" }, triesSinceAttached: tries }, effects: [{ do: "settle" },
    { do: "status", status: c.away ? { kind: "away", ...c.away } : { kind: "connecting", tries } },
    { do: "retry", ms: Math.min(c.away ? 15000 : 10000, 400 * 2 ** Math.min(tries, 5)) }] }
}

function attached(c: Conn, e: { fresh: boolean; drawn: boolean }): ConnStep {
  return { state: { ...c, at: { kind: "attached", replay: e.fresh ? "none" : "awaited" }, triesSinceAttached: 0, attachOnly: true },
    effects: effects(e.drawn && !e.fresh && { do: "hold" }, { do: "reset" }, e.fresh && { do: "settle" }, { do: "status", status: { kind: "live" } }) }
}

type FromSocket = Extract<ConnEvent, { sock: number }>
type Heard<T extends FromSocket["type"]> = (c: Conn, e: Extract<FromSocket, { type: T }>) => ConnStep
const whileHeard = <T extends FromSocket["type"]>(fn: Heard<T>): Heard<T> => (c, e) => (heard(c) ? fn(c, e) : stay(c))

function bytes(c: Conn): ConnStep {
  const replay = c.at.kind === "attached" && c.at.replay === "awaited"
  return { state: replay ? { ...c, at: { kind: "attached", replay: "drawing" } } : c, effects: [{ do: "write", replay }] }
}

function replayed(c: Conn): ConnStep {
  if (c.at.kind !== "attached" || c.at.replay !== "drawing") return stay(c)
  return { state: { ...c, at: { kind: "attached", replay: "none" } }, effects: [{ do: "settle" }] }
}

function exit(c: Conn, e: Extract<ConnEvent, { type: "exit" }>): ConnStep {
  if (e.ended || (!e.code && !e.signal && !e.lost)) return over(c, "close tab")
  return over(c, e.agent || e.lost ? { kind: "ended" } : { kind: "exited", code: e.code, signal: e.signal })
}

type SocketSteps = { [T in FromSocket["type"]]: Heard<T> }
const FROM_SOCKET: SocketSteps = {
  closed: (c, e) => closed(c, e.code),
  bytes,
  replayed,
  attached: (c, e) => (c.at.kind === "opening" ? attached(c, e) : stay(c)),
  blocked: (c) => (c.at.kind === "attached" ? { state: c, effects: [{ do: "status", status: { kind: "live", blocked: true } }] } : stay(c)),
  unreachable: whileHeard((c, e) => stay({ ...c, away: e.away })),
  refused: whileHeard((c, e) => over(c, { kind: "refused", reason: e.reason })),
  gone: whileHeard((c, e) => over(c, e.ended ? "close tab" : { kind: "ended" })),
  exit: whileHeard(exit),
}

function fromSocket<T extends FromSocket["type"]>(c: Conn, e: Extract<FromSocket, { type: T }>): ConnStep {
  const lastAsked = e.sock === c.socketsAsked, hasSocket = heard(c) || c.at.kind === "over"
  return lastAsked && hasSocket ? FROM_SOCKET[e.type](c, e) : stay(c)
}

function restart(c: Conn): ConnStep {
  if (c.at.kind === "unopened") return stay(c)
  const s = connect(c, false)
  return { state: s.state, effects: effects(c.at.kind === "waiting" && { do: "cancel retry" }, heard(c) && { do: "close" },
    { do: "reset" }, { do: "status", status: { kind: "connecting", tries: 0 } }, ...s.effects) }
}

function shown(c: Conn): ConnStep {
  if (c.at.kind !== "waiting" || c.away) return stay(c)
  const s = connect(c)
  return { state: s.state, effects: [{ do: "cancel retry" }, ...s.effects] }
}

const dispose = (c: Conn): ConnStep => ({ state: { ...c, at: { kind: "disposed" } },
  effects: effects(c.at.kind === "waiting" && { do: "cancel retry" }, (heard(c) || c.at.kind === "over") && { do: "close" }) })

export function stepConn(c: Conn, e: ConnEvent): ConnStep {
  if (c.at.kind === "disposed") return stay(c)
  switch (e.type) {
    case "open": return c.at.kind === "unopened" ? connect(c) : stay(c)
    case "restart": return restart(c)
    case "retry": return c.at.kind === "waiting" ? connect(c) : stay(c)
    case "shown": return shown(c)
    case "dispose": return dispose(c)
    default: return fromSocket(c, e)
  }
}
