import { check, section } from "../lib.ts"

// ---------- Browser: when agents' browsing holds a restart (electron/browser/agentbusy.ts) ----------
await section("agents hold restarts", async () => {
  const { ACTING_MS, agentActing, agentBusy, askHolds, HOLD_AT_MOST, QUIET_AFTER } = await import("../../../electron/browser/agentbusy.ts")
  const now = 1_000_000_000, unseen = { calls: 0, lastStep: 0 }
  const w = (calls: number, lastStep: number, seen = unseen) => ({ calls, lastStep, seen, now })
  check("a call under way holds the app's restart, however long ago the last action", agentBusy("app", w(2, 0)) === "an agent's call is under way in a page")
  check("the app's (its pages reload): held for 10 minutes", agentBusy("app", w(0, now - 9 * 60_000)) === "an agent acted in a page in the last 10 minutes"
    && agentBusy("app", w(0, now - 10 * 60_000)) === null)
  check("held as long as it may (an always-on agent): a recent action and an ask no longer hold it, a call under way a while more",
    agentBusy("app", w(0, now), HOLD_AT_MOST.quiet) === null && askHolds(1, HOLD_AT_MOST.quiet) === null && askHolds(1, HOLD_AT_MOST.quiet - 1) !== null
    && agentBusy("app", w(1, now), HOLD_AT_MOST.quiet) !== null && agentBusy("app", w(1, now), HOLD_AT_MOST.call) === null)
  check("the server's: an agent in the background (its container, a tab no one sees) never holds it, acting or calling",
    agentBusy("server", w(3, now)) === null && agentActing(w(3, now)) === null)
  check("…one in a tab the user sees does: a call under way, and a minute after its last action",
    agentBusy("server", w(1, now, { calls: 1, lastStep: 0 })) === "an agent's call is under way in a tab the user sees"
    && agentBusy("server", w(0, now, { calls: 0, lastStep: now - 59_000 })) === "an agent acted in a tab the user sees in the last minute"
    && QUIET_AFTER.server === 60_000 && agentBusy("server", w(0, now, { calls: 0, lastStep: now - 60_000 })) === null)
  check("acting now (what holds a restart past its cap): a seen call, or a seen action in the last 15 s",
    agentActing(w(0, 0, { calls: 1, lastStep: 0 })) !== null && agentActing(w(0, 0, { calls: 0, lastStep: now - ACTING_MS + 1 })) !== null
    && agentActing(w(0, 0, { calls: 0, lastStep: now - ACTING_MS })) === null)
})

await section("google sign-in", async () => {
  const g = await import("../../../electron/browser/googleagent.ts")
  const mac = g.firefoxAgent("148.0.7778.97", "darwin"), win = g.firefoxAgent("148.0.7778.97", "win32"), linux = g.firefoxAgent("148.0.7778.97", "linux")
  check("google sign-in: a Firefox of Chromium's month on each platform", mac === "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:149.0) Gecko/20100101 Firefox/149.0"
    && win.includes("(Windows NT 10.0; Win64; x64; rv:149.0)") && linux.includes("(X11; Linux x86_64; rv:149.0)"), [mac, win, linux])
  const h = g.asFirefox({ "user-agent": "Mozilla/5.0 Chrome/148", "Sec-CH-UA": '"Chromium";v="148"', "sec-ch-ua-mobile": "?0", "sec-ch-ua-platform": '"macOS"',
    "Sec-CH-UA-Full-Version-List": "x", Cookie: "SID=1", "Sec-Fetch-Mode": "navigate" }, mac)
  check("google sign-in: requests carry Firefox's user agent, no client hints, the rest as they were",
    JSON.stringify(h) === JSON.stringify({ Cookie: "SID=1", "Sec-Fetch-Mode": "navigate", "User-Agent": mac }), h)
  check("google sign-in: only accounts.google.com", g.isSignIn("https://accounts.google.com/v3/signin/identifier") && g.isSignIn("https://accounts.google.com/gsi/iframe")
    && !g.isSignIn("https://mail.google.com/") && !g.isSignIn("https://accounts.google.com.evil.example/") && !g.isSignIn("http://accounts.google.com/"))
  check("google sign-in: its tab or popup sees Firefox, its frames in another site see that site's browser",
    g.seesFirefox("https://accounts.google.com/v3/signin/identifier", "https://accounts.google.com/v3/signin/identifier")
    && g.seesFirefox("https://accounts.google.com/_/lookup", "https://accounts.google.com/o/oauth2/v2/auth")
    && !g.seesFirefox("https://accounts.google.com/gsi/button", "https://www.lighthouse.example/login")
    && !g.seesFirefox("https://www.lighthouse.example/", "https://accounts.google.com/v3/signin/identifier"))
})

