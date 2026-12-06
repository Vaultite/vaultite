# The companion's log (design spec)

Replaces the right sidebar's Conversations panel (Talk) and the Companion page's conversation block. One history between the user and their companion, across days and channels, with every session in it. The log holds the story; a session holds the detail. Named after the companion (its Name setting, "Vaulty" by default).

## Mocks (`mocks/`, 2x; sources in `reference/`)
- `0-before-after-gruvbox-dark.png`: today's panel (box fit, as the user's panels-scroll sidebar draws it, reserved hover rows included) beside the log, same morning.
- `1-panel-busy-gruvbox-dark.png`, `1-panel-busy-light.png`: the panel on a busy day, in the app frame (pane cards, compact).
- `2-panel-quiet-gruvbox-dark.png`, `2-panel-empty-gruvbox-dark.png`: a quiet day (yesterday above, one scroll), the first run.
- `3-hover-states-gruvbox-dark.png`: hover, live and menu states.
- `4-page-gruvbox-dark.png`, `4-page-light.png` (filter menu open): the page, scrolled back across two days.
- `5-phone-gruvbox-dark.png`: phone at rest; a held bubble (meta and menu).
- `reference/`: `tokens.css` is the app's variables copied verbatim (index.css, themes/gruvbox.css); `log.css` and `log.js` are the one renderer (every value below is in them); `render.mjs` redraws the PNGs headless (`node design/vaulty-log/reference/render.mjs [name]`).

