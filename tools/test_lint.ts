// The repo's lint rules (.oxlintrc.json, tools/oxlint/vaultite.ts) on the real mistakes they were made for, each from
// its commit, and the ratchet's comparison (tools/ratchet/compare.ts).
import { check, exit, section, summary } from "./test/lib.ts"
import { compare } from "./ratchet/compare.ts"
import { type Finding, lint } from "./ratchet/lint.ts"
import { exportsNoOtherFileNames } from "./ratchet/exports.ts"
import { bentBar, styleRules } from "./bentbar.ts"
import fs from "node:fs"
import path from "node:path"
import * as z from "zod"
import { git, ROOT, vendoredDirs } from "./quality/files.ts"

const t0 = Date.now()
const rulesOf = (file: string, text: string) => lint(new Map([[file, text]]), false).map((f) => f.rule)
const fires = (rule: string, file: string, bad: string, good: string) => {
  check(`${rule} fires on the mistake`, rulesOf(file, bad).includes(rule), rulesOf(file, bad))
  check(`${rule} passes its fix`, !rulesOf(file, good).includes(rule), rulesOf(file, good))
}

await section("rules on past mistakes", () => {
  // b205569a typed the version reply by hand; the server's reply changed and 61ddf9551 had to fix the desktop app.
  fires("vaultite(no-unchecked-json)", "electron/main.ts",
    "fetch(u).then((r) => r.json()).then((j: { result?: { commit?: unknown } }) => String(j.result?.commit ?? \"\"))",
    "import * as z from \"zod\"\nconst Reply = z.object({ commit: z.string() })\nfetch(u).then((r) => r.json()).then((j) => Reply.parse(j).commit)")
  // aed5befa cast the cloud reply; 6f96b575 found its terms weren't always strings.
  fires("vaultite(no-cast)", "electron/dictation.ts",
    "const c = (r.ok ? await r.json() : {}) as Partial<Cloud> & { why?: string }",
    "const c = Cloud.partial().parse(r.ok ? await r.json() : {})")
  // dd2d9dbe slept 800 ms for a fade; on a busy machine it wasn't enough (875dcea8).
  fires("vaultite(no-sleep)", "web/qa/barfade.mjs",
    "await setLook({ fileBarFade: \"off\", translucency: 80 }); await wait(800)",
    "await setLook({ fileBarFade: \"off\", translucency: 80 }); await page.waitForFunction(() => !document.getAnimations().length)")
  check("a member wait() for a state isn't a sleep", !rulesOf("web/qa/x.mjs", "await ui.toast.wait(\"Saved\")").includes("vaultite(no-sleep)"))
  check("a member wait(ms) is", rulesOf("web/qa/x.mjs", "await page.wait(500)").includes("vaultite(no-sleep)"))
  fires("vaultite(disable-reason)", "web/src/x.tsx",
    "// eslint-disable-next-line react-hooks/exhaustive-deps\nconst a = 1",
    "// eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per pane: its id never changes\nconst a = 1")
  fires("eslint(no-console)", "plugins/core/companion/jobs.ts",
    "try { await go() } catch (e) { console.error(`companion: jobs: trust:`, e) }",
    "try { await go() } catch (e) { log.error(\"companion: jobs: trust\", { error: e }) }")
  check("console stays allowed in tools", !rulesOf("tools/x.ts", "console.log(1)").includes("eslint(no-console)"))
  fires("vaultite(no-node-module-mock)", "tools/test/x.ts", "mock.module(\"node:fs\", {})", "const fs = fakeFs()")
  // 48f09102 cut paragraphs like this one to 2 lines by hand, across 100 files.
  fires("vaultite(comment-length)", "core/grants.ts",
    "// What a plugin may write outside .vaultite/ on its own (core/writegate.ts): its manifest's `writes` declares where and\n// why, and the user answers once per plugin, kept in .vaultite/grants.json ({\"activity\": {\"Recaps\": \"allowed\"}}).\n// \"ask\": a write wanted it before the user was asked, so the app asks; \"not now\": asked, and not given.\nexport const a = 1",
    "// A plugin's writes outside .vaultite/ need the user's yes, once per plugin (core/writegate.ts).\nexport const a = 1")
  check("comment-lines counts each line, not directives", rulesOf("core/x.ts", "// a\n// b\n// oxlint-disable-next-line no-console -- why\nconst a = 1").filter((r) => r === "vaultite(comment-lines)").length === 2)
  check("a trailing comment doesn't join the lines above", !rulesOf("core/x.ts", "// a\n// b\nconst a = 1 // c").includes("vaultite(comment-length)"))
  fires("vaultite(no-title-attr)", "web/src/components/X.tsx", "export const X = () => <button title=\"Close\" />", "export const X = () => <button data-tip=\"Close\" />")
  fires("vaultite(no-void-run)", "web/src/App.tsx",
    "registerCommands([{ id: \"file:new\", name: \"Create new note\", run: () => void newNote() }])",
    "registerCommands([{ id: \"file:new\", name: \"Create new note\", run: () => newNote() }])")
  fires("vaultite(git-env)", "tools/test/x.ts", "execFileSync(\"git\", [\"init\"], { cwd: dir })", "execFileSync(\"git\", [\"init\"], { cwd: dir, env: gitEnv() })")
  fires("typescript(no-explicit-any)", "core/x.ts", "let a: any = 1", "let a: number = 1")
})

