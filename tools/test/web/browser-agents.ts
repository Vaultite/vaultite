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

// ---------- Browser: Google's sign-in sees Firefox (electron/browser/googleagent.ts) ----------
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