## Anatomy (panel)
- Heading: the panel's own `SidebarHeading` (h-5, 12px semibold muted), the face (Vaulty's 18×17 pixel gem, 1 cell = 1 CSS px, `image-rendering: pixelated`) before the name. The face is live: idle blink, eyes up while it thinks, happy on done, oops on a failure (the cursor tag's moods, `vaulty/Face.tsx`). Hover actions: Expand (`Maximize2`, opens the page) and the heading's ⋯.
- ⋯ menu: Usage and limits (opens `pages/Companion.md`), What it has in context (today's Brain button), Search the log (⌘F, opens the page with search focused), Export the log…, Companion settings.
- Stream: the only scroller, bottom-anchored (newest at the foot, as a chat). Earlier days load as you near the top: no "earlier turns" or "Earlier days" buttons. Foot fades 24px under the composer (`edge-fade-b`); top fades when scrolled.
- Composer: pinned at the foot, outside the scroller. Its bottom edge sits on the status bar chips' line (pane-gap × 2 = 12px from the window's foot in compact), so the two read as one floor.
- No identity anywhere else: no avatar, arrow or initial beside replies.

## Entry kinds and states
- Day label: "Today", "Yesterday", then "Thu, Dec 3" (`fmtLongDay`); centred, `--aside` 500 muted. The day in view pins at the top as a pill (sidebar fill, 0.5px border) while it scrolls (page mock). A gap of 2 h or more inside a day gets the same label with the time, weight 400 ("11:48 AM").
- Turn: what you said, what it did, what it said.
  - Ask: right-aligned bubble, max 85%, fill `foreground 7%`, radius `--bubble-r` on all corners (no tail), no border.
  - Where-line (at rest, above the bubble, right, tertiary): only when it wasn't said here. A note: `FileText` + "Lighthouse launch, line 14", a link to that line (underlines on hover; opens and `follow`s there). An outside channel: "via Telegram" (messaging bots, `vau` in a terminal: "via terminal", email). The desktop app, the phone app and the Talk key are "here": no where-line.
  - Did-line: one dim line between the ask and the reply (what it did happens first, as the Claude app shows tool use): kind icon 13px + "Edited Lighthouse launch · 3 lines" / "Pointed at Lighthouse launch, line 32" / "Read Lighthouse launch and 4 linked notes", `--meta` muted, one line, truncated. Several acts join with commas, the first kind's icon. Hover: foreground, `foreground 5%` fill, trailing chevron. Click: unfolds the acts (Timeline.tsx's `ActRow`s: each opens its place; edits and suggestions show `DiffBlock`), behind a 1px rule. "Pointed" alone counts as an act here (today's `did` hides it; the log keeps it, folded).
  - Thinking: the did-line slot shows "Thinking…" with the `shimmer` utility, the face looks up. No reply yet and no act: nothing else.
  - Reply: plain text, left, full width, `--text`, Markdown (`<Markdown>`), `select-text`. Paragraph gap 6px. No reply and no act after 2 min: "Silence" muted (today's word).
  - A turn with only acts (no words): the did-line alone, in `--meta` muted.
  - Live voice: while the Talk key is held, the ask appears as a bubble in muted text with interim words; the composer's mic turns red.
  - Reactions (you edited, accepted, dismissed: today's `Reaction`): a did-line-style line on the right, no bubble ("You edited Lighthouse launch +3 −1"), unfolding to the diff.
  - Drawings (`Drawn.tsx` chips) stay under the reply.
- Session card (where it started; under the reply when the companion handed it off, on its own when started by hand):
  - Row 1: state icon (`--icon`) + title (`--title` 500, truncated) + elapsed right (`--meta` tertiary, tabular).
  - Row 2 (indented to the title): where it runs, then its latest step while working, its result when done: "Cloud · Running the export tests", "Cloud · PR #482 ready for review". Started by hand: "This Mac · started by you".
  - States (today's `STATES`, one change): working is a spinner (2px ring, quarter arc in `--blue`) instead of a pulsing dot; waiting `Clock`, starting `CircleDashed`, needs you `CirclePause` orange, ready for review `CircleCheck` purple, done `CircleCheck` green, failed `CircleAlert` red, stopped `CircleStop` muted. The card updates in place.
  - Look: `--card` fill, 0.5px edge (`--card-edge` in dark), `--card-lift`, `rounded-card`, padding 8×10 (spacing 2 × 2.5). Hover: fill `foreground 3.5%` over card, `ArrowUpRight` after the elapsed. Click opens the session (`companion.job-open`); right-click: Open in new tab / to the right / below (today's `jobMenu`).
  - Needs you: fill `orange 8%` over card, edge `orange 38%`. Its question in `--text` foreground under row 2, then the answer: kit `Button` small, primary first (Approve), secondary (Decline), quiet Reply on the right (turns the row into a one-line field, Enter sends, Esc cancels). A question with choices shows its choices as the buttons. Answered: the card folds back to two rows; "You approved" joins row 2.
- Later line (the session needed you or ended, here in time): state icon + title (500 foreground) + "finished · 14 min" / "failed · couldn't reach the press folder" / "is ready for review · PR #482", `--meta` muted, 22px min, no card. Click opens the session; hover lights the row and shows "↑ Where it started", which scrolls to the card and rings it (`--ring` 70%, 1.2 s).
  - Only when something came between. A card still last in the stream just updates; a session that asks right after starting is one card that asks (busy mock: Rename the beta flag).
  - Needs you later: the later entry is the needs-you card itself (question and answer at the live end, where you are); the card above only changes state. Answered, it folds to a later line.

## Keeping sessions quiet
- Group: sessions started one after another with nothing between are one card, a 30px row each (icon, title, where in tertiary, elapsed), 0.5px rules between (page mock: two started together). No row 2 in a group; a needs-you row expands out of the group.
- Consecutive later lines stack 2px apart as one block; four or more fold to one line: "4 sessions finished" (click unfolds).
- Hand-started sessions that never needed you and ended under 1 min (a terminal opened and closed) don't enter the log. The page's Sessions filter still lists them.
- The page's filter "What you said" hides cards and later lines; "Sessions" shows only them (each with its day).

## Spacing and type (tokens; compact density; spacing units follow density)
| | Panel | Page | Phone |
| --- | --- | --- | --- |
| Inset (stream, composer) | spacing 2 (8px) | spacing 6, column max 44rem | 16px |
| Text (ask, reply, question) | 13/19 | 15/22 | 17/24 |
| Meta (did, card row 2, later) | 12/16 | 13/18 | 15/20 |
| Aside (where, hover meta, day) | 11.5/15 | 12/16 | 13/18 |
| Card title / state icon | 13 / 14px | 14 / 15px | 16 / 17px |
| Bubble radius, padding | 14px, 6×11 | 18px, 8×14 | 20px, 9×14 |
| Between entries | spacing 5 (20px) | spacing 7 | 26px |
| Ask → did / reply | spacing 2 | spacing 2.5 | 10px |
| Did → reply | spacing 1 | spacing 1 | 4px |
| Day label: above / below | spacing 7 / 3 | same | same |
| Composer | min h spacing 9, `rounded-card`, card fill, 0.5px edge; buttons spacing 7 | min h spacing 11, radius 14px, soft shadow | 44px, radius 22px, 40px buttons |
- Colours: tokens only (`--foreground`, `--muted-foreground`, `.text-tertiary`, `--card`, `--border`, named colours via `color-mix`); state tints as icons, never as coloured words.
- Fonts: `--font-sans`; code `--font-code` 0.9em with an 8% foreground chip.

## Hover, touch, keyboard
- Hovering a turn shows its meta in the gap above the ask, absolutely placed so nothing moves (today's reserved 15px rows are what made the spacing loose): mic + duration for a voice ask, the device when not this one ("iPhone"), the time. With a where-line, the time joins it instead ("via Telegram · 9:20 AM"). Fade `--motion-fast`.
- Replies show nothing on hover. Right-click a turn: Copy, Details (today's press timing, audio, screenshot: Page.tsx `Details`, inline under the turn), Open where it was said.
- Touch: hold a turn = its meta and its menu (the bubble lifts over a shade; `watchHolds`). A card's actions are a swipe (`SwipeRow`): Open, Stop.
- Keyboard: the log is a keyboard list (`core/keylist.ts`, `data-keyrow`): ↑/↓ move between entries, Enter opens (a card's session, a did-line's acts, a where-line's note), Esc back to the composer. In the composer: Enter sends, Shift+Enter newline, ↑ on empty selects the last entry. Page: ⌘F focuses search. The Talk key works from anywhere, as today. All are commands (`core/commands.ts`).
- Steadiness: new entries don't move what you're reading when scrolled up (`core/anchor.ts`); a "↓ Latest" pill (popover fill, 24px) sits over the stream's foot instead. At the foot, the stream follows new entries.

## Panel, page, phone
- One component, `<Log fit="panel" | "page" | "phone">`, one entry renderer; only the tokens above change. It replaces Conversations.tsx's `Talk`, Page.tsx's `ConversationBlock`, `Turn`, `CompactTurn`, `Job`, `JobRow`, and Earlier.tsx.
- Panel: the recent end beside your work; heading actions on hover; search goes to the page.
- Page (a tab, `view: companion-log`; Expand opens it): header row in the column: face + name 15px semibold, search field (220px, h-7, `rounded-control`, `foreground 6%`, "Search the log", ⌘F), the filter as a quiet text button "Everything ⌄" opening `menuBelow` (Everything, What you said, Sessions: a check on the current), ⋯. No chips. Search filters the stream to matching entries (day labels kept), matches marked `yellow 32%`; Esc clears.
- Phone: its own page (back, centred face + name 17px, search and ⋯ as 44px buttons); filter in ⋯; composer above the keyboard (`useGiveKeys` for its keys); 44px targets.
- Companion page (`pages/Companion.md`): keeps usage and limits only (`block-companion-usage`, `block-agent-limits`); `block-companion-conversation` goes.

## What each old view showed, and where it goes
- Conversations Talk: bubble + reply + did aside, job rows, "N earlier turns", the vault an ask came from ("In Work") → turns, cards, one scroll; the vault joins the where-line ("In Work · Lighthouse launch, line 14") when not this vault.
- Page.tsx `Turn`: first-word time, Details (press steps, cost, audio, screen) → right-click Details. Day arrows → scroll and search.
- Timeline.tsx (the companion session's own view): acts grouped by note, diffs, reads, pointed, comments with status, session rows, permission asks → the did-line's unfolded acts (same rows, `DiffBlock`), cards, needs-you cards. The view stays as the companion session's detail, opened by ⋯ → What it has in context (`showContext`, as today's Brain button does).

## Removed
- The Talk | Comments switch (comments get their own panel, another job). The "Today" row and its Brain and Maximize buttons (now ⋯ and the heading). "N earlier turns" and "Earlier days". Reserved hover rows. The pill-shaped `JobRow` with a coloured state word. The page's day arrows. The model picker (none: the companion decides when to answer and when to hand off).

## Where I departed from the brief, and why
- Did-line above the reply, not below: what it did came first; reading order then matches time (the Claude app's tool lines, T3 Code's work log).
- Hover meta above the bubble, not beside or below: beside, a 85% bubble leaves ~45px, too little for "0:06 · 9:02 AM"; below would reserve a row (today's loose spacing). The gap above is already there.
- A needs-you prompt lives at the live end, not at the card where it started: the card may be far up; the thing to act on belongs where you are. The card above only changes state.
- Heading stays the standard SidebarHeading size (12px muted) with the face, rather than a bigger title: every panel's heading matches, and the colourful face carries the identity.
- Tiny hand-started sessions stay out of the stream (under 1 min, never needed you): otherwise a day of terminals drowns the talk.

## Open points
- Data: the log needs one source across days: a `companion.log` op paging by cursor (`before`, `limit`) returning turns and session events, instead of `companion.conversation` per day plus Earlier.tsx's 14-day probe.
- Sessions started by hand (chats, terminals, cloud) aren't in `companion.conversation` today (only the companion's jobs): they need start / needs-you / end events from where they run (agents, terminals, `jobs`).
- Long-gap label threshold (2 h) and the 1-min rule for tiny sessions: tune with real days.
- Export format (Markdown per day?) and whether the log is ever written to the vault (it shouldn't be by default).
- Answering a needs-you card from the phone's notification: same actions, decided elsewhere.
- Light mode's needs-you wash at 8% orange is faint on white cards in some schemes; check catppuccin and paper.