await section("agents from outside fetch nothing inside", async () => {
  const { fetchOutside } = await import("../../../electron/browser/outsidefetch.ts")
  const { localUrl } = await import("../../../core/web.ts")
  const names = new Map(Object.entries({ "files.example.com": ["93.184.216.34"], "hop.example.com": ["93.184.216.34"], "rebound.example.com": ["127.0.0.1"], "lan.example.com": ["93.184.216.34", "192.168.1.1"] }))
  const guard = { local: localUrl, resolve: async (h: string) => names.get(h) ?? [] }
  const pages = new Map(Object.entries({
    "https://files.example.com/a.pdf": () => new Response("pdf"),
    "https://hop.example.com/ok": () => new Response(null, { status: 302, headers: { location: "https://files.example.com/a.pdf" } }),
    "https://hop.example.com/in": () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1:8793/api/dictation/cloud" } }),
    "https://hop.example.com/lan": () => new Response(null, { status: 307, headers: { location: "//192.168.1.1/admin" } }),
    "https://hop.example.com/name": () => new Response(null, { status: 301, headers: { location: "https://rebound.example.com/x" } }),
    "https://hop.example.com/loop": () => new Response(null, { status: 302, headers: { location: "/loop" } }),
  }))
  const asked: string[] = []
  const fetch = async (url: string, o: RequestInit) => { asked.push(`${o.redirect} ${url}`); return pages.get(url)?.() ?? new Response("inside", { status: 200 }) }
  const got = (url: string) => fetchOutside(fetch, url, {}, guard, (why) => new Error(why)).then((r) => r.text(), (e: Error) => `refused: ${e.message}`)
  check("a public file, straight or behind a redirect, is fetched", await got("https://files.example.com/a.pdf") === "pdf" && await got("https://hop.example.com/ok") === "pdf")
  const inside = [await got("http://localhost:8793/api/x"), await got("https://hop.example.com/in"), await got("https://hop.example.com/lan"), await got("https://hop.example.com/name"),
    await got("https://rebound.example.com/x"), await got("https://lan.example.com/x"), await got("https://unknown.example.com/x"), await got("file:///etc/hosts"), await got("https://hop.example.com/loop")]
  check("this machine, its network, a name for one of them, by address or by redirect: refused before anything inside is asked",
    inside.every((r) => r.startsWith("refused: ")) && asked.every((a) => a.startsWith("manual https://files.example.com/") || a.startsWith("manual https://hop.example.com/")), [inside, asked])
  const { insideForOutside } = await import("../../../electron/browser/outsidefetch.ts")
  const insideOf = (urls: string[]) => Promise.all(urls.map((u) => insideForOutside(u, guard)))
  const stopped = await insideOf(["ws://192.168.1.1/socket", "wss://localhost:8793/api/events", "https://rebound.example.com/pixel.png", "http://100.101.2.3:8793/api/file", "https://unknown.example.com/x.js"])
  const through = await insideOf(["https://files.example.com/a.png", "wss://files.example.com/live", "data:image/png;base64,AA", "blob:https://files.example.com/1"])
  const hook = (await import("node:fs")).readFileSync(new URL("../../../electron/browser/agent.ts", import.meta.url), "utf8")
  check("an outside agent's page: its scripts, pictures and sockets reach nothing inside either (every kind of request is asked about, not only frames)",
    stopped.every(Boolean) && !through.some(Boolean) && /insideForOutside\(d\.url, guard\)[^\n]*\n\}\)\n/.test(hook), [stopped, through])
})

