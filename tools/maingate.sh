#!/bin/sh
# What `from`..`to` must pass to reach main (pre-push, tools/land.sh): tsc, check, the launch budget (the web app's too
# when the change reaches it: maingate_budget.ts) and an OS-sensitive change's try, seconds; it says whether main's CI
# is red, never blocking. Only the try skips, VAULTITE_TRY=skip.
[ -d node_modules ] || exit 0
said=$(mktemp) || exit 1
node tools/mainci.ts --notice >"$said" 2>/dev/null &
# (tries nobody came back to are ended apart, never waited for here)
( node tools/try.ts --sweep >/dev/null 2>&1 & )
notice() { wait; cat "$said" >&2; rm -f "$said"; }
fail() { [ -n "$1" ] && echo "$1" >&2; notice; exit 1; }
npx tsc -b && npm run -s check >/dev/null || fail "main's gate: main must pass tsc and npm run check (see above)"
node tools/maingate_budget.ts "$from" "$to" || fail "main's gate: over the launch budget (tools/perf/startup.json, above): load the new code lazily; a limit is raised only by a commit of its own, saying what the growth buys"
[ "$VAULTITE_TRY" = skip ] || node tools/try.ts --check "$from" "$to" || fail
notice
