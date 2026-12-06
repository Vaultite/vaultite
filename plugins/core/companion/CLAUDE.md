# Notes for `plugins/core/companion/`

## One UI model
A thing on screen is one shape everywhere (`core/desktop/uimodel.ts`): role (ARIA's words), name, state (expanded, selected,
checked, disabled, focused, value), actions and the labelled things it's in, nearest first. Vaultite's window reads it
from its ARIA (`uidom.ts`: `domTree`, `domThings`, `resolveDom`, `domView`), other apps from Accessibility (the helper's
`near` in electron/screen.swift; `axThings` in electron/helper.ts, the `things` request, `takeovers().things()`). A
target resolves to the part that acts (`resolve`, `actingPart`); a condition is checked once against a View (`check`;
`parseCondition`, `conditionText`); `checkNow(ctx, name, condition)` (inpanes.ts) checks one where an agent's last ask
was, what `companion check` runs. A control the app's UI gives no role, state or name is fixed there, in its ARIA (the
kit's components first), never with a case here.

## Its backend's parts
`plugin.ts` imports the last of its parts, and each part imports the one before it first, so they run in one order
(self.ts, settings.ts, state.ts ... people.ts, moods.ts) and its ops, hooks and services register in it. A new part joins that chain.

## Its cursor's state
Never set: `stateOf` (state.ts) works it out from what each agent is doing, kept where it's known (handed, asking, `life`,
`atWork`, the lane's turn, an act's `writingAt`). Something new for the cursor to show is a new fact there, not a write.

## Its log
One log, only ever appended to (`talklog.ts`: a file a day under the plugin's local dir, entries in `talkentry.ts`, their
ids deduping). The moments and actions day logs stay the detail; `talkwriter.ts` turns them into entries as they're
logged, so a reader calls `written()` first. An answer grows by entries (a delta each, `withdrawn` taking back the ones
before), a summary is an entry beside what it sums up, and what's drawn folds them (`talkfold.ts`, the client's too).
A session's lines come through the service `sessions:seen` (`talksessions.ts`): a source says where a session stands,
`linesUp` decides whether that's a line. A session's own worker (`parent`) and the companion's own sessions get none.
Machines serving the vault share it (`talkshare.ts`): each keeps the whole log, and the store's arrivals journal (a line
an entry, in the order it came; its index holds every id, so one is kept once whatever day it lands on) is what it sends
from. Per peer it keeps "sent up to" and "got up to", moved only by the peer's answer, so what was made while one was
away, or sent with no answer back, goes again. A day's file is named by its UTC day; every day a reader gives is local.
The app draws it as one log (`log/`): `stream.ts` folds entries into what's drawn (turns, the session cards where they
started, later lines, the needs-you card at the live end), the panel, the page and the phone the same renderer by
`data-fit`. A needs-you card answers through the notch's path (`companion.presence-answer`) or a job's choices
(`companion.job-answer`), never one of its own.