const f = (rule: string, text: string, weight = 1, file = "a.ts"): Finding => ({ rule, file, line: 1, text, weight, message: "" })

section("bent bars (npm run check)")
const bent = (text: string, css = true) => styleRules(text, css).filter((r) => bentBar(r.rule)).length
check("an inset shadow in a rounded box is bent", bent(".c { border-radius: 6px; box-shadow: inset 3px 0 0 var(--c); }") === 1)
check("a marked box isn't", !bent(".c { --mark: var(--c); --mark-tint: 12%; }"))
check("a class list with rounded and border-l-3 is bent", bent("<div className=\"rounded-[6px] border-l-[3px] px-2\" />", false) === 1)
check("a style object with borderRadius and an inset bar is", bent("\".x\": { borderRadius: \"8px\", boxShadow: \"inset 2px 0 0 var(--c)\" },", false) === 1)
check("square left corners aren't", !bent(".c { border-left: 3px solid; border-radius: 0 6px 6px 0; }") && !bent("<p className=\"rounded-r-[6px] border-l-2\" />", false))
check("a hairline isn't a bar", !bent("<p className=\"rounded-tl-[8px] border-l-[0.5px]\" />", false))
check("a quote's straight bar isn't", !bent("blockquote { border-left: 3px solid var(--notes); padding-left: 14px; }"))
check("rules apart aren't one", !bent(".a { border-left: 3px solid; }\n.b { border-radius: 6px; }"))
check("a comment isn't a rule", !bent("/* border-left: 3px; border-radius: 6px; */ .a { color: red; }"))

section("vendored code")
const ignored = z.object({ ignorePatterns: z.array(z.string()) }).parse(JSON.parse(fs.readFileSync(path.join(ROOT, ".oxlintrc.json"), "utf8"))).ignorePatterns
for (const dir of vendoredDirs(git(["ls-files"]).split("\n"))) check(`lint leaves ${dir} as released`, ignored.includes(`${dir}**`), ignored)

section("ratchet")
check("a new finding grows its rule", compare([], [f("r", "x")]).map((g) => g.rule).join() === "r")
check("code moved to another file isn't new", !compare([f("r", "x", 1, "a.ts")], [f("r", "x", 1, "b.ts")]).length)
check("fewer findings pass", !compare([f("r", "x"), f("r", "y")], [f("r", "x")]).length)
const lines = "eslint(max-lines)"
check("a file over the limit may grow", !compare([f(lines, "", 100)], [f(lines, "", 120)]).length)
check("a split may leave pieces over the limit, less past it in all", !compare([f(lines, "", 900, "a.ts")], [f(lines, "", 50, "a.ts"), f(lines, "", 60, "b.ts")]).length)
check("a new file over the limit grows it", compare([], [f(lines, "", 20, "b.ts")]).length === 1)
check("only what's new is listed", compare([f("r", "x")], [f("r", "x"), f("r", "y")])[0]?.added.map((a) => a.text).join() === "y")

section("exports no other file names")
const named = (files: Record<string, string>) => exportsNoOtherFileNames(new Map(Object.entries(files))).map((x) => x.text).join(", ")
check("one only its own file uses, and one nothing uses", named({ "core/a.ts": "export const lonely = 1\nexport function unused() { return lonely }\nexport const shared = 2\n", "core/b.ts": "import { shared } from './a.ts'\n" }) === "core/a.ts: lonely, core/a.ts: unused")
check("types, classes and a listed export count; a re-export and a default don't", named({ "core/a.ts": "export type T = 1\nexport class C {}\nconst x = 1, y = 2\nexport { x, y as z }\nexport { q } from './b.ts'\nexport default x\n", "core/b.ts": "export const q = 1\n" }) === "core/a.ts: T, core/a.ts: C, core/a.ts: x, core/a.ts: z")
check("the plugin API's files are left alone", named({ "core/plugins.ts": "export const forPlugins = 1\n", "core/agents.ts": "export const forAgents = 1\n", "web/src/api.ts": "export const forTheWeb = 1\n" }) === "")
check("a plugin's entry and the modules its manifest exports are left alone", named({ "plugins/core/logs/plugin.ts": "export const load = 1\n", "plugins/core/logs/manifest.json": '{"exports": ["types"]}', "plugins/core/logs/types.ts": "export type Row = 1\n", "plugins/core/logs/rows.ts": "export const inner = 1\n" }) === "plugins/core/logs/rows.ts: inner")
check("a .d.ts and released code name things; neither they nor made-up plugins are held to it", named({ "web/src/a.ts": "export type Bridge = 1\nexport const hook = 1\n", "web/src/globals.d.ts": "import type { Bridge } from './a'\nexport type Ambient = Bridge\n",
  "tools/test/kdbx/upstream/x.js": "hook()", "tools/fixtures/lighthouse/tally.ts": "export const Made = 1\n" }) === "")
check("a new one grows the count, and its message names the two fixes", (() => {
  const was = exportsNoOtherFileNames(new Map([["core/a.ts", "export const a = 1\n"]])), now = exportsNoOtherFileNames(new Map([["core/a.ts", "export const a = 1\nexport const b = 2\n"]]))
  const [g] = compare(was, now)
  return g?.added.map((x) => x.text).join() === "core/a.ts: b" && /drop `export`/.test(g.message) && /delete it/.test(g.message) && !compare(now, was).length
})())

await exit(summary("lint", t0))
