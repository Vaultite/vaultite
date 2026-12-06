# Claude's design: a streamed update costs only what changed

Profile at 4,000 entries (per update, of 7.2 ms script): React reconciling and committing every turn (~4 ms),
`layout` regrouping all entries (0.61), `previewUrlFrom` running its URL regex over every entry (0.42), `TurnView`
bodies (0.39), useFollow's read of scrollHeight (0.47, a forced layout that happens anyway), `changed()` per tool (0.15).

1. turns.ts: the grouping keeps what didn't change. A cache across calls (made once per chat view):
   - kids: each parent's array reused when its entries are the same objects.
   - askOf: one Ask per tool entry object (WeakMap), so an unchanged AskUserQuestion keeps its row.
   - groups: still split in one O(n) pass (pushes only); each turn reused when its user, its items and its tools'
     kids are the same objects as last time. A changed turn reuses its unchanged rows (a tools row whose tools are
     the same objects, a one row whose entry is).
   - Each turn carries its own tools' kids (`t.kids`), so a subagent's step re-renders only its turn.
2. Entries.tsx: `memo` on TurnView, ToolRow and EntryView; one EMPTY kids array. Unchanged turns bail out; in the
   live turn, unchanged rows bail out.
3. ChatTab.tsx: `pending` kept by its ids (same array while the asks don't change); Status finds the last running
   tool with a backward loop instead of copying and reversing all entries.
4. preview.ts: each entry's URLs remembered per entry object (WeakMap), so the head's preview button scans only new
   entries' text.
5. useChat: unchanged (copying 4,000 references is microseconds).

Expected: script per update a few tenths of a ms at 4,000, nearly flat. Not a pixel changes: same output objects'
contents (pinned by chat-turns), same components.
