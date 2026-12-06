import { lazy, Suspense, useEffect, useSyncExternalStore } from "react"
import { BarChart3, Brain, Crosshair, Gem, Play, MessageCircle, MessageCirclePlus, MessagesSquare, Power, Search, Undo2 } from "lucide-react"
import { answerPlaceAt, Arriving, cn, openSocket, currentEditor, definePlugin, menuAbove, notify, notifyError, op, pluginById, pluginSettings, share, useAgentChoices, usePluginSettings, type MenuItem } from "@vaultite"
import { drawDriven } from "@plugins/claude-code/driven"
import { startComment } from "@plugins/comments/client"
import "./lend"
import { askDrawing, watchCanvases } from "./canvas"
import { LogPage, LogPanel } from "./log/lazy"
import { logInFront, logMenu, searchLog, VIEW as LOG } from "./log/menu"
import { type Agent, canUndoEdit, connect, getState, liveAgents, setGuest, subscribe, undoEdit, unread } from "./live"
import { presence } from "../../../core/desktop/cursor"
import { Arrow } from "./Cursor"
import { follow } from "./spots"
import { Overlay, showSaid } from "./Overlay"
import { AiRows } from "./vaulty/look"
import { placeAt } from "./pointed"
import { Presence } from "./Presence"
import { followItems, modeItem, MODES, setMode, showContext, showSession } from "./session"
import { checkUi, clickUi, readUi, watchPanes } from "./panes"
import { doTask } from "./doit"
import { UsageBlock } from "./Page"
import { privateNote } from "./private"

let loading: Promise<typeof import("./editor")> | null = null
let loaded: typeof import("./editor") | null = null
const load = () => (loading ??= import("./editor").then((m) => (loaded = m)))

function ask(agent?: string) {
  const ed = currentEditor()
  if (!ed?.path || ed.kind !== "markdown") return void (askDrawing(agent) || notify(`Open a note to ask ${getState().name}`))
  if (privateNote(ed.path)) return notify(`This note is private: ${agent ?? getState().name} doesn't see it`)
  const v = ed.view, sel = v.state.selection.main, picked = v.state.sliceDoc(sel.from, sel.to)
  const line = v.state.doc.lineAt(sel.from), find = (picked.trim() || line.text.trim()).slice(0, 200)
  startComment({ path: ed.path, line: line.number, ...(find ? { find } : {}), text: `@${(agent ?? getState().name).toLowerCase()} `, ...(picked.trim() ? { selection: picked } : {}) })
}

setGuest(share)

function PlaceAt() {
  useEffect(() => (share ? undefined : answerPlaceAt(placeAt)), [])
  return null
}

const LookPage = lazy(() => import("./vaulty/LookPage"))
const logMenuItems = () => logMenu().map(({ sep: _sep, keysOf: _keys, ...item }) => item)
const timeline = () => import("./Timeline")
drawDriven("companion", { name: "Timeline", title: "Companion", View: lazy(() => timeline().then((m) => ({ default: m.CompanionView }))),
  Message: lazy(() => timeline().then((m) => ({ default: m.MomentMessage }))) })

function Status() {
  const s = useSyncExternalStore(subscribe, getState)
  const a = s.agents.find((x) => x.name.toLowerCase() === s.name.toLowerCase())
  const tint = s.mode === "off" ? undefined : `var(--${a?.tint ?? "orange"})`
  const word = s.mode === "off" ? "off" : !a || a.state === "away" ? "asleep" : a.state === "watching" ? null : a.state
  const others = s.mode === "off" ? [] : liveAgents().filter((x) => x.name !== a?.name).slice(0, HOMES - 1)
  const busy = (x?: Agent) => { const m = x && x.name !== s.riding && presence(x, { age: 3 }).mark; return m === "dots" || m === "wave" }
  const arrows = [{ name: a?.name ?? s.name, tint, busy: busy(a) }, ...others.map((x) => ({ name: x.name, tint: `var(--${x.tint})`, busy: busy(x) }))]
  const items = (): MenuItem[] => [
    modeItem(true),
    ...(s.mode !== "off" && a && s.said.some((n) => n.agent === a.name) ? [{ label: "What it said", icon: MessageCircle, hint: unread(a.name).length ? `${unread(a.name).length} new` : undefined, run: () => showSaid(a.name), sep: true }] : []),
    ...(s.mode === "off" ? [] : liveAgents()).filter((x) => x.path || x.pane || x.ui).map((x, i) => ({ label: `Go to ${x.name}`, icon: Crosshair, run: () => follow(x), sep: i === 0 })),
    ...(a ? followItems(a.name) : []),
    { label: `Ask ${s.name}`, icon: MessageCirclePlus, run: () => ask(), sep: true },
    { label: `Show ${s.name}'s log`, icon: MessagesSquare, run: () => showSession() },
    { label: "What it has in context", icon: Brain, run: () => showContext() },
    { label: "Restart its session", icon: Power, run: () => op("companion.stop").then(() => setMode(s.mode === "off" ? "quiet" : s.mode)) },
  ]
  const unseen = s.mode === "off" ? 0 : unread(a?.name ?? s.name).length
  const tip = [`${s.name}, companion${word ? `: ${word}` : ""}${unseen ? `, ${unseen} unread` : ""}`, ...others.map((x) => `${x.name}: ${x.state === "watching" ? "idle" : x.state}`)].join(", ")
  return (
    <button type="button" onClick={(e) => menuAbove(e, items())} aria-label={`${s.name}, companion`} data-tip={tip} data-tip-side="top"
      data-companion-status className="relative size-6 shrink-0 cursor-pointer rounded-[5px] hover:bg-foreground/[0.06]">
      {arrows.map((x, i) => (
        <Arrow key={x.name} tint={x.tint} size={16} className={cn("absolute top-[4px]", x.busy && "animate-pulse")}
          style={{ left: 4 + (i - (arrows.length - 1) / 2) * 5, zIndex: arrows.length - i }} />
      ))}
      {unseen > 0 && <span data-companion-unread aria-hidden className="absolute top-[3px] right-[3px] size-[6px] rounded-full ring-[1.5px] ring-background" style={{ background: tint }} />}
    </button>
  )
}
const HOMES = 3

