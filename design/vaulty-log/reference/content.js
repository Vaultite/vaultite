// Made-up days for the mocks (Alice Park, Lighthouse). Each entry is one of the spec's kinds: day, turn (ask, did,
// reply, and the session it started), card, group, later.
(() => {
  const code = (s) => `<code>${s}</code>`

  const morning = [
    { k: "turn", ask: { text: "Draft the pricing page copy from Alice's notes", time: "8:51 AM" },
      reply: "On it in a session.",
      card: { state: "done", title: "Draft the pricing page copy", where: "Cloud", r2: "Cloud · Draft in Pricing page copy", elapsed: "14 min" } },
    { k: "turn", ask: { text: "What's on my plate for the Lighthouse launch today?", voice: "0:06", time: "9:02 AM" },
      reply: "The pricing copy is due at noon, Alice Park is waiting on your onboarding review, and the export crash still has no owner." },
    { k: "later", state: "done", title: "Draft the pricing page copy", text: "finished · 14 min" },
    { k: "turn", ask: { text: "@Vaulty make this paragraph shorter", note: "Lighthouse launch, line 14", time: "9:12 AM" },
      did: { icon: "pencil", text: "Edited Lighthouse launch · 3 lines" },
      reply: "Cut it from five sentences to two. The dates stayed." },
    { k: "turn", ask: { text: "what did alice want changed in onboarding", via: "Telegram", time: "9:20 AM" },
      reply: "The empty states rewritten, and step two merged into step one. Her notes are in <a>Onboarding review</a>." },
  ]
  const late = [
    { k: "turn", ask: { text: "Fix the export crash and open a PR", time: "9:31 AM" },
      reply: "Sent it to a cloud session.",
      card: { state: "working", title: "Fix the export crash", r2: `Cloud · Running the export tests`, elapsed: "11 min" } },
  ]
  // Started by hand, and asking right away: nothing came between, so the card itself asks (no later line).
  const needs = { k: "card", state: "needs", title: "Rename the beta flag", q: `Run ${code("git push origin rename-beta-flag")}?`, answer: ["Approve", "Decline"], elapsed: "3 min",
    by: "This Mac · started by you" }

  window.BUSY = [
    { k: "turn", ask: { text: "Push the Lighthouse dates to the team calendar", time: "Yesterday" }, reply: "Done: Dec 10 for the launch, Dec 8 for the freeze." },
    { k: "day", label: "Today" }, ...morning, ...late, needs]

  window.QUIET = [
    { k: "day", label: "Yesterday" },
    { k: "turn", ask: { text: "Remind me to send Alice the launch dates tomorrow", voice: "0:04", time: "6:12 PM" },
      did: { icon: "check", text: "Added a task to Today · due Dec 5" },
      reply: "Done, it's on tomorrow's list." },
    { k: "turn", ask: { text: "Thanks, that's all for today", voice: "0:02", time: "6:13 PM" }, reply: "Have a good evening." },
    { k: "day", label: "Today" },
    { k: "turn", ask: { text: "Good morning. Anything I should know before standup?", voice: "0:05", time: "8:40 AM" },
      reply: "The launch dates for Alice are on your list. Nothing else came in overnight." },
    { k: "card", state: "done", title: "Weekly backup check", r2: "Mini PC · started by you", elapsed: "2 min" },
  ]

  // The page: the same stream across two days, with a long-gap time and a group of sessions started together.
  window.PAGE = [
    { k: "day", label: "Yesterday" },
    { k: "turn", ask: { text: "Summarize what changed in the Lighthouse plan this week", time: "4:02 PM" },
      did: { icon: "file-text", text: "Read Lighthouse launch and 4 linked notes" },
      reply: "<p>The launch moved from Dec 8 to Dec 10, the pricing page got its own owner (you), and Alice Park took the onboarding review. Two open questions are still unanswered in the plan: who signs off the press note, and whether the beta flag goes away on launch day.</p>" },
    { k: "turn", ask: { text: "Split the onboarding review and the press note into two sessions", time: "4:06 PM" },
      reply: "Started both.",
      group: { sessions: [
        { state: "done", title: "Onboarding review notes", r2: "Cloud", elapsed: "22 min" },
        { state: "failed", title: "Press note first draft", r2: "Cloud", elapsed: "4 min" },
      ] } },
    { k: "turn", ask: { text: "Who usually signs off press notes?", voice: "0:03", time: "4:15 PM" },
      reply: "Alice Park did the last two. The Lighthouse plan doesn't name anyone yet." },
    { k: "later", state: "failed", title: "Press note first draft", text: "failed · couldn't reach the press folder" },
    { k: "later", state: "done", title: "Onboarding review notes", text: "finished · 22 min" },
    { k: "day", label: "Today" },
    ...morning,
    { k: "day", gap: true, label: "11:48 AM" },
    { k: "turn", ask: { text: "Fix the export crash and open a PR", time: "11:48 AM" },
      reply: "Sent it to a cloud session. I'll tell you when it needs you.",
      card: { state: "review", title: "Fix the export crash", r2: "Cloud · PR #482 ready for review", elapsed: "26 min" } },
    { k: "later", state: "review", title: "Fix the export crash", text: "is ready for review · PR #482" },
  ]

  window.PHONE = [
    { k: "day", label: "Today" },
    morning[0], morning[1], morning[2], morning[3],
    { k: "turn", ask: { text: "Fix the export crash and open a PR", time: "9:31 AM" }, reply: "Sent it to a cloud session.",
      card: { state: "working", title: "Fix the export crash", r2: "Cloud · Running the export tests", elapsed: "11 min" } },
  ]

  window.NOTE = `
    <h1>Lighthouse launch</h1>
    <div class="props"><span>project</span><span>Due Dec 10</span><span>Alice Park, you</span></div>
    <p>Lighthouse is the new way to share a vault's pages with people outside it: a link, a password if you want one, and comments that come back into the note.</p>
    <h2>Status</h2>
    <p class="flash">Launch moved to Dec 10. Pricing copy and the onboarding review are the last two blockers.</p>
    <h2>This week</h2>
    <ul>
      <li class="task"><span class="box on"></span><span class="done">Pick the launch date with Alice</span></li>
      <li class="task"><span class="box"></span><span>Pricing page copy, due today at noon</span></li>
      <li class="task"><span class="box"></span><span>Review the onboarding flow (<span class="wl">Onboarding review</span>)</span></li>
      <li class="task"><span class="box"></span><span>Find an owner for the export crash</span></li>
    </ul>
    <h2>Open questions</h2>
    <p>Who signs off the press note? Does the beta flag go away on launch day, or a week after?</p>
    <h2>Launch day</h2>
    <ul><li>Checklist: flags, docs, the changelog, a post</li><li>Watch the export path for an hour after</li></ul>`

  // The app around the panel: a note in a pane card, the right sidebar, the status bar's chip in the card's corner.
  window.frame = (o = {}) => `
    <div class="window">
      <section class="pane">
        <div class="titlerow"><span class="lights"><i></i><i></i><i></i></span><span class="tbtn">${I("chevron-left")}</span><span class="tbtn">${I("chevron-right")}</span>
          <span class="crumb">Projects / <b>Lighthouse launch</b></span><span class="tbtn">${I("search")}</span><span class="tbtn">${I("ellipsis")}</span></div>
        <div class="note"><div class="in">${window.NOTE}</div></div>
        <div class="status"><canvas data-vaulty="${o.mood || "awake"}" data-cell="0.5"></canvas><span>${o.statusWord || "Vaulty"}</span><span class="sep"></span><span>412 words</span></div>
      </section>
      <aside class="sidebar">
        <div class="sb-top"><span class="tbtn on">${I("messages-square")}</span><span class="tbtn">${I("list")}</span><span class="tbtn">${I("calendar")}</span><span class="tbtn">${I("inbox")}</span><span class="sp"></span><span class="tbtn">${I("panel-right")}</span></div>
        <div class="sb-body" id="panel"></div>
      </aside>
    </div>`
})()