await section("act as meant", async () => {
  const { controlsIn, meant, redrawn } = await import("../../../electron/browser/actmeant.ts")
  const m = (a: Record<string, string>) => JSON.stringify(Object.fromEntries(Object.entries(meant({ action: "", ...a })).filter(([, v]) => v !== undefined)))
  check("act as meant: `press Enter` puts the key in its ref: it's the key", m({ action: "press", ref: "Enter" }) === '{"action":"press","key":"Enter"}')
  check("act as meant: the CLI's `type e5 hello` (the rest joined into ref) is a ref and its value, `press e5 Tab` its key",
    m({ action: "type", ref: "e5 hello there" }) === '{"action":"type","ref":"e5","value":"hello there"}' && m({ action: "press", ref: "e5 Tab" }) === '{"action":"press","ref":"e5","key":"Tab"}')
  check("act as meant: a name as the ref (`click Save settings`) is the control's name; a value's text without a control is the value",
    m({ action: "click", ref: "Save settings" }) === '{"action":"click","name":"Save settings"}' && m({ action: "type", ref: "alice@example.com" }) === '{"action":"type","value":"alice@example.com"}'
    && m({ action: "fill", ref: "Email", value: "a@b.c" }) === '{"action":"fill","value":"a@b.c","name":"Email"}')
  check("act as meant: a ref as a snapshot shows it, and one already right, as they are",
    m({ action: "click", ref: "[ref=e12]" }) === '{"action":"click","ref":"e12"}' && m({ action: "click", ref: "E7" }) === '{"action":"click","ref":"e7"}'
    && m({ action: "fill", ref: "e3", value: "x" }) === '{"action":"fill","ref":"e3","value":"x"}' && m({ action: "scroll", ref: "down" }) === '{"action":"scroll","direction":"down"}')
  const lines = ['- button "Refresh" [ref=e2]', '- listitem: button "Archive Harbor permit" [ref=e9]', '  - link "Next" [ref=e4] | link "Previous" [ref=e5]']
  check("act as meant: a snapshot's controls, those on a line's list too", JSON.stringify(controlsIn(lines).map((c) => c.ref)) === '["e2","e9","e4","e5"]', controlsIn(lines))
  const now = controlsIn(['- button "Archive Harbor permit" [ref=e21]', '- button "Archive Lantern order" [ref=e22]', '- button "Done" [ref=e30]', '- button "Done" [ref=e31]'])
  check("act as meant: a ref drawn again is the one control with its role and name, never a guess among several",
    redrawn({ role: "button", name: "Archive Harbor permit" }, now, "e9")?.ref === "e21" && redrawn({ role: "button", name: "Done" }, now, "e3") === null
    && redrawn({ role: "link", name: "Archive Harbor permit" }, now, "e9") === null && redrawn(undefined, now, "e9") === null)
})

await section("evaluate", async () => {
  const { AS_JSON, thrown } = await import("../../../electron/browser/evaluate.ts")
  const inPage = new Function(`"use strict"; return (${AS_JSON})`)()
  const asJson = inPage.call.bind(inPage)
  const cyclic = { a: 1, self: {} }
  cyclic.self = cyclic
  check("evaluate: what JSON can't say comes back as text (a Map, a Set, a bigint, undefined, a date, a cycle, a function)",
    asJson({ m: new Map([["a", 1]]), s: new Set([1, 2]), n: 2n, u: undefined, d: new Date(0), c: cyclic, f: function go() {}, inf: Infinity })
      === '{"m":{"a":1},"s":[1,2],"n":"2","u":null,"d":"1970-01-01T00:00:00.000Z","c":{"a":1,"self":"[circular]"},"f":"[function go]","inf":"Infinity"}')
  check("evaluate: plain values as JSON says them", asJson([1, "a", null, true]) === '[1,"a",null,true]' && asJson({ a: { b: [1] } }) === '{"a":{"b":[1]}}')
  check("evaluate: a throw says it's the expression's own, without its stack",
    thrown("Uncaught", "SyntaxError: Unexpected token '<', \"<body clas\"... is not valid JSON\n    at JSON.parse (<anonymous>)\n    at <anonymous>:1:20")
      === "the expression threw SyntaxError: Unexpected token '<', \"<body clas\"... is not valid JSON")
})
