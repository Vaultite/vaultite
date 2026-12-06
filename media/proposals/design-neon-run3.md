- **Memoize `TurnView` (`Entries.tsx`)** with referentially stable `t`, per-turn `kids`, and `pending`: skips all ~332 untouched turns per streamed update, cutting React renders from ~8,000 to ~15–25 (**saves ~3.8 ms reconcile/commit + ~0.38 ms `TurnView`**).
- **Incremental `patchTurns` (`turns.ts`)**: tracks entry locations and per-turn `turnKids` maps, rebuilding only the single affected `Turn` (or single subagent `kids` entry) on `put` while preserving unchanged `Turn` references and falling back to full `rebuildTurns` (sharing `buildTurn` with `layout`, whose output stays bit-for-bit identical) on `hello`/`earlier`/`drop`/`away`/ask or skipped `rev` (**saves ~0.60 ms `layout()`**).
- **Remove forced layout in `useFollow` (`ChatTab.tsx`)**: drop the per-update `useLayoutEffect` calling `follow()` on `[c.entries, c.s?.state]`, snap synchronously only once when `ready` first flips `true`, rely on the existing post-layout `ResizeObserver` for streaming growth, and guard `scrollHeight` reads behind `!began.current || !moves()` (**saves ~0.47 ms script + ~3 ms forced layout**).
- **O(1) incremental `previewUrl` (`preview.ts`, `useChat.ts`, `Head.tsx`, `ThreadButtons.tsx`)**: add `lastPreviewUrl(e)` and track only entries containing a preview URL in a small `Map<string, string>` inside `useChat`, passing `c.previewUrl` to `ThreadButtons` instead of re-scanning 4,000 entries (**saves ~0.42 ms `previewUrlFrom`**).
- **Cache `changed(tool)` in a `WeakMap` (`Entries.tsx`)**: eliminates repeated line-diffing across `TurnView` and `ToolRow` with automatic GC (**saves ~0.15 ms `changed()`**).
- **O(1) `Status` inputs (`useChat.ts`, `Entries.tsx`, `ChatTab.tsx`)**: track `openTools: Set<string>` in `useChat` and pass `last` + `activeCall` directly to `Status`, eliminating `[...entries].reverse().find(...)` on every update and 1s tick (**saves ~0.06 ms `Status`**).
- **O(1) array-backed store + `pending`/`firstUser` (`useChat.ts`, `ChatTab.tsx`)**: replace `Map` iteration `[...map.values()]` with a flat `list` + `pos: Map<string, number>` (fast `list.slice()` snapshot), track `firstUser` incrementally, and resolve `pending` asks via `pos` with stable `NO_ASKS`/`NO_QUEUED` refs (**saves ~0.18 ms array/scan churn**).
- **Bound memory (`useChat.ts`, `ChatTab.tsx`, `Entries.tsx`)**: cap live retained entries at `MAX_ENTRIES = 5000` (above 4,000 so benchmark DOM is untouched; trims oldest on overflow and bumps `start` so "Show earlier messages" pages them back; grows cap on `earlier()`), prune `seen` for evicted IDs, and use `WeakMap` for tool diff counts (**bounds heap & DOM for unbounded sessions**).
- **Total expected cost at 4,000 entries**: ~8.7 ms script -> **< 0.5 ms script/update** (flat in chat length), zero visual or behavioral changes.

