import { check, section } from "../lib.ts"
import { type Any, plugin, same } from "./lib.ts"

type Sock = { path: string; readyState: number; onopen: Any; onmessage: Any; onclose: Any; send(d: Any): void; close(): void }

await section("terminal connection: its machine", async () => {
  const m: Any = await plugin("terminal/connection.ts")
  const drive = (events: Any[], attachOnly = false) => {
    let c = m.unopened(attachOnly)
    const did = events.map((e) => { const r = m.stepConn(c, e); c = r.state; return `${m.connName(c)}: ${r.effects.map((x: Any) => x.do).join(" ")}` })
    return { c, did }
  }
  const a = drive([{ type: "shown" }, { type: "retry" }, { type: "restart" }, { type: "bytes", sock: 0 }, { type: "open" }, { type: "open" }])
  check("terminal connection: before its view opens nothing connects (a window's focus, a late timer, Restart), and it opens once",
    same(a.did, ["unopened: ", "unopened: ", "unopened: ", "unopened: ", "opening: connect", "opening: "]) && a.c.socketsAsked === 1, a)
  const b = drive([{ type: "open" }, { type: "attached", sock: 1, fresh: false, drawn: true }, { type: "restart" }, { type: "bytes", sock: 1 }, { type: "closed", sock: 1, code: 1006 },
    { type: "attached", sock: 2, fresh: true, drawn: true }, { type: "replayed", sock: 2 }])
  check("terminal connection: Restart while attached closes that socket, whose replay and close are then nobody's",
    same(b.did, ["opening: connect", "attached (replay awaited): hold reset status", "opening: close reset status connect", "opening: ", "opening: ", "attached: reset settle status", "attached: "])
    && b.c.attachOnly === true && m.answers(b.c), b)
  const c = drive([{ type: "open" }, { type: "attached", sock: 1, fresh: false, drawn: false }, { type: "bytes", sock: 1 }, { type: "bytes", sock: 1 }, { type: "closed", sock: 1, code: 1006 },
    { type: "replayed", sock: 1 }, { type: "retry" }, { type: "attached", sock: 2, fresh: false, drawn: true }])
  check("terminal connection: a socket lost while its replay draws leaves no replay behind: the next attach starts its own",
    same(c.did, ["opening: connect", "attached (replay awaited): reset status", "attached (replay drawing): write", "attached (replay drawing): write", "waiting: settle status retry",
      "waiting: ", "opening: connect", "attached (replay awaited): hold reset status"]) && m.answers(c.c), c)
  const d = drive([{ type: "open" }, { type: "exit", sock: 1, code: 3, signal: 0, lost: false, ended: false, agent: false }, { type: "gone", sock: 1, ended: true }, { type: "bytes", sock: 1 },
    { type: "closed", sock: 1, code: 1006 }, { type: "shown" }, { type: "retry" }, { type: "dispose" }, { type: "restart" }, { type: "open" }])
  check("terminal connection: once over, only Restart or letting go moves it; let go, nothing does",
    same(d.did, ["opening: connect", "over: status over", "over: ", "over: write", "over: settle", "over: ", "over: ", "disposed: close", "disposed: ", "disposed: "]), d)
})