function Background() {
  usePluginSettings("companion")
  useEffect(() => connect(openSocket), [])
  useEffect(() => watchCanvases(), [])
  useEffect(() => (share ? undefined : watchPanes()), [])
  return <><PlaceAt /><Overlay /></>
}

const doItItem = (view: Parameters<NonNullable<typeof loaded>["taskHere"]>[0], path?: string): MenuItem[] => {
  const task = path && !share ? loaded?.taskHere(view, path) : null
  return task ? [{ label: "Do it", icon: Play, run: () => doTask(task) }] : []
}

const useAnyAgent = () => useAgentChoices()
const useClaudeAccount = () => useAgentChoices("claude")

export default definePlugin({
  editor: async (ctx) => (ctx.kind === "markdown" && ctx.path ? [(await load()).companionExtension(ctx), ...(share ? [] : (await load()).doItEditor(ctx.path))] : []),
  doTask: share ? undefined : doTask,
  settingChoices: { agent: useAnyAgent, jobs_agent: useClaudeAccount },
  settingsPages: share ? undefined : {
    ai: { label: "Companion", icon: Gem, in: "ai", draws: ["agent", "summoned_model", "summoned_effort"], render: ({ open }) => <Suspense fallback={<Arriving className="min-h-40" />}><AiRows open={open} /></Suspense> },
    character: { label: "Character and cursor", icon: Gem, sub: "How your companion shows up", under: "ai", draws: ["character", "sprite", "cursor", "celebrate", "mood", "turn"],
      render: ({ store }) => <Suspense fallback={<Arriving className="h-[600px]" />}><LookPage store={store} /></Suspense> },
  },
  firstAgent: share ? undefined : async (agent) => { await pluginSettings("companion").set({ agent: agent === pluginById("companion")?.settingsDecls.agent?.default ? null : agent }) },
  background: () => <Background />,
  answers: share ? undefined : { click: clickUi, read: readUi, check: checkUi },
  blocks: { "companion-usage": () => <UsageBlock /> },
  ambient: share ? undefined : { status: { title: "Companion", sort: 25, left: true, render: () => <Status /> } },
  fileBar: { presence: { title: "Who's here", sort: 45, render: (file) => (file.path.endsWith(".md") ? <Presence file={file} /> : null) } },
  sidebar: { log: { get title() { return getState().name }, heading: false, tall: true, sort: 20, side: "right", view: "companion-log", names: ["companion", "log", "talk", "conversations"],
    flyout: { icon: MessagesSquare, width: 320 }, menu: logMenu, tab: () => false, render: (ctx) => <LogPanel {...ctx} /> } },
  views: { "companion-log": { icon: MessagesSquare, full: true, title: () => getState().name, render: () => <LogPage /> } },
  commands: share ? [] : [
    { id: "companion:ask", name: "Ask the companion", label: "Ask", keys: ["Mod+Shift+K"], run: () => ask(), icon: MessageCirclePlus },
    ...MODES.map((m) => ({ id: `companion:${m.mode}`, name: `Companion: ${m.label}`, when: () => getState().mode !== m.mode, run: () => setMode(m.mode) })),
    { id: "companion:session", name: "Show the companion's log", words: "talk history conversations chat log", run: () => showSession(), icon: MessagesSquare },
    { id: "companion:context", name: "Show what the companion has in context", words: "session chat timeline brain", run: () => showContext(), icon: Brain },
    { id: "companion:page", name: "Show the companion's usage and limits", words: "companion page usage limits cost", run: () => op("companion.page").catch((e) => notifyError(e, "Couldn't open its page")), icon: BarChart3 },
    { id: "companion:search-log", name: "Search the companion's log", words: "find talk conversations", keys: ["Mod+F"], keysWhen: logInFront, when: logInFront, run: searchLog, icon: Search },
    { id: "companion:undo-edit", name: "Undo the companion's last edit", when: () => canUndoEdit(), run: () => undoEdit(), icon: Undo2 },
  ],
  viewMenu: (target) => (target === `view:${LOG}` ? logMenuItems() : []),
  editorMenu: ({ view, path }) => [
    ...doItItem(view, path),
    ...(path && !share && getState().mode !== "off" && loaded ? loaded.foldItems(view, path) : []),
    ...(path && !share && !view.state.selection.main.empty && getState().mode !== "off" && !privateNote(path)
      ? (liveAgents().length > 1 ? liveAgents().map((a) => a.name) : [getState().name]).map((n) => ({ label: `Ask ${n} about this`, icon: MessageCirclePlus, run: () => ask(n) })) : []),
  ],
})