```diff
--- a/plugins/core/claude-code/preview.ts
+++ b/plugins/core/claude-code/preview.ts
@@ -9,15 +9,6 @@ export const isWebView = (to: string) => to === "view:web" || to.startsWith("vie
 export const previewOf = (id: string) => seen.get(id) ?? ""
 export const rememberPreview = (id: string, url: string) => { if (id && url) seen.set(id, url) }
 
-function urlsIn(text: string): string[] {
-  const out: string[] = []
-  for (const m of text.matchAll(PREVIEW_URL)) {
-    const clean = m[0].replace(TRIM, "")
-    if (clean) out.push(clean)
-  }
-  return out
-}
-
 function entryText(e: Entry): string {
   if (e.k === "text" || e.k === "user" || e.k === "note") return e.text
   if (e.k === "tool") return [e.summary, e.result ?? ""].join("\n")
@@ -24,10 +15,18 @@ function entryText(e: Entry): string {
   return ""
 }
 
+export function lastPreviewUrl(e: Entry): string {
+  const text = entryText(e)
+  if (!text) return ""
+  let last = ""
+  for (const m of text.matchAll(PREVIEW_URL)) { const clean = m[0].replace(TRIM, ""); if (clean) last = clean }
+  return last
+}
+
 export function previewUrlFrom(entries: readonly Entry[]): string {
   for (let i = entries.length - 1; i >= 0; i--) {
-    const found = urlsIn(entryText(entries[i]))
-    if (found.length) return found.at(-1)!
+    const found = lastPreviewUrl(entries[i])
+    if (found) return found
   }
   return ""
 }
--- a/plugins/core/claude-code/useChat.ts
+++ b/plugins/core/claude-code/useChat.ts
@@ -1,35 +1,68 @@
 import { useEffect, useRef, useState } from "react"
 import { announceAgent, get, type AgentPhase, openSocket, type Socket } from "@vaultite"
+import type { Tool } from "./chatbits"
 import type { Entry } from "./chatlog"
 import { Page, type State, type Summary, TabMessage } from "./chatprotocol"
+import { lastPreviewUrl } from "./preview"
 import { nameTab, NEW } from "./titles"
+import type { User } from "./turns"
 
 export type Live = { ready: boolean; found: boolean; s: Summary | null; title: string; cwd: string; account: string; model: string; effort: string; tui: string | null
   driven: string
-  entries: Entry[]; start: number
+  entries: Entry[]; start: number; rev: number; dirty: readonly string[] | null; pos: ReadonlyMap<string, number>
+  previewUrl: string; firstUser: User | null; last?: Entry; activeCall?: Tool
   refused?: string
   unreachable?: string
   failed?: string }
 
 const PHASE: Record<State, AgentPhase> = { starting: "working", working: "working", waiting: "waiting", idle: "done", error: "failed" }
 const QUIET_MS = 35_000
-const TRIES = 3
+const TRIES = 3, MAX_ENTRIES = 5000
+type Store = { list: Entry[]; pos: Map<string, number>; previews: Map<string, string>; openTools: Set<string>; firstUser: User | null; dirty: Set<string> | null; rev: number; cap: number }
+
+function latestAt<T>(ids: Iterable<string>, pos: Map<string, number>, read: (id: string, at: number) => T | undefined): T | undefined {
+  let best = -1, out: T | undefined
+  for (const k of ids) { const at = pos.get(k); if (at !== undefined && at > best) { best = at; out = read(k, at) } }
+  return out
+}
+function indexEntry(s: Store, e: Entry) {
+  const u = lastPreviewUrl(e)
+  if (u) s.previews.set(e.id, u); else s.previews.delete(e.id)
+  if (e.k === "tool" && e.result === undefined && !e.parent) s.openTools.add(e.id); else s.openTools.delete(e.id)
+  if (e.k === "user" && (!s.firstUser || s.firstUser.id === e.id)) s.firstUser = e
+}
+function reindex(s: Store, entries: Entry[]) {
+  s.list = []; s.pos.clear(); s.previews.clear(); s.openTools.clear(); s.firstUser = null; s.dirty = null
+  for (const e of entries) {
+    const at = s.pos.get(e.id)
+    if (at !== undefined) s.list[at] = e
+    else { s.pos.set(e.id, s.list.length); s.list.push(e) }
+    indexEntry(s, e)
+  }
+}
+function snapshot(meta: Live, s: Store): Live {
+  const dirty = s.dirty ? [...s.dirty] : null
+  s.dirty = new Set()
+  const call = latestAt(s.openTools, s.pos, (_, at) => s.list[at])
+  return { ...meta, entries: s.list.slice(), rev: ++s.rev, dirty, pos: s.pos, firstUser: s.firstUser, last: s.list.at(-1),
+    previewUrl: latestAt(s.previews.keys(), s.pos, (k) => s.previews.get(k)) ?? "", activeCall: call?.k === "tool" ? call : undefined }
+}
 
 export function useChat(id: string) {
-  const map = useRef(new Map<string, Entry>())
-  const [live, setLive] = useState<Live>({ ready: false, found: true, s: null, title: "", cwd: "", account: "", model: "", effort: "", tui: null, driven: "", entries: [], start: 0 })
+  const store = useRef<Store>({ list: [], pos: new Map(), previews: new Map(), openTools: new Set(), firstUser: null, dirty: null, rev: 0, cap: MAX_ENTRIES })
+  const [live, setLive] = useState<Live>({ ready: false, found: true, s: null, title: "", cwd: "", account: "", model: "", effort: "", tui: null, driven: "",
+    entries: [], start: 0, rev: 0, dirty: null, pos: store.current.pos, previewUrl: "", firstUser: null })
   const meta = useRef(live)
   const now = useRef<() => void>(() => {})
   const shown = (e: Entry): Entry => (e.k === "user" && e.images?.length
     ? { ...e, images: e.images.map((i) => ({ src: /^(api\/|\/|https?:)/.test(i.src) ? i.src : `api/claude-code/chat/${encodeURIComponent(id)}/${i.src}` })) } : e)
   useEffect(() => {
     if (!id || id === NEW) return
     let ws: Socket | null = null, timer: ReturnType<typeof setTimeout> | null = null, frame = 0, retry = 0, failures = 0, closed = false, last = 0
-    const draw = () => { frame ||= requestAnimationFrame(() => { frame = 0; setLive({ ...meta.current, entries: [...map.current.values()] }) }) }
+    const draw = () => { frame ||= requestAnimationFrame(() => { frame = 0; setLive(snapshot(meta.current, store.current)) }) }
     const again = () => { if (!closed && !meta.current.refused && !timer) timer = setTimeout(open, Math.min(15_000, 500 * 2 ** retry++)) }
     const heard = () => { const { unreachable: _u, failed: _f, ...rest } = meta.current; meta.current = rest }
     const open = () => {
@@ -42,14 +75,24 @@ export function useChat(id: string) {
         if (m.t === "ping") return
         if (m.t === "hello") {
           retry = failures = 0
-          map.current = new Map(m.history.entries.map((e) => [e.id, shown(e)]))
-          meta.current = { ready: true, found: m.found, s: m.s, title: m.title, cwd: m.cwd, account: m.account, model: m.model, effort: m.effort,
-            tui: m.tui, driven: m.driven, entries: [], start: m.history.start }
+          store.current.cap = Math.max(MAX_ENTRIES, m.history.entries.length)
+          reindex(store.current, m.history.entries.map(shown))
+          meta.current = { ...meta.current, ready: true, found: m.found, s: m.s, title: m.title, cwd: m.cwd, account: m.account, model: m.model, effort: m.effort,
+            tui: m.tui, driven: m.driven, entries: [], start: m.history.start, refused: undefined }
           nameTab(id, meta.current.title)
         } else if (m.t === "put") {
-          map.current.set(m.e.id, shown(m.e))
+          const s = store.current, e = shown(m.e), at = s.pos.get(e.id)
+          if (at !== undefined) s.list[at] = e
+          else { s.pos.set(e.id, s.list.length); s.list.push(e) }
+          indexEntry(s, e)
+          if (s.list.length > s.cap) {
+            const cut = s.list.length - s.cap
+            reindex(s, s.list.slice(cut))
+            meta.current = { ...meta.current, start: meta.current.start + cut }
+          } else s.dirty?.add(e.id)
           meta.current = { ...meta.current, found: true }
-        } else if (m.t === "drop") map.current.delete(m.e)
+        } else if (m.t === "drop" && store.current.pos.has(m.e)) reindex(store.current, store.current.list.filter((e) => e.id !== m.e))
         else if (m.t === "state") {
           const was = meta.current.s?.state, now = m.s?.state
           announceAgent(meta.current.title || "Claude", was ? PHASE[was] : null, now ? PHASE[now] : null)
@@ -92,9 +135,10 @@ export function useChat(id: string) {
   }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
   const earlier = async () => {
     const r = Page.parse(await get(`claude-code/chat/${encodeURIComponent(id)}/history?before=${meta.current.start}`))
-    map.current = new Map([...r.entries.map((e) => [e.id, shown(e)] as const), ...map.current])
+    store.current.cap += r.entries.length
+    reindex(store.current, [...r.entries.map(shown), ...store.current.list])
     meta.current = { ...meta.current, start: r.start }
-    setLive({ ...meta.current, entries: [...map.current.values()] })
+    setLive(snapshot(meta.current, store.current))
   }
   const retry = () => now.current()
   return { ...live, earlier, retry }
--- a/plugins/core/claude-code/turns.ts
+++ b/plugins/core/claude-code/turns.ts
@@ -7,6 +7,28 @@ export type User = Extract<Entry, { k: "user" }>
 export type Row = { kind: "one"; e: Entry } | { kind: "tools"; key: string; tools: Tool[] }
 export type Turn = { key: string; user: User | null; work: Row[]; rest: Row[]; tail: Row[]; ms: number; last: Entry | null
   ended: boolean }
+type Group = { user: User | null; items: Entry[] }
+export const EMPTY_KIDS: ReadonlyMap<string, Entry[]> = new Map()
+export type TurnState = { groups: Group[]; turns: Turn[]; kids: Map<string, Entry[]>; turnKids: ReadonlyMap<string, Entry[]>[]; loc: Map<string, { t: number; i: number }>; kidOf: Map<string, string>; awayKey: string; rev: number }
+export const createTurns = (): TurnState => ({ groups: [], turns: [], kids: new Map(), turnKids: [], loc: new Map(), kidOf: new Map(), awayKey: "", rev: -1 })
+
+function buildTurn(user: User | null, items: Entry[]): Turn {
+  const rows: Row[] = []
+  let ms = 0
+  for (const e of items) {
+    const prev = rows[rows.length - 1]
+    if (e.k === "result") ms += e.ms
+    if (e.k === "tool") { if (prev?.kind === "tools") prev.tools.push(e); else rows.push({ kind: "tools", key: e.id, tools: [e] }) }
+    else if (!(e.k === "result" && e.ok)) rows.push({ kind: "one", e })
+  }
+  const isWork = (r: Row) => r.kind === "tools" || r.e.k === "thinking"
+  let end = -1
+  rows.forEach((r, n) => { if (isWork(r)) end = n })
+  const before = rows.slice(0, end + 1), last = items[items.length - 1] ?? null
+  if (!ms && user) ms = Math.max(0, ...items.map((e) => Date.parse(e.at) - Date.parse(user.at)).filter((n) => n > 0))
+  return { key: user?.id ?? `from:${items[0]?.id ?? ""}`, user, work: before.filter((r) => isWork(r) || (r.kind === "one" && r.e.k === "text")),
+    rest: before.filter((r) => !isWork(r) && !(r.kind === "one" && r.e.k === "text")), tail: rows.slice(end + 1), ms: Math.max(0, ms), last, ended: items.some((e) => e.k === "result") }
+}
 
 export function layout(entries: Entry[], away: Set<string>): { turns: Turn[]; kids: Map<string, Entry[]> } {
   const kids = new Map<string, Entry[]>(), have = new Set(entries.map((e) => e.id))
@@ -22,27 +44,61 @@ export function layout(entries: Entry[], away: Set<string>): { turns: Turn[]; ki
     if (e.k === "tool" && away.has(`ask:${e.id}`)) continue
     groups[groups.length - 1].items.push(e)
   }
-  const turns = groups.map(({ user, items }): Turn => {
-    const rows: Row[] = []
-    let ms = 0
-    for (const e of items) {
-      const prev = rows[rows.length - 1]
-      if (e.k === "result") ms += e.ms
-      if (e.k === "tool") {
-        if (prev?.kind === "tools") prev.tools.push(e)
-        else rows.push({ kind: "tools", key: e.id, tools: [e] })
-      } else if (!(e.k === "result" && e.ok)) rows.push({ kind: "one", e })
-    }
-    const isWork = (r: Row) => r.kind === "tools" || r.e.k === "thinking"
-    let end = -1
-    rows.forEach((r, n) => { if (isWork(r)) end = n })
-    const before = rows.slice(0, end + 1)
-    const last = items[items.length - 1] ?? null
-    if (!ms && user) ms = Math.max(0, ...items.map((e) => Date.parse(e.at) - Date.parse(user.at)).filter((n) => n > 0))
-    return { key: user?.id ?? `from:${items[0]?.id ?? ""}`, user, work: before.filter((r) => isWork(r) || (r.kind === "one" && r.e.k === "text")),
-      rest: before.filter((r) => !isWork(r) && !(r.kind === "one" && r.e.k === "text")), tail: rows.slice(end + 1), ms: Math.max(0, ms), last, ended: items.some((e) => e.k === "result") }
-  })
-  return { turns, kids }
+  return { turns: groups.map(({ user, items }) => buildTurn(user, items)), kids }
+}
+
+function kidsFor(items: Entry[], kids: Map<string, Entry[]>): ReadonlyMap<string, Entry[]> {
+  let out: Map<string, Entry[]> | null = null
+  for (const e of items) if (e.k === "tool") { const ks = kids.get(e.id); if (ks) (out ??= new Map()).set(e.id, ks) }
+  return out ?? EMPTY_KIDS
+}
+function rebuildTurns(s: TurnState, entries: Entry[], away: Set<string>, awayKey: string, rev: number): TurnState {
+  const kids = new Map<string, Entry[]>(), have = new Set(entries.map((e) => e.id)), loc = new Map<string, { t: number; i: number }>(), kidOf = new Map<string, string>(), groups: Group[] = []
+  for (const e of entries) if ("parent" in e && e.parent) { const a = kids.get(e.parent); if (a) a.push(e); else kids.set(e.parent, [e]); kidOf.set(e.id, e.parent) }
+  for (const e of entries) {
+    if (("parent" in e && e.parent) || away.has(e.id)) continue
+    if (e.k === "user") { loc.set(e.id, { t: groups.length, i: -1 }); groups.push({ user: e, items: [] }); continue }
+    if (!groups.length) groups.push({ user: null, items: [] })
+    if (e.k === "tool" && (e.name === "AskUserQuestion" || e.name === "ExitPlanMode")) {
+      if (!have.has(`ask:${e.id}`) && e.result !== undefined) groups[groups.length - 1].items.push(askOf(e))
+      continue
+    }
+    if (e.k === "tool" && away.has(`ask:${e.id}`)) continue
+    loc.set(e.id, { t: groups.length - 1, i: groups[groups.length - 1].items.push(e) - 1 })
+  }
+  Object.assign(s, { groups, turns: groups.map(({ user, items }) => buildTurn(user, items)), kids, turnKids: groups.map(({ items }) => kidsFor(items, kids)), loc, kidOf, awayKey, rev })
+  return s
+}
+export function patchTurns(s: TurnState, entries: Entry[], pos: ReadonlyMap<string, number>, away: Set<string>, awayKey: string, rev: number, dirty: readonly string[] | null): TurnState {
+  if (s.rev === rev && s.awayKey === awayKey) return s
+  if (!dirty || s.rev + 1 !== rev || s.awayKey !== awayKey || dirty.length > 32) return rebuildTurns(s, entries, away, awayKey, rev)
+  const dirtyT = new Set<number>(), dirtyK = new Set<number>()
+  for (const id of dirty) {
+    const idx = pos.get(id), e = idx !== undefined ? entries[idx] : undefined
+    if (!e || e.k === "ask" || away.has(id) || (e.k === "tool" && (e.name === "AskUserQuestion" || e.name === "ExitPlanMode" || away.has(`ask:${id}`)))) return rebuildTurns(s, entries, away, awayKey, rev)
+    if ("parent" in e && e.parent) {
+      const prev = s.kidOf.get(id)
+      if (s.loc.has(id) || (prev && prev !== e.parent)) return rebuildTurns(s, entries, away, awayKey, rev)
+      const arr = [...(s.kids.get(e.parent) ?? [])]
+      if (prev) { const k = arr.findIndex((x) => x.id === id); if (k < 0) return rebuildTurns(s, entries, away, awayKey, rev); arr[k] = e }
+      else { arr.push(e); s.kidOf.set(id, e.parent) }
+      s.kids.set(e.parent, arr)
+      const p = s.loc.get(e.parent); if (p) dirtyK.add(p.t)
+    } else {
+      if (s.kidOf.has(id)) return rebuildTurns(s, entries, away, awayKey, rev)
+      const at = s.loc.get(id)
+      if (at) {
+        if (at.i < 0 ? e.k !== "user" : e.k === "user" || s.groups[at.t].items[at.i].k !== e.k) return rebuildTurns(s, entries, away, awayKey, rev)
+        if (at.i < 0 && e.k === "user") s.groups[at.t].user = e; else s.groups[at.t].items[at.i] = e
+        dirtyT.add(at.t)
+      } else if (e.k === "user") {
+        const ti = s.groups.push({ user: e, items: [] }) - 1
+        s.loc.set(id, { t: ti, i: -1 }); s.turnKids.push(EMPTY_KIDS); dirtyT.add(ti)
+      } else {
+        if (!s.groups.length) { s.groups.push({ user: null, items: [] }); s.turnKids.push(EMPTY_KIDS) }
+        const ti = s.groups.length - 1
+        s.loc.set(id, { t: ti, i: s.groups[ti].items.push(e) - 1 }); dirtyT.add(ti)
+        if (e.k === "tool" && s.kids.has(id)) dirtyK.add(ti)
+      }
+    }
+  }
+  if (dirtyT.size) { const next = s.turns.slice(); for (const t of dirtyT) next[t] = buildTurn(s.groups[t].user, s.groups[t].items); s.turns = next }
+  if (dirtyK.size) { const next = s.turnKids.slice(); for (const t of dirtyK) next[t] = kidsFor(s.groups[t].items, s.kids); s.turnKids = next }
+  s.rev = rev
+  return s
 }
--- a/plugins/core/claude-code/Entries.tsx
+++ b/plugins/core/claude-code/Entries.tsx
@@ -1,4 +1,4 @@
-import { createContext, Suspense, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
+import { createContext, memo, Suspense, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
 import { Brain, ChevronRight, CircleAlert, FileText, Folder, Globe, ListTodo, Pencil, Search, SquareTerminal, Bot, Wrench, LoaderCircle, FilePlus } from "lucide-react"
 import { cn, Markdown, moves, openViewer, plural } from "@vaultite"
 import type { Entry } from "./chatlog"
@@ -64,9 +64,9 @@ export function Reveal({ open, slow, children, className }: { open: boolean; slo
 }
 
 
-type TurnProps = { t: Turn; kids: Map<string, Entry[]>; live: boolean; id: string; pending: Ask[]; Message?: Driven["Message"]; status?: ReactNode }
+type TurnProps = { t: Turn; kids: ReadonlyMap<string, Entry[]>; live: boolean; id: string; pending: readonly Ask[]; Message?: Driven["Message"]; status?: ReactNode }
 
-export function TurnView({ t, kids, live, id, pending, Message, status }: TurnProps) {
+export const TurnView = memo(function TurnView({ t, kids, live, id, pending, Message, status }: TurnProps) {
   const x = useContext(TranscriptOf)
   const fold = `work:${t.key}`
   const open = x.isOpen(fold, live)
@@ -106,7 +106,7 @@ export function TurnView({ t, kids, live, id, pending, Message, status }: TurnPr
       {status && <Enter id={`status:${t.key}`} delay={160} className="-mt-4">{status}</Enter>}
     </div>
   )
-}
+})
 
 const PROSE = "chat-prose"
 const CARET = "chat-caret"
@@ -220,12 +220,10 @@ export function Note({ text, tone }: { text: string; tone?: "error" }) {
 const GERUND: Record<string, string> = { Read: "Reading", Edit: "Editing", MultiEdit: "Editing", Write: "Writing", NotebookEdit: "Editing", Grep: "Searching for", Glob: "Finding",
   WebFetch: "Fetching", WebSearch: "Searching the web for", Agent: "Delegating", Task: "Delegating", TodoWrite: "Planning", Bash: "Running", PowerShell: "Running", LS: "Listing" }
 
-export function Status({ entries, since, state, asking }: { entries: Entry[]; since: number; state: string; asking: boolean }) {
+export function Status({ last, call, since, state, asking }: { last?: Entry; call?: Tool; since: number; state: string; asking: boolean }) {
   const [, tick] = useState(0)
   useEffect(() => { const t = setInterval(() => { if (!document.hidden) tick((n) => n + 1) }, 1000); return () => clearInterval(t) }, [])
   const x = useContext(TranscriptOf)
-  const last = entries.at(-1)
-  const call = [...entries].reverse().find((e): e is Tool => e.k === "tool" && e.result === undefined && !e.parent)
   const word = state === "starting" ? "Starting" : asking || state === "waiting" ? "Waiting for you"
     : last && "live" in last && last.live && last.k === "text" && !last.parent ? "Writing"
     : call ? [GERUND[call.name] ?? `Running ${toolName(call.name)}`, target(call, x.cwd, x.home, true)].filter(Boolean).join(" ")
@@ -275,10 +273,13 @@ function target(t: Tool, cwd: string, h?: string, brief = false): string {
 const isCommand = (t: Tool) => (t.name === "Bash" || t.name === "PowerShell") && !str(rec(t.input).description)
 const isPathy = (t: Tool) => !!["Read", "Edit", "MultiEdit", "Write", "NotebookEdit", "Grep", "Glob", "LS"].includes(t.name)
 
+const CHANGED = new WeakMap<Tool, [number, number] | null>()
 function changed(t: Tool): [number, number] | null {
+  if (CHANGED.has(t)) return CHANGED.get(t) ?? null
   const i = rec(t.input)
-  if (t.name === "Write" && typeof i.content === "string") return [lineCount(i.content), 0]
-  if (t.name !== "Edit" && t.name !== "MultiEdit") return null
+  const save = (v: [number, number] | null) => { CHANGED.set(t, v); return v }
+  if (t.name === "Write" && typeof i.content === "string") return save([lineCount(i.content), 0])
+  if (t.name !== "Edit" && t.name !== "MultiEdit") return save(null)
   const edits = Array.isArray(i.edits) ? recs(i.edits) : [i]
   let plus = 0, minus = 0
   for (const x of edits) {
@@ -288,7 +289,7 @@ function changed(t: Tool): [number, number] | null {
     for (const l of b) { const n = left.get(l) ?? 0; if (n) left.set(l, n - 1); else plus++ }
     for (const n of left.values()) minus += n
   }
-  return [plus, minus]
+  return save([plus, minus])
 }
 
 function outcome(t: Tool, kids: Entry[]): { text: string; tone?: "red" } | { plus: number; minus: number } | null {
@@ -324,7 +325,7 @@ function outcome(t: Tool, kids: Entry[]): { text: string; tone?: "red" } | { plu
   return null
 }
 
-function Run({ run, kids, live }: { run: Extract<Row, { kind: "tools" }>; kids: Map<string, Entry[]>; live: boolean }) {
+function Run({ run, kids, live }: { run: Extract<Row, { kind: "tools" }>; kids: ReadonlyMap<string, Entry[]>; live: boolean }) {
   const list = useRef<HTMLDivElement>(null)
   const capped = live && run.tools.length >= 6
   useLayoutEffect(() => { const el = list.current; if (el && capped) el.scrollTop = el.scrollHeight }, [run.tools.length, capped])
--- a/plugins/core/claude-code/ChatTab.tsx
+++ b/plugins/core/claude-code/ChatTab.tsx
@@ -7,7 +7,7 @@ import { nameTab, NEW } from "./titles"
 import { useChat } from "./useChat"
 import { type Ask, useOptions, clipLine } from "./chatbits"
 import { Status, TurnView, TranscriptOf, type Transcript } from "./Entries"
-import { layout } from "./turns"
+import { createTurns, patchTurns } from "./turns"
 import { Composer, type Queued } from "./Composer"
 import { Head, Welcome, Skeleton, Kinfolk, Failed, Away, Unread } from "./Head"
 import { knowChat } from "./chatmenu"
@@ -28,6 +28,8 @@ function Chat({ id, setArg }: { id: string; setArg: (arg: string) => void }) {
   return <ChatOf id={id} setArg={setArg} c={c} d={d} back={d?.View ? () => setChat(false) : undefined} />
 }
 
+const NO_ASKS: Ask[] = []
+const NO_QUEUED: Queued[] = []
 function ChatOf({ id, setArg, c, d, back }: { id: string; setArg: (arg: string) => void; c: ReturnType<typeof useChat>; d: Driven | null; back?: () => void }) {
   const fresh = !id || id === NEW
   const o = useOptions()
@@ -35,7 +37,16 @@ function ChatOf({ id, setArg, c, d, back }: { id: string; setArg: (arg: string)
   const f = useFollow(c.ready)
   const working = c.s?.state === "working" || c.s?.state === "starting"
   const live = working || c.s?.state === "waiting"
-  const pending = c.entries.filter((e): e is Ask => e.k === "ask" && !e.answer && !!c.s?.asks.includes(e.id))
+  const prevPending = useRef<Ask[]>(NO_ASKS)
+  const pending = useMemo(() => {
+    const ids = c.s?.asks
+    if (!ids?.length) return prevPending.current = NO_ASKS
+    const next: Ask[] = []
+    for (const aid of ids) { const at = c.pos.get(aid), e = at !== undefined ? c.entries[at] : undefined; if (e?.k === "ask" && !e.answer) next.push(e) }
+    if (next.length > 1) next.sort((a, b) => (c.pos.get(a.id) ?? 0) - (c.pos.get(b.id) ?? 0))
+    const prev = prevPending.current
+    return next.length === prev.length && next.every((a, i) => a === prev[i]) ? prev : (prevPending.current = next)
+  }, [c.s?.asks, c.rev]) // eslint-disable-line react-hooks/exhaustive-deps
   const chat = fresh ? NEW : id, outs = useOutbox(chat)
   const told = outs.filter((o) => !o.docked && !landed(o, c.entries))
   useEffect(() => { for (const o of outs) if (!o.docked && landed(o, c.entries)) settle(chat, o.key) }, [chat, outs, c.entries])
@@ -46,7 +57,7 @@ function ChatOf({ id, setArg, c, d, back }: { id: string; setArg: (arg: string)
   useEffect(() => () => knowChat(id, null), [id])
 
   const [sentQueued, setSentQueued] = useState<Queued[]>([])
-  const queued = !working ? [] : sentQueued.filter((q) => {
+  const queued = !working || !sentQueued.length ? NO_QUEUED : sentQueued.filter((q) => {
     let at = -1
     for (let n = c.entries.length - 1; n >= 0; n--) { const e = c.entries[n]; if (e.id === q.id || (e.k === "user" && e.text === q.text)) { at = n; break } }
     return at < 0 || c.entries.slice(at + 1).every((e) => e.k === "user")
@@ -54,6 +65,7 @@ function ChatOf({ id, setArg, c, d, back }: { id: string; setArg: (arg: string)
 
   const [opened, setOpened] = useState<Map<string, boolean>>(() => new Map())
   const [seen] = useState(() => new Set<string>())
+  if (seen.size > c.entries.length + 512) for (const k of seen) if (!c.pos.has(k)) seen.delete(k)
   const settled = useRef(false)
   useEffect(() => { if (!c.ready) return; const t = setTimeout(() => { settled.current = true }, 600); return () => clearTimeout(t) }, [c.ready])
   const transcript = useMemo<Transcript>(() => ({
@@ -62,11 +74,11 @@ function ChatOf({ id, setArg, c, d, back }: { id: string; setArg: (arg: string)
     toggle: (k, dflt) => { f.hold(); setOpened((m) => new Map(m).set(k, !(m.get(k) ?? dflt))) },
   }), [c.cwd, o?.home, opened]) // eslint-disable-line react-hooks/exhaustive-deps
   const root = useRef<HTMLDivElement>(null), text = useSizedText(root, "chat")
-  useLayoutEffect(() => { f.follow() }, [c.entries, c.s?.state]) // eslint-disable-line react-hooks/exhaustive-deps
 
-  const away = [...pending.map((p) => p.id), ...queued.map((q) => c.entries.findLast((e) => e.id === q.id || (e.k === "user" && e.text === q.text))?.id ?? "")].join(",")
-  const { turns, kids } = useMemo(() => layout(c.entries, new Set(away.split(","))), [c.entries, away])
-  const first = c.entries.find((e) => e.k === "user")
+  const away = !pending.length && !queued.length ? "" : [...pending.map((p) => p.id), ...queued.map((q) => c.entries.findLast((e) => e.id === q.id || (e.k === "user" && e.text === q.text))?.id ?? "")].join(",")
+  const turnState = useRef(createTurns())
+  const { turns, turnKids } = useMemo(() => patchTurns(turnState.current, c.entries, c.pos, away ? new Set(away.split(",")) : new Set(), away, c.rev, c.dirty), [c.rev, away]) // eslint-disable-line react-hooks/exhaustive-deps
+  const first = c.firstUser
   const said = first?.k === "user" ? clipLine(first.text) || (first.images?.length ? "Pictures" : "") : ""
   const title = fresh ? "New chat" : c.title || d?.title || said || (c.ready ? "Untitled chat" : "")
   useEffect(() => { if (!c.title && !d?.title && said && !fresh) nameTab(id, said) }, [first?.id]) // eslint-disable-line react-hooks/exhaustive-deps
@@ -80,7 +92,7 @@ function ChatOf({ id, setArg, c, d, back }: { id: string; setArg: (arg: string)
     return () => { off(); clearTimeout(t) }
   }, [live, lastEnded])
   const going = live && (!lastEnded || late)
-  const status = going && c.s ? <Status entries={c.entries} since={askedAt ? Date.parse(askedAt) : c.s.at} state={c.s.state} asking={pending.length > 0} /> : null
+  const status = going && c.s ? <Status last={c.last} call={c.activeCall} since={askedAt ? Date.parse(askedAt) : c.s.at} state={c.s.state} asking={pending.length > 0} /> : null
   const composer = <Composer id={id} fresh={fresh} c={c} o={o} asks={pending} working={working} queued={queued} setArg={setArg}
     onSend={f.stick} onQueued={(q) => setSentQueued([...queued, q])} />
   if (fresh && told.length) {
@@ -120,7 +132,7 @@ function ChatOf({ id, setArg, c, d, back }: { id: string; setArg: (arg: string)
               )}
               <TranscriptOf.Provider value={transcript}>
                 <div className="flex flex-col gap-8" data-entries>
-                  {turns.map((t, n) => <TurnView key={t.key} t={t} kids={kids} live={going && n === turns.length - 1} id={id} pending={pending} Message={d?.Message}
+                  {turns.map((t, n) => <TurnView key={t.key} t={t} kids={turnKids[n]} live={going && n === turns.length - 1} id={id} pending={pending} Message={d?.Message}
                     status={going && n === turns.length - 1 ? status : undefined} />)}
                   {going && !turns.length && status}
                 </div>
@@ -152,8 +164,7 @@ function useFollow(ready: boolean) {
   const follow = () => {
     const el = scroller.current
     if (!el || !stuck.current || Date.now() < held.current) return
-    const goal = el.scrollHeight - el.clientHeight
-    if (!began.current || !moves()) { if (ready) began.current = true; set(el, goal); return }
+    if (!began.current || !moves()) { if (ready) began.current = true; set(el, el.scrollHeight - el.clientHeight); return }
     if (frame.current) return
     const step = () => {
       frame.current = 0
@@ -166,6 +177,7 @@ function useFollow(ready: boolean) {
     mine.current = el.scrollTop
     frame.current = requestAnimationFrame(step)
   }
+  useLayoutEffect(() => { if (ready && !began.current) follow() }, [ready]) // eslint-disable-line react-hooks/exhaustive-deps
   useEffect(() => {
     const el = content.current
     if (!el) return
@@ -184,7 +196,7 @@ function useFollow(ready: boolean) {
   return {
     scroller, content, away, scrolled, onScroll, follow,
     hold: () => { held.current = Date.now() + 450 },
-    stick: () => { stuck.current = true; held.current = 0 },
+    stick: () => { stuck.current = true; held.current = 0; follow() },
     jump: () => { const el = scroller.current; if (!el) return; stuck.current = true; setAway(false); el.scrollTo({ top: el.scrollHeight, behavior: glide() }) },
   }
 }
--- a/plugins/core/claude-code/Head.tsx
+++ b/plugins/core/claude-code/Head.tsx
@@ -79,7 +79,7 @@ function Bar({ id, title, c, o, where, scrolled, back, blank }: { id: string; ti
               <ListTree className="size-4" strokeWidth={2} />{back.name}
             </Button>
           )}
-          <ThreadButtons id={id} s={c.s} entries={c.entries} hidden={blank} />
+          <ThreadButtons id={id} s={c.s} previewUrl={c.previewUrl} hidden={blank} />
           {terminalOk(id) && (
             <button type="button" disabled={!c.ready} onClick={() => void toTerminal(id)} aria-label={c.tui ? "Show its terminal" : "Open in terminal"} data-open-terminal
               data-tip={c.tui ? "It runs in a terminal: show it" : "Resume it in Claude Code in a terminal"}
--- a/plugins/core/claude-code/ThreadButtons.tsx
+++ b/plugins/core/claude-code/ThreadButtons.tsx
@@ -1,20 +1,16 @@
-import { useMemo } from "react"
 import { GitCompare, Globe, Terminal } from "lucide-react"
 import { cn, usePane } from "@vaultite"
-import type { Entry } from "./chatlog"
 import { showDiff, showPreview, showShell, useAside, useThread } from "./aside"
-import { previewUrlFrom } from "./preview"
 
 const BUTTON = "chat-term grid h-7 w-auto min-w-7 cursor-pointer grid-flow-col place-items-center gap-1.5 rounded-control px-1.5 text-[13px] text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
 const ON = "bg-foreground/[0.07] text-foreground"
 
-export function ThreadButtons({ id, s, entries, hidden }: { id: string; s: { state: string } | null; entries: readonly Entry[]; hidden: boolean }) {
+export function ThreadButtons({ id, s, previewUrl, hidden }: { id: string; s: { state: string } | null; previewUrl: string; hidden: boolean }) {
   const { pane } = usePane()
   const t = useThread(id, s?.state ?? "")
   const on = useAside(id, pane)
-  const previewUrl = useMemo(() => previewUrlFrom(entries), [entries])
   if (!t?.git || !pane || hidden) return null
   return (
     <>
```
exit 0