await section("terminal connection", async () => {
  const g: Any = globalThis
  const was = { document: g.document, window: g.window }
  let trace: string[] = [], timers: { id: number; ms: number; fn: () => void }[] = [], ids = 0
  const socks: Sock[] = [], draws: (() => void)[] = []
  let typed: (d: string, reply: boolean) => void = () => {}
  const el = () => Object.assign(new EventTarget(), { style: {}, dataset: {}, clientWidth: 800, remove() {} })
  g.document = Object.assign(new EventTarget(), { visibilityState: "visible", createElement: el, documentElement: { classList: { contains: () => false } } })
  g.window = Object.assign(new EventTarget(), {
    setTimeout: (fn: () => void, ms: number) => { const id = ++ids; timers.push({ id, ms, fn }); trace.push(`timer ${ms}`); return id },
  })
  const clearWas = g.clearTimeout
  g.clearTimeout = (id: Any) => { if (timers.some((t) => t.id === id)) { timers = timers.filter((t) => t.id !== id); trace.push("timer cleared") } else clearWas(id) }
  g.__term = {
    agent: null, minted: true, trace,
    open: (path: string) => {
      const s: Sock = { path, readyState: 1, onopen: null, onmessage: null, onclose: null,
        send: (d) => trace.push(d instanceof Uint8Array ? `send bytes ${new TextDecoder().decode(d)}` : `send ${d}`), close: () => { s.readyState = 3; trace.push("socket closed by the page") } }
      socks.push(s)
      trace.push(`socket${/[?&]attach=1/.test(path) ? " attach" : ""}`)
      return s
    },
    term: (o: Any) => ({
      o, cols: 80, rows: 24, cellPixels: { cw: 8, ch: 16 }, viewport: { y: 0, base: 0 }, textarea: new EventTarget(), screenEl: null,
      registerLinkProvider: () => ({ dispose() {} }), attachCustomKeyEventHandler() {}, setTheme() {}, setFont() {}, setWebgl() {}, setCursor() {},
      onBytes: (fn: Any) => { typed = fn; return { dispose() {} } }, onResize: () => ({ dispose() {} }),
      write: (d: Any, cb?: () => void) => { trace.push(`write ${d instanceof Uint8Array ? new TextDecoder().decode(d) : d}`); if (cb) draws.push(cb) },
      reset: () => { draws.length = 0; trace.push("reset") }, holdFrame: () => { trace.push("hold"); return () => trace.push("show") }, scrollToRow() {},
      setScrollback(n: number) { o.scrollback = n; trace.push(`scrollback ${n}`) }, open() {}, fit() {}, focus() {}, paste: (t: string) => trace.push(`paste ${t}`), dispose: () => trace.push("term disposed"),
      hasSelection: () => false,
    }),
  }
  try {
    const live: Any = await plugin("terminal/live.ts")
    const CLOSE = (await plugin("terminal/closes.ts")).CLOSE
    let n = 0
    const start = (o: { agent?: boolean; minted?: boolean; view?: boolean } = {}) => {
      g.__term.agent = o.agent ? { name: "claude" } : null; g.__term.minted = o.minted ?? true
      trace.length = 0; timers = []; socks.length = 0; draws.length = 0
      const l = live.acquire(`t${++n}`)
      l.mounted = true
      if (o.view !== false) l.view = { status: (s: Any) => trace.push(`status ${JSON.stringify(s)}`), close: () => trace.push("tab closed") }
      l.open()
      return l
    }
    const sock = () => socks[socks.length - 1]
    const say = (m: Any, s = sock()) => s.onmessage({ data: JSON.stringify(m) })
    const bytes = (t: string, s = sock()) => s.onmessage({ data: new TextEncoder().encode(t).buffer })
    const drop = (code = 1006, s = sock()) => { s.readyState = 3; s.onclose({ code }) }
    const tick = () => { const t = timers.shift(); t?.fn() }
    const draw = () => { for (const cb of draws.splice(0)) cb() }
    const took = () => trace.splice(0)

    let l = start()
    say({ t: "attached", fresh: true, scrollback: 5000, started: "new 40ms" }); say({ t: "size", cols: 80, rows: 24 })
    bytes("$ "); draw(); typed("a", false); typed("\x1b[?1;2c", true)
    check("terminal connection: a new terminal starts its shell, and once attached shows live, draws what comes and sends what's typed and answered",
      same(took(), ["socket", "scrollback 5000", "reset", 'status {"kind":"live"}', "write $ ", "send bytes a", "send bytes \x1b[?1;2c"]), trace)

    drop()
    const lost = took()
    tick(); say({ t: "attached", fresh: false, scrollback: 5000 }); bytes("the screen")
    typed("\x1b[?1;2c", true); typed("b", false)
    const during = took()
    draw(); typed("\x1b[?1;2c", true)
    check("terminal connection: a dropped socket is asked again after a wait, attaching only; the old frame stays until the replay is drawn, and while it draws only typing is sent",
      same(lost, ['status {"kind":"connecting","tries":1}', "timer 800"])
      && same(during, ["socket attach", "hold", "reset", 'status {"kind":"live"}', "write the screen", "send bytes b"])
      && same(took(), ["show", "send bytes \x1b[?1;2c"]), [lost, during, trace])

    for (let i = 0; i < 6; i++) { drop(); tick() }
    check("terminal connection: each failed try waits twice as long, up to 10 s, counting from the last time it attached",
      same(took().filter((x) => x.startsWith("timer") || x.startsWith("status")).join(" "), [1, 2, 3, 4, 5, 6].map((i) => `status {"kind":"connecting","tries":${i}} timer ${Math.min(10000, 400 * 2 ** Math.min(i, 5))}`).join(" ")), trace)
    say({ t: "attached", fresh: false }); drop(); took()
    g.window.dispatchEvent(new Event("focus"))
    check("terminal connection: the window shown again tries at once", same(took(), ["timer cleared", "socket attach"]), trace)
    l.dispose()
    check("terminal connection: let go, it closes its socket and nothing follows a late close", (drop(), same(took(), ["socket closed by the page", "term disposed"])) && timers.length === 0, trace)

    l = start()
    say({ t: "unreachable", machine: "m", label: "Studio", reason: "isn't answering" }); drop(1011)
    const away = took()
    g.window.dispatchEvent(new Event("focus"))
    check("terminal connection: another machine not answering shows as away and is asked again, the window's focus not hurrying it",
      same(away, ["socket", 'status {"kind":"away","label":"Studio","reason":"isn\'t answering","in":false}', "timer 800"]) && same(took(), []), [away, trace])
    for (let i = 0; i < 5; i++) { tick(); say({ t: "unreachable", backend: "herdr", label: "Herdr" }); drop(1013) }
    check("terminal connection: away, the waits grow to 15 s", same(took().filter((x) => x.startsWith("timer")), ["timer 1600", "timer 3200", "timer 6400", "timer 12800", "timer 12800"])
      && l.status.in === true && l.status.reason === "isn't answering", trace)
    l.dispose()

    const ends = (o: Parameters<typeof start>[0], msgs: Any[], code: number | null) => {
      const x = start(o)
      say({ t: "attached", fresh: true }); took()
      for (const m of msgs) say(m)
      if (code !== null) drop(code)
      const t = took(), ended = x.ended
      x.dispose(); took()
      return [...t, `ended ${ended}`, `timers ${timers.length}`]
    }
    const over = [
      ends({}, [{ t: "exit", code: 0, signal: 0 }], CLOSE.exited),
      ends({}, [{ t: "exit", code: 2, signal: 0 }], CLOSE.exited),
      ends({ agent: true }, [{ t: "exit", code: 2, signal: 0 }], CLOSE.exited),
      ends({}, [{ t: "exit", code: 0, signal: 0, lost: true }], CLOSE.exited),
      ends({}, [{ t: "exit", code: 0, signal: 1, ended: true }], CLOSE.exited),
      ends({}, [], CLOSE.exited),
      ends({}, [{ t: "gone" }], CLOSE.gone),
      ends({}, [{ t: "gone", ended: true }], CLOSE.gone),
      ends({}, [], CLOSE.gone),
      ends({}, [{ t: "refused", reason: "not yours" }], CLOSE.refused),
      ends({}, [], CLOSE.refused),
      ends({ view: false }, [{ t: "exit", code: 0, signal: 0 }], CLOSE.exited),
    ]
    check("terminal connection: how its shell ended decides what its tab does (closes, says exited, ended or refused), and nothing is tried again",
      same(over, [
        ["tab closed", "ended true", "timers 0"],
        ['status {"kind":"exited","code":2,"signal":0}', "ended true", "timers 0"],
        ['status {"kind":"ended"}', "ended true", "timers 0"],
        ['status {"kind":"ended"}', "ended true", "timers 0"],
        ["tab closed", "ended true", "timers 0"],
        ['status {"kind":"exited","code":-1,"signal":0}', "ended true", "timers 0"],
        ['status {"kind":"ended"}', "ended true", "timers 0"],
        ["tab closed", "ended true", "timers 0"],
        ['status {"kind":"ended"}', "ended true", "timers 0"],
        ['status {"kind":"refused","reason":"not yours"}', "ended true", "timers 0"],
        ['status {"kind":"refused","reason":""}', "ended true", "timers 0"],
        [`closeView terminal/t${n}`, "ended true", "timers 0"],
      ]), over)

    l = start({ minted: false })
    const first = took()
    say({ t: "attached", fresh: false }); say({ t: "blocked" }); say({ t: "exit", code: 1, signal: 0 }); drop(CLOSE.exited); took()
    l.restart()
    const again = took()
    check("terminal connection: a tab opened from outside only attaches; Restart starts a shell again", same(first, ["socket attach"])
      && same(again, ["reset", 'status {"kind":"connecting","tries":0}', "socket"]) && l.ended === false, [first, again])
    const old = socks[0]
    say({ t: "attached", fresh: true }); took()
    say({ t: "exit", code: 1, signal: 0 }, old); bytes("late", old); drop(1006, old)
    check("terminal connection: an earlier socket's late words change nothing", same(took(), []) && l.status.kind === "live", trace)
    say({ t: "uploaded", path: "/tmp/a.png" })
    check("terminal connection: an uploaded file's path is pasted", same(took(), ["paste /tmp/a.png "]), trace)
    l.dispose()

    l = start()
    say({ t: "attached", fresh: true }); bytes("$ "); draw(); drop(); tick(); took()
    say({ t: "attached", fresh: false }); bytes(""); draw(); bytes("\x1b[c")
    typed("\x1b[?1;2c", true)
    const answered = took()
    check("terminal connection: an empty replay (a screen that couldn't be pictured) is still the replay: what comes after is answered",
      same(answered, ["hold", "reset", 'status {"kind":"live"}', "write ", "show", "write \x1b[c", "send bytes \x1b[?1;2c"]), answered)
    l.dispose()

    l = start()
    say({ t: "attached", fresh: true }); bytes("$ "); draw(); drop(); tick(); took()
    say({ t: "attached", fresh: false, scrollback: 5000 }); say({ t: "size", cols: 80, rows: 24 })
    say({ t: "later", n: 1 }); say({ fresh: true }); sock().onmessage({ data: "{not json" }); say({ t: "attached" }); say({ t: "exit2", code: 1 })
    const unknown = took()
    bytes("\x1b[c"); typed("\x1b[?1;2c", true); typed("x", false)
    const firstOutput = took()
    draw(); bytes("more"); typed("\x1b[?1;2c", true)
    check("terminal connection: with a server of another build (no empty replay sent, messages this page doesn't know) the socket is kept, typing goes through and answers resume after the first output",
      same(unknown, ["scrollback 5000", "hold", "reset", 'status {"kind":"live"}']) && same(firstOutput, ["write \x1b[c", "send bytes x"]) && same(took(), ["show", "write more", "send bytes \x1b[?1;2c"])
      && l.status.kind === "live" && sock().readyState === 1 && timers.length === 0, [unknown, firstOutput, trace])
    l.dispose()
  } finally {
    g.document = was.document; g.window = was.window; g.clearTimeout = clearWas
    delete g.__term
  }
})
