import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { Any, VaultTest } from "./harness.ts"
import { waitFor } from "../lib.ts"

export default async ($: VaultTest) => {
  const { CLAUDE_DIR, VAULT, api, check, fixtureNow, read, tmp, write, TOOLS } = $
  // Transcripts are read as they grow, a chunk at a time: a line longer than a chunk (a tool's whole output) is whole.
  {
    const { readLines } = await import("../../../core/agents.ts")
    const f = path.join(tmp, "long-lines.jsonl"), lines = ["a", "x".repeat(10_000), "", "b".repeat(37), "c".repeat(25_000)]
    fs.writeFileSync(f, lines.join("\n") + "\npartial")
    for (const chunk of [7, 4096, 1 << 22]) {
      const got: string[] = []
      const at = await readLines(f, 0, (b: Buffer) => { got.push(b.toString()) }, chunk)
      check(`transcripts: long lines read whole, a chunk of ${chunk} bytes`, JSON.stringify(got) === JSON.stringify(lines) && at === lines.join("\n").length + 1, [got.length, at])
    }
    // (a chat tab's hello and a state change's title read the same transcript at once)
    const { Transcript } = await import("../../../core/agents.ts")
    const said: string[] = [], t = new Transcript(f, () => ({ line: (l: string) => said.push(l), settle: () => {} }), ["a"])
    await Promise.all([t.read(), t.read(), t.read()])
    check("transcripts: reads at once feed each line once", said.length === 1, said.length)
  }
  // A scan kept on disk: a new server reads on from where the last stopped, and a scan of other code reads all again.
  {
    const { JsonlScan } = await import("../../../core/agents.ts")
    const dir = path.join(tmp, "kept-scan"), file = path.join(dir, "projects", "a.jsonl"), keep = path.join(dir, "scan.json")
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const row = (id: string) => JSON.stringify({ id, ts: Date.now() / 1000 }) + "\n"
    fs.writeFileSync(file, row("r1") + row("r2"))
    class Counted extends JsonlScan<{ ts: number }> {
      heard = 0
      protected line(l: Buffer) { this.heard++; const d = JSON.parse(l.toString()); this.resp.set(d.id, { ts: d.ts }) }
      protected extra() { return { heard: "before" } }
      protected restore(x: unknown) { this.restored = x }
      restored: unknown = null
      keepNow() { (this as unknown as { save(): void }).save() }
    }
    const first = new Counted(() => [path.join(dir, "projects")], () => keep)
    await first.refresh()
    first.keepNow()
    fs.appendFileSync(file, row("r3"))
    const next = new Counted(() => [path.join(dir, "projects")], () => keep)
    await next.refresh()
    check("kept scan: a restart reads only what was added, with what was read and its extras", next.heard === 1 && next.resp.size === 3 &&
      (next.restored as Any)?.heard === "before", [next.heard, next.resp.size, next.restored])
    class Other extends JsonlScan<{ ts: number }> { heard = 0; protected line() { this.heard++ } }
    const other = new Other(() => [path.join(dir, "projects")], () => keep)
    await other.refresh()
    check("kept scan: another scan's code reads every line again", other.heard === 3, other.heard)
  }
  // Claude Code: one session's conversation (plugins/core/claude-code/transcript.ts), from the fixture.
  {
    const sid = "0a1b2c3d-1111-4222-8333-444455556666"
    const tfile = path.join(CLAUDE_DIR, "projects", "-Users-sam-lighthouse", `${sid}.jsonl`)
    let [c, t] = await api("GET", `claude-code/session/${sid}`)
    check("claude session: found by id, with title, folder, model and times", c === 200 && t.title === "Upload test fix" &&
      t.cwd === "/Users/sam/lighthouse" && t.model === "Opus 5.5" && t.project === "lighthouse" && t.branch === "main" &&
      t.first === "2026-09-28T09:00:01.000Z" && t.last === "2026-09-28T09:01:01.000Z", [c, { ...t, entries: undefined }])
    const kinds = t.entries?.map((e: Any) => e.kind).join(",")
    check("claude session: what was said and each tool call, nothing else (thinking, meta, sidechain, attachments)",
      kinds === "user,assistant,tool,tool,assistant,user" && t.total === 6 && t.start === 0, kinds)
    check("claude session: system reminders left out, a slash command as a command", t.entries[0].text === "Fix the flaky upload test" &&
      t.entries[5].text === "`/review upload`", [t.entries[0].text, t.entries[5]?.text])
    const [bash, read] = [t.entries[2], t.entries[3]]
    check("claude session: a tool call is one line with its result", bash.name === "Bash" && bash.summary === "Run the upload tests" &&
      bash.error === true && bash.result === "1 failing: upload retries" && JSON.parse(bash.input).command === "npm test -- upload" &&
      read.summary === "/Users/sam/lighthouse/test/upload.test.ts" && read.result === "it('retries', ...)" && !read.error, [bash, read])
    ;[, t] = await api("GET", `claude-code/session/${sid}?limit=2`)
    check("claude session: a page is the newest entries, and says where it starts", t.start === 4 && t.entries.length === 2 &&
      t.entries[0].kind === "assistant", [t.start, t.entries?.length])
    ;[, t] = await api("GET", `claude-code/session/${sid}?limit=2&before=4`)
    check("claude session: earlier pages", t.start === 2 && t.entries[0].name === "Bash", [t.start])
    // What it waits on (agent-asking): its last tool call without a result, an AskUserQuestion or a plan; and the keys.
    {
      const { askingIn } = await import("../../../plugins/core/claude-code/transcript.ts")
      const ask = { type: "assistant", message: { content: [{ type: "tool_use", id: "tu1", name: "AskUserQuestion", input: { questions: [
        { question: "Which fruit?", header: "Fruit", options: [{ label: "Apple", description: "Red" }, { label: "Banana" }] },
        { question: "Toppings?", multiSelect: true, options: [{ label: "Cheese", description: "cheese" }, { label: "Basil" }, { label: "" }] }] } }] } }
      const answered = { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "tu1", content: "Apple" }] } }
      const lines = (...xs: unknown[]) => `{"partial\n${xs.map((x) => JSON.stringify(x)).join("\n")}\n`
      const a = askingIn(lines({ type: "user", message: { content: "Ask me" } }, ask)) as Any
      check("asking: an open AskUserQuestion, its questions and options (an empty one left out, a description saying only its label too)", a?.kind === "question" && a.questions.length === 2 &&
        a.questions[0].header === "Fruit" && a.questions[0].options[0].description === "Red" && !a.questions[0].multi &&
        a.questions[1].multi === true && a.questions[1].options.length === 2 && !a.questions[1].options[0].description, a)
      const plan = { type: "assistant", message: { content: [{ type: "tool_use", id: "tu2", name: "ExitPlanMode", input: { plan: "## Plan\n1. Do it" } }] } }
      const bash = { type: "assistant", message: { content: [{ type: "tool_use", id: "tu3", name: "Bash", input: { command: "ls" } }] } }
      check("asking: answered, a plan, another tool waiting, or a prompt after it",
        askingIn(lines(ask, answered)) === null && (askingIn(lines(plan)) as Any)?.plan === "## Plan\n1. Do it" &&
        askingIn(lines(ask, answered, bash)) === null && askingIn(lines(ask, { type: "user", message: { content: "Never mind" } })) === null)
      // Its background tasks: a call run in the background, or an agent launched async, runs until its notification.
      const { Conversation } = await import("../../../plugins/core/claude-code/transcript.ts")
      const cv = new Conversation(), feed = (x: unknown) => cv.line(JSON.stringify(x))
      feed({ type: "assistant", message: { content: [{ type: "tool_use", id: "b1", name: "Bash", input: { command: "npm run build", run_in_background: true } }, { type: "tool_use", id: "a1", name: "Agent", input: { prompt: "x" } }] } })
      feed({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "a1", content: "Async agent launched successfully.\nagentId: x" }] } })
      const both = cv.background.size
      feed({ type: "queue-operation", operation: "enqueue", content: "<task-notification>\n<task-id>t</task-id>\n<tool-use-id>b1</tool-use-id>\n<status>completed</status>\n</task-notification>" })
      check("transcript: background tasks run till their notification", both === 2 && cv.background.size === 1 && cv.background.has("a1"), [both, [...cv.background.keys()]])
      // What started its latest turn: the user (a skill they ran expands into a meta line of the same prompt), or the
      // session itself (its task's notice, a schedule's meta prompt, another session's message).
      const turns = new Conversation(), say = (x: Any) => turns.line(JSON.stringify({ type: "user", timestamp: "2026-03-02T09:00:00Z", ...x }))
      say({ promptId: "p1", origin: { kind: "human" }, message: { content: "<command-name>/review</command-name>" } })
      say({ promptId: "p1", isMeta: true, message: { content: "Review the Lighthouse branch for bugs." } })
      const byUser = turns.auto
      say({ promptId: "p2", origin: { kind: "task-notification" }, message: { content: "<task-notification>\n<task-id>w1</task-id>\n<summary>Monitor event: Alice Park's build</summary>\n</task-notification>" } })
      const byTask = turns.auto?.text
      say({ promptId: "p3", origin: { kind: "human" }, message: { content: "Thanks, carry on" } })
      const back = turns.auto
      say({ promptId: "p4", isMeta: true, message: { content: "Nightly sweep: check the Lighthouse deploys" } })
      const bySchedule = turns.auto?.text
      say({ message: { content: "Another Claude session sent a message: <cross-session-message from=\"x\">hi</cross-session-message>" } })
      check("transcript: a turn the session started itself (its task's notice, a schedule, another session) is told apart from the user's",
        byUser === null && /^<task-notification>/.test(byTask ?? "") && back === null && bySchedule === "Nightly sweep: check the Lighthouse deploys" &&
        !!turns.auto && turns.entries.filter((e) => e.kind === "user").length === 4, [byUser, byTask, back, bySchedule, turns.auto])
      // (as the two jobs on 2026-11-11 left them: a verify its timeout moved to the background, a Monitor; neither run_in_background)
      const res = (id: string, content: unknown) => feed({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content }] } })
      const use = (id: string, name: string, input: unknown) => feed({ type: "assistant", message: { content: [{ type: "tool_use", id, name, input }] } })
      const note = (x: string) => feed({ type: "queue-operation", operation: "enqueue", content: `<task-notification>\n${x}\n</task-notification>` })
      use("v1", "Bash", { command: "npm run verify 2>&1 | tail -8", timeout: 600000 })
      res("v1", "## job-x\nd36e07f0 feat: x\nCommand did not complete within its 600s timeout and was moved to the background (ID: b8tz1efy9). Output is being written to: /tmp/t/b8tz1efy9.output")
      use("m1", "Monitor", { description: "verify finishing", command: "tail -f x" })
      res("m1", [{ type: "text", text: "Monitor started (task b61s2gqwo, expires in 20m unless the source ends first; you get one notice at expiry)." }])
      use("m2", "Monitor", { description: "forever", command: "tail -f y", persistent: true })
      res("m2", "Monitor started (task bpersist1, persistent).")
      use("l1", "Bash", { command: "ls" })
      res("l1", "README.md\nCommand line tools in the background folder, ID: nope")
      use("v2", "Bash", { command: "npm run build", timeout: 120000 })
      res("v2", "Command did not complete within its 120s timeout and was moved to the background (ID: bqjugm8w2). Output is being written to: /tmp/t/bqjugm8w2.output")
      use("s1", "TaskStop", { task_id: "bqjugm8w2" })
      res("s1", '{"message":"Successfully stopped task: bqjugm8w2 (npm run build)"}')
      const started = [...cv.background.keys()].sort().join()
      note("<task-id>b61s2gqwo</task-id>\n<summary>Monitor event: \"verify finishing\"</summary>\n<event>still running</event>")
      const evented = [...cv.background.keys()].sort().join()
      note("<task-id>b61s2gqwo</task-id>\n<status>completed</status>\n<summary>Monitor \"verify finishing\" ended</summary>")
      note("<task-id>b8tz1efy9</task-id>\n<tool-use-id>v1</tool-use-id>\n<status>completed</status>")
      check("transcript: a command moved to the background, or a Monitor, runs till a notice with a status (not a Monitor's event), named by its tool use or task id, or a TaskStop; a persistent Monitor or a command's own words never count",
        started === "a1,m1,v1" && evented === "a1,m1,v1" && [...cv.background.keys()].join() === "a1", [started, evented, [...cv.background.keys()]])
      const { awaitsOf } = await import("../../../plugins/core/claude-code/transcript.ts")
      const w = new Conversation(), at = (x: Any, t: string) => w.line(JSON.stringify({ ...x, timestamp: t }))
      at({ type: "assistant", message: { content: [{ type: "tool_use", id: "s1", name: "Bash", input: { command: "sleep 600", run_in_background: true } }] } }, "2026-11-17T21:58:00Z")
      at({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "s1", content: "Command running in background with ID: bsleep1. Output is being written to: /tmp/t/bsleep1.output" }] } }, "2026-11-17T21:58:01Z")
      const slept = awaitsOf(w.background)
      at({ type: "assistant", message: { content: [{ type: "tool_use", id: "j1", name: "Bash", input: { description: "Wait for the job's report", command: "vau companion job jq7x2k4a --wait 3600", run_in_background: true } }] } }, "2026-11-17T22:05:00Z")
      const two = awaitsOf(w.background), named = awaitsOf(w.background, (input) => (input.includes("jq7x2k4a") ? "Fix the scroll on the Lighthouse page" : ""))
      check("transcript: at rest, it waits on its oldest background task (its words, since its call), or on the job one names, with how many",
        slept?.on === "sleep 600" && slept.since === Date.parse("2026-11-17T21:58:00Z") && slept.n === 1 && two?.on === "sleep 600" && two.n === 2 &&
        named?.on === 'the job "Fix the scroll on the Lighthouse page"' && named.since === Date.parse("2026-11-17T22:05:00Z") && named.n === 2 && awaitsOf(new Conversation().background) === null,
        [slept, two, named])
      const keys = (await import("../../../plugins/core/claude-code/plugin.ts")).plugin.services["agent-pick:claude"] as (q: Any, c: Any) => string[]
      const one = [{ question: "Q", options: [{ label: "A" }, { label: "B" }, { label: "C" }] }]
      check("pick keys: a digit; typed: the one after the options, the text, Enter; several or a multi-select end with 1 on the review",
        keys(one, [[2]]).join("|") === "2" && keys(one, ["my own"]).join("|") === "4|my own|\r" &&
        keys([...one, { question: "M", multi: true, options: [{ label: "x" }, { label: "y" }] }], [[3], [1, 2]]).join("|") === "3|1|2|\t|1")
      // (as its picker took them, v2.1.317: a multi-select's digits toggle without moving the cursor, Tab leaves its text for Submit)
      const multi = { question: "M", multi: true, options: [{ label: "x" }, { label: "y" }, { label: "z" }] }
      check("pick keys: a multi-select's own answer is ↓ to its row past the options, the text, Tab, Enter; with picks or alone",
        keys([multi], [{ options: [1, 3], text: "Feta" }]).join("|") === "1|3|\x1b[B|\x1b[B|\x1b[B|Feta|\t|\r|1" &&
        keys([...one, multi], ["Kiwi", "Feta"]).join("|") === "4|Kiwi|\r|\x1b[B|\x1b[B|\x1b[B|Feta|\t|\r|1")
      check("pick keys: Chat about this is the one after Type something", keys(one, "chat").join("|") === "5" && keys([multi, ...one], "chat").join("|") === "5")
    }
    // Its other dialogs, read off its screen: a question and its options, wrapped lines joined; not a prompt or output.
    {
      const { dialogOn } = await import("../../../plugins/core/claude-code/dialog.ts")
      const reads = ["⏺ Read(/tmp/olx/dash/build.py)", "", "─".repeat(40), " Read outside the working directories", "",
        " Allow this read outside the working directories?", " ❯ 1. Yes, and keep allowing any reads outside the", "      working directories",
        "   2. No, and block reads outside the working directories from now on", "   3. No, and ask again next time", "", " Esc to cancel"].join("\n")
      const q = dialogOn(reads)
      check("dialog: a choice on screen is its question and options (closed: only those), a wrapped label whole", q?.question === "Allow this read outside the working directories?" && q.closed === true &&
        q.options.map((o) => o.label).join("|") === "Yes, and keep allowing any reads outside the working directories|No, and block reads outside the working directories from now on|No, and ask again next time", q)
      const limit = dialogOn(["You've hit your limit · resets 5pm", "", "│ ❯ 1. Stop and wait for limit to reset │", "│   2. Switch account                  │"].join("\n"))
      check("dialog: without a line asking, the nearest line of text is its question; box sides left out", limit?.question === "You've hit your limit · resets 5pm" &&
        limit.options[1].label === "Switch account", limit)
      const typed = ["⏺ Steps:", "  1. Build it", "  2. Ship it", "", "─".repeat(40), "❯ ", "─".repeat(40), "  ? for shortcuts"].join("\n")
      const answered = reads.split("\n").slice(0, 11).join("\n") + "\n\n⏺ Done.\n\n❯ thanks"
      check("dialog: a numbered list in its output, under the user's prompt or with none chosen, isn't one",
        dialogOn(typed) === null && dialogOn(answered) === null && dialogOn("Steps:\n  1. Build it\n  2. Ship it") === null)
      const term = (await import("../../../plugins/core/terminal/plugin.ts")).plugin
      const cc = (await import("../../../plugins/core/claude-code/plugin.ts")).plugin
      const was = term.services["terminal:screen"]
      term.services["terminal:screen"] = async () => reads
      const asking = cc.services["agent-asking:claude"] as (t: string, s?: string) => Promise<Any>
      const got = await asking("claude-dlg1", "no-such-session")
      term.services["terminal:screen"] = async () => " Bash command\n   rm -rf build\n Do you want to proceed?\n ❯ 1. Yes\n   2. No"
      const perm = await asking("claude-dlg1", "no-such-session")
      term.services["terminal:screen"] = was
      check("asking: a dialog its terminal shows is a question to pick from; its permission isn't (Approve and Deny answer it)",
        got?.kind === "question" && got.questions[0].options.length === 3 && perm === null, [got, perm])
      // What a running session's file says it waits on goes to its terminal, and that it no longer does.
      const { tellWaits } = await import("../../../plugins/core/claude-code/plugin.ts")
      const dir = path.join(CLAUDE_DIR, "sessions"), file = path.join(dir, `${process.pid}.json`), told: [string, string | null][] = []
      const was2 = { of: term.services["terminal:of"], waits: term.services["terminal:agent-waits"] }
      term.services["terminal:of"] = async (pid: number) => (pid === process.pid ? "claude-w1" : null)
      term.services["terminal:agent-waits"] = (t: string, k: string | null) => { told.push([t, k]) }
      fs.mkdirSync(dir, { recursive: true })
      const session = (status: string, waitingFor?: string) => fs.writeFileSync(file, JSON.stringify({ pid: process.pid, sessionId: "w1", cwd: "/Users/sam/lighthouse", status, ...(waitingFor ? { waitingFor } : {}) }))
      session("waiting", "input needed"); await tellWaits()
      session("waiting", "permission prompt"); await tellWaits()
      session("waiting", "permission prompt"); await tellWaits()
      session("busy"); await tellWaits()
      fs.rmSync(file); Object.assign(term.services, { "terminal:of": was2.of, "terminal:agent-waits": was2.waits })
      check("waits: a session waiting on a dialog or a permission tells its terminal once each, and when it works again",
        JSON.stringify(told) === JSON.stringify([["claude-w1", "question"], ["claude-w1", "permission"], ["claude-w1", null]]), told)
      const heard: [string, Any][] = [], cs = cc.services, was3 = { of: term.services["terminal:of"], awaits: term.services["terminal:agent-awaits"], job: cs["companion:job-named"] }
      term.services["terminal:of"] = async (pid: number) => (pid === process.pid ? "claude-w1" : pid === process.ppid ? "claude-job1" : null)
      term.services["terminal:agent-awaits"] = (t: string, a: Any) => { heard.push([t, a]) }
      cc.services["companion:job-named"] = (text: string) => (text.includes("jq7x2k4a") ? "Fix the scroll on the Lighthouse page" : "")
      const proj = path.join(CLAUDE_DIR, "projects", "-Users-sam-lighthouse"), files = ["s-sleep", "s-job"].map((id) => path.join(proj, `${id}.jsonl`))
      fs.mkdirSync(proj, { recursive: true })
      const bg = (id: string, input: Any, out: string) => [
        { type: "assistant", sessionId: id, cwd: "/Users/sam/lighthouse", timestamp: "2026-11-17T21:58:00.000Z", message: { role: "assistant", content: [{ type: "tool_use", id: `tu-${id}`, name: "Bash", input: { ...input, run_in_background: true } }] } },
        { type: "user", sessionId: id, timestamp: "2026-11-17T21:58:01.000Z", message: { role: "user", content: [{ type: "tool_result", tool_use_id: `tu-${id}`, content: `Command running in background with ID: ${out}. Output is being written to: /tmp/t/${out}.output` }] } },
      ].map((l) => JSON.stringify(l)).join("\n") + "\n"
      fs.writeFileSync(files[0], bg("s-sleep", { command: "sleep 600" }, "bsleep01"))
      fs.writeFileSync(files[1], bg("s-job", { description: "Wait for the scroll fix's report", command: "vau companion job jq7x2k4a --wait 3600" }, "bjobwait1"))
      const other = path.join(dir, `${process.ppid}.json`)
      const at = Date.parse("2026-11-17T21:58:00.000Z")
      const writeAtSameTime = (f: string, pid: number, sid: string, status: string) => {
        fs.writeFileSync(f, JSON.stringify({ pid, sessionId: sid, cwd: "/Users/sam/lighthouse", status }))
        fs.utimesSync(f, at / 1000, at / 1000)
      }
      writeAtSameTime(file, process.pid, "s-sleep", "idle"); writeAtSameTime(other, process.ppid, "s-job", "idle"); await tellWaits(); await tellWaits()
      fs.appendFileSync(files[0], JSON.stringify({ type: "queue-operation", operation: "enqueue", content: "<task-notification>\n<task-id>bsleep01</task-id>\n<status>completed</status>\n</task-notification>" }) + "\n")
      writeAtSameTime(other, process.ppid, "s-job", "busy"); await tellWaits()
      for (const f of [file, other, ...files]) fs.rmSync(f, { force: true })
      Object.assign(term.services, { "terminal:of": was3.of, "terminal:agent-awaits": was3.awaits }); cc.services["companion:job-named"] = was3.job
      const told2 = (from: number, to?: number) => heard.slice(from, to).map((x) => JSON.stringify(x)).sort().join()
      check("awaits: a session at rest with a background sleep, or waiting on a job, tells its terminal what and since when, once; done or working again, that it no longer waits",
        heard.length === 4 && told2(0, 2) === [["claude-job1", { on: 'the job "Fix the scroll on the Lighthouse page"', since: at, n: 1 }], ["claude-w1", { on: "sleep 600", since: at, n: 1 }]].map((x) => JSON.stringify(x)).join() &&
          told2(2) === [["claude-job1", null], ["claude-w1", null]].map((x) => JSON.stringify(x)).join(), heard)
    }
    // A running session: lines appended are read on from where it stopped; a long output is cut.
    fs.appendFileSync(tfile, JSON.stringify({ type: "assistant", sessionId: sid, cwd: "/Users/sam/lighthouse", timestamp: "2026-09-28T09:02:00.000Z",
      message: { model: "claude-opus-5-5", id: "msg_9", role: "assistant", content: [{ type: "tool_use", id: "toolu_9", name: "Grep", input: { pattern: "retry", path: "src" } }] } }) + "\n" +
      JSON.stringify({ type: "user", sessionId: sid, timestamp: "2026-09-28T09:02:01.000Z", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_9", content: "x".repeat(9000) }] } }) + "\n")
    ;[, t] = await api("GET", `claude-code/session/${sid}`)
    const g = t.entries.at(-1)
    check("claude session: a growing transcript is read on", t.total === 7 && g.name === "Grep" && g.summary === "retry in src" &&
      g.result.length < 4200 && g.result.includes("more characters"), [t.total, g?.summary, g?.result?.length])
    ;[c] = await api("GET", "claude-code/session/nope")
    check("claude session: an unknown session is a 404", c === 404, c)
    ;[c] = await api("GET", "claude-code/session/..%2F..%2Fetc")
    check("claude session: not a path", c === 404, c)
    // (the blocks count the last 30 days, and the fixture's session is older: a reply of today's)
    fs.appendFileSync(tfile, JSON.stringify({ type: "assistant", sessionId: sid, cwd: "/Users/sam/lighthouse", timestamp: new Date(fixtureNow() - 1000).toISOString(),
      requestId: "req_10", message: { model: "claude-opus-5-5", id: "msg_10", role: "assistant", content: [{ type: "text", text: "Fixed." }],
        usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }) + "\n")
    // (read once the transcripts' scan, throttled to one per 5 s, has the reply)
    const cr = String(await waitFor(async () => { const [, r] = await api("GET", "render?path=Dashboards/Claude.md"); return typeof r === "string" && r.includes("lighthouse") && r }, 8000, 250))
    check("the Claude page has projects and models as two blocks", typeof cr === "string" && cr.includes("## Claude Code by project") &&
      cr.includes("## Claude Code by model") && cr.includes("lighthouse"), String(cr).slice(0, 400))
    check("Claude Code's costs are labelled estimates at list prices", cr.includes("_Costs estimated at list prices._"), String(cr).slice(0, 600))
    const tpl = fs.readFileSync(path.join(TOOLS, "..", "plugins", "core", "claude-code", "pages", "Claude.md"), "utf8")
    check("the Claude page template has both blocks", tpl.includes("```block-agent-projects\nagent: claude-code\n```") && tpl.includes("```block-agent-models\nagent: claude-code\n```"), tpl)
  }

  // Claude Code accounts: a sibling of the config folder with sessions is an account; a private one's usage counts, but
  // not its titles, folders or conversations; Terminal starts Claude Code in an account (its profile).
  {
    const WORK = path.join(tmp, "claude-work")
    const sid = "0d1e2f3a-4444-4555-8666-777788889999"
    const at = new Date(fixtureNow() - 60_000).toISOString()
    fs.mkdirSync(path.join(WORK, "projects", "-Users-sam-acme"), { recursive: true })
    fs.writeFileSync(path.join(WORK, "projects", "-Users-sam-acme", `${sid}.jsonl`), [
      { type: "user", uuid: "w0", sessionId: sid, cwd: "/Users/sam/acme", timestamp: at, message: { role: "user", content: "Migrate the billing tables" } },
      { type: "assistant", uuid: "w1", sessionId: sid, cwd: "/Users/sam/acme", timestamp: at, requestId: "req_w1",
        message: { model: "claude-opus-5-5", id: "msg_w1", role: "assistant", content: [{ type: "text", text: "Done." }],
          usage: { input_tokens: 1000, output_tokens: 500, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } },
      { type: "ai-title", sessionId: sid, aiTitle: "Billing tables migration" },
    ].map((l) => JSON.stringify(l)).join("\n") + "\n")
    let [c, accts] = await api("GET", "claude-code/accounts")
    check("claude accounts: the config folder and a sibling with sessions", c === 200 &&
      JSON.stringify(accts.map((a: Any) => a.id)) === JSON.stringify(["default", "work"]) && accts[1].label === "Work", accts)
    let [, u] = await api("GET", "claude-code?days=7")
    let s = u.sessions?.find((x: Any) => x.id === sid)
    check("claude accounts: all of them at once, each session with its account", s?.account === "work" && s.accountLabel === "Work" &&
      s.title === "Billing tables migration" && s.project === "acme" && u.accounts?.length === 2 && Array.isArray(u.servers), [s, u.accounts])
    ;[, u] = await api("GET", "claude-code?days=7&account=default")
    check("claude accounts: one account", !u.sessions.some((x: Any) => x.id === sid) && u.accounts.length === 1, u.accounts)
    ;[c] = await api("GET", "claude-code?account=nope")
    check("claude accounts: an unknown one is a 404", c === 404, c)
    write(".vaultite/plugins/claude-code/data.json", JSON.stringify({ accounts: { default: { label: "Lighthouse" } } }))
    const [, byName] = await api("GET", "claude-code/limits?account=LIGHTHOUSE")
    const [missed, why] = await api("GET", "claude-code/limits?account=nope")
    check("claude accounts: one is named as the app shows it too; a name none has is refused, listing both", byName.accounts?.length === 1 && byName.accounts[0].id === "default" &&
      missed === 404 && JSON.stringify(why).includes("default (Lighthouse), work"), [byName, why])
    fs.rmSync(path.join(VAULT, ".vaultite/plugins/claude-code/data.json"))
    ;[c] = await api("GET", `claude-code/session/${sid}`)
    check("claude accounts: another account's conversation reads", c === 200, c)
    // `for: companion`: the accounts its chat and jobs run in first, saying for what, as its settings say now.
    const ids = (xs: Any[]) => JSON.stringify(xs?.map((a: Any) => [a.id, a.uses ?? null])), companionWas = read(".vaultite/plugins/companion/data.json")
    write(".vaultite/plugins/companion/data.json", JSON.stringify({ agent: "claude_work", jobs_agent: "claude" }))
    ;[, u] = await api("GET", "claude-code/limits?for=companion")
    check("claude accounts: for a plugin, the accounts it uses come first, saying for what",
      ids(u.accounts) === JSON.stringify([["work", ["Companion chat"]], ["default", ["Jobs"]]]), u.accounts)
    write(".vaultite/plugins/companion/data.json", JSON.stringify({ agent: "claude_work", jobs_agent: "claude_work" }))
    ;[, u] = await api("GET", "claude-code?days=7&for=companion")
    check("claude accounts: one account used for both says both, the other after it",
      ids(u.accounts) === JSON.stringify([["work", ["Companion chat", "Jobs"]], ["default", null]]), u.accounts)
    write(".vaultite/plugins/companion/data.json", JSON.stringify({ agent: "codex", jobs_agent: "codex", mode: "off" }))
    ;[, u] = await api("GET", "claude-code/limits?for=companion")
    check("claude accounts: a chat on another agent, or off, isn't said; jobs not on Claude Code run in its default",
      ids(u.accounts) === JSON.stringify([["default", ["Jobs"]], ["work", null]]), u.accounts)
    write(".vaultite/plugins/companion/data.json", JSON.stringify({ agent: "claude_work", jobs_agent: "claude" }))
    ;[, u] = await api("GET", "claude-code/limits")
    const [, plainU] = await api("GET", "claude-code/limits?for=nobody")
    check("claude accounts: without for, or for a plugin that runs none, they're as they were",
      ids(u.accounts) === JSON.stringify([["default", null], ["work", null]]) && ids(plainU.accounts) === ids(u.accounts), [u.accounts, plainU.accounts])
    // vau limits: each account's week left, most room first, from what its status line last said.
    const soon = Math.floor(fixtureNow() / 1000) + 3 * 86400
    fs.mkdirSync(path.join(WORK, "usage-snapshots"), { recursive: true })
    fs.writeFileSync(path.join(WORK, "usage-snapshots", `${sid}.json`), JSON.stringify({ rate_limits: {
      five_hour: { used_percentage: 12, resets_at: soon - 3 * 86400 + 3600 }, seven_day: { used_percentage: 37.5, resets_at: soon } } }))
    const [lc, lim] = await api("POST", "ops/claude-code.limits", { for: "companion" })
    const w = lim?.accounts?.find((a: Any) => a.id === "work"), left = (lim?.accounts ?? []).map((a: Any) => a.week_left ?? -1)
    check("vau limits: each account's week left and when it renews, most room first, and what a plugin runs on it",
      lc === 200 && w?.week_left === 62.5 && w.renews && !w.session_full && JSON.stringify(w.uses) === JSON.stringify(["Companion chat"]) &&
      lim.accounts.length === 2 && left.every((x: number, i: number) => !i || left[i - 1] >= x), lim)
    // (a test run never asks Claude Code itself: a QA server's would ask the user's real logins)
    const runs = fs.existsSync(path.join($.AGENTS_BIN, "claude.runs")) ? fs.readFileSync(path.join($.AGENTS_BIN, "claude.runs"), "utf8").trim().split("\n").filter(Boolean) : []
    const probes = runs.filter((r) => r.includes('"--input-format"') && r.includes('"--no-session-persistence"'))
    check("claude limits: a test run never runs claude to ask its usage", probes.length === 0, probes)
    const [, lt] = await api("POST", "ops/claude-code.limits?as=text", {})
    check("vau limits: as text, one line each", /^Work \(work\): 62\.5% of the week left, renews .+\(in 3 days\)$/m.test(String(lt)) &&
      String(lt).split("\n").length === 2, lt)
    write("Dashboards/Limits for.md", "```block-agent-limits\nagent: claude-code\nfor: companion\n```\n")
    const [, lr] = await api("GET", "render?path=Dashboards/Limits for.md")
    check("claude accounts: as text, for a plugin, its accounts first, saying for what",
      String(lr).indexOf("### Work (Companion chat)") >= 0 && String(lr).indexOf("### Work (Companion chat)") < String(lr).indexOf("### Default (Jobs)") , String(lr).slice(0, 400))
    fs.rmSync(path.join(VAULT, "Dashboards/Limits for.md"))
    write(".vaultite/plugins/companion/data.json", companionWas)
    write(".vaultite/plugins/claude-code/data.json", JSON.stringify({ accounts: { work: { label: "Job", private: true }, default: { label: "Mine" } } }))
    ;[, u] = await api("GET", "claude-code?days=7")
    s = u.sessions.find((x: Any) => x.id === sid)
    check("claude accounts: a private one's sessions have no title or folder, its projects are one, named after it",
      s?.private === true && s.title === "" && s.cwd === "" && s.root === "" && s.project === "Job" && s.cost > 0 &&
      u.projects.some((p: Any) => p.name === "Job" && p.root === "") && !u.projects.some((p: Any) => p.name === "acme"), [s, u.projects])
    ;[c] = await api("GET", `claude-code/session/${sid}`)
    check("claude accounts: a private one's conversation isn't read", c === 404, c)
    const [, rendered] = await api("GET", "render?path=Dashboards/Claude.md")
    check("claude accounts: blocks as text say nothing of a private session", !String(rendered).includes("Billing") && !String(rendered).includes("acme"), String(rendered).slice(0, 300))
    const cc = await import("../../../plugins/core/claude-code/plugin.ts")
    const start = cc.plugin.services["agent:claude"]
    let run = await start({ resume: null, context: "", state: null, profile: "work" })
    check("claude accounts: a new session in an account runs with its folder", run.command.startsWith(`CLAUDE_CONFIG_DIR='${WORK}' claude`), run)
    run = await start({ resume: null, context: "", state: null, profile: null, model: "haiku", effort: "medium" })
    check("claude: a session can run another model, at another effort", run.command.includes("--model 'haiku' --effort 'medium'"), run)
    {
      // A model as people say it reaches --model as Claude Code takes it: an alias, or a full id; a provider's id as is.
      const { agentModel } = await import("../../../core/agents.ts")
      const ask = cc.plugin.services["agent-model-id:claude"]
      const cases: [string, string][] = [["Fable 5.2", "claude-fable-5-2"], ["fable-5.2", "claude-fable-5-2"], ["Opus 5.5", "claude-opus-5-5"], ["opus 55", "claude-opus-5-5"],
        ["Claude Sonnet 5.5", "claude-sonnet-5-5"], ["haiku 5.5", "claude-haiku-5-5"], ["Sonnet", "sonnet"], ["opus", "opus"], ["Fable", "fable"], ["sonnet [1m]", "sonnet[1m]"],
        ["claude-opus-5-5", "claude-opus-5-5"], ["claude-haiku-4-5-20251001", "claude-haiku-4-5-20251001"], ["claude-3-5-haiku", "claude-3-5-haiku"], ["opusplan", "opusplan"],
        ["us.anthropic.claude-opus-4-1-20250805-v1:0", "us.anthropic.claude-opus-4-1-20250805-v1:0"]]
      const wrong = cases.filter(([said, id]) => ask(said)?.id !== id).map(([said]) => [said, ask(said)])
      check("claude models: said as people say them, they reach --model by an alias or full id", !wrong.length, wrong)
      check("claude models: each reads by its name (Fable 5.2, not fable-5.2)", ask("fable-5.2").label === "Fable 5.2" && ask("opus").label === "Opus", [ask("fable-5.2"), ask("opus")])
      const refused = ["gpt 5", "gemini-3-pro", "claude", "o3"].filter((said) => !/isn't a model Claude Code runs: sonnet, opus, haiku, fable/.test(ask(said)?.error ?? ""))
      check("claude models: a name that's no Claude model is refused, saying what it takes", !refused.length, refused.map((s) => [s, ask(s)]))
      const thrown = await agentModel(cc.plugin, "claude", "gpt 5").then(() => null, (e: Error) => e.message)
      const codex = await agentModel(cc.plugin, "codex", "gpt-6.1-sol")
      check("agent models: one Claude Code can't run throws; another agent's (Codex's) passes as said", /isn't a model Claude Code runs/.test(thrown ?? "") && codex.id === "gpt-6.1-sol", [thrown, codex])
    }
    {
      // What its CLAUDE.md files say (an import too) it isn't told again; its MCP server hears it was told.
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vt-memory-")), line = "- A focus block is time on one thing: vau docs focus-blocks"
      fs.mkdirSync(path.join(dir, ".rules"))
      fs.writeFileSync(path.join(dir, ".rules", "AGENTS.md"), `# Rules\n\n${line}\n`)
      fs.writeFileSync(path.join(dir, "CLAUDE.md"), "Read `@nowhere.md` (code, not an import)\n\n@.rules/AGENTS.md\n")
      const context = `You're running in a terminal inside Vaultite.\n${line}\n- Kanban boards are Markdown files with kanban-plugin: board`
      const r = await start({ resume: null, context, state: null, profile: null, cwd: dir })
      const elsewhere = await start({ resume: null, context, state: null, profile: null, cwd: os.tmpdir() })
      check("claude: a session isn't told again what its CLAUDE.md files say, and its MCP server knows it was told", r.command.includes("Kanban boards") && !r.command.includes("focus block") &&
        r.env?.VAULTITE_TOLD === "1" && elsewhere.command.includes("focus block"), [r.command, elsewhere.command])
      fs.rmSync(dir, { recursive: true, force: true })
    }
    run = await start({ resume: sid, context: "", state: null, profile: null })
    check("claude accounts: resuming finds the session's account (a private one too) and its folder", run.command.startsWith(`CLAUDE_CONFIG_DIR='${WORK}' claude --resume`) &&
      run.cwd === "/Users/sam/acme", run)
    run = await start({ resume: "0000aaaa-1111-4222-8333-444455556666", context: "", state: null, profile: null })
    check("claude: a session that isn't on this machine isn't resumed (a note, then a plain shell)", !run.command.includes("claude") && run.command.startsWith("printf") &&
      run.command.includes("no Claude Code session 0000aaaa-1111-4222-8333-444455556666 on this machine"), run)
    write(".vaultite/plugins/claude-code/data.json", JSON.stringify({ accounts: { work: { hidden: true } } }))
    ;[, accts] = await api("GET", "claude-code/accounts")
    check("claude accounts: a hidden one isn't read", accts.length === 1 && accts[0].id === "default", accts)
    fs.rmSync(path.join(VAULT, ".vaultite/plugins/claude-code/data.json"))
    const fresh = path.join(tmp, "claude-lab")
    fs.mkdirSync(fresh); fs.writeFileSync(path.join(fresh, ".claude.json"), "{}")
    ;[, accts] = await api("GET", "claude-code/accounts")
    check("claude accounts: a sibling signed in but with no sessions yet is one", accts.some((a: Any) => a.id === "lab"), accts)
    fs.rmSync(fresh, { recursive: true })
    // (an account's folder holds Claude Code's settings, whose hooks it runs: never one the vault's writers can write)
    fs.mkdirSync(path.join(VAULT, "Notes/.cc"), { recursive: true })
    write(".vaultite/plugins/claude-code/data.json", JSON.stringify({ accounts: { lab: { dir: path.join(VAULT, "Notes/.cc") }, kit: { dir: tmp } } }))
    ;[, accts] = await api("GET", "claude-code/accounts")
    check("claude accounts: a folder the settings name is one, but never in the vault", !accts.some((a: Any) => a.id === "lab") && accts.some((a: Any) => a.id === "kit"), accts)
    fs.rmSync(path.join(VAULT, ".vaultite/plugins/claude-code/data.json"))
    fs.rmSync(path.join(VAULT, "Notes/.cc"), { recursive: true })
    fs.rmSync(WORK, { recursive: true })
  }
}
