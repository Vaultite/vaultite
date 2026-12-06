import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import type { Any, VaultTest } from "./harness.ts"
import { modesEnforced } from "../lib.ts"
import { tidy } from "../../../core/bundles.ts"
import { officialRepos, standIn } from "../official.ts"
import { gitEnv } from "../../../core/gitenv.ts"

export default async ($: VaultTest) => {
  const { ON, VAULT, api, app, check, exists, read, write, writeWs } = $
  let s: Any
  // Days (tools/fixtures/bundles/days): a made-up bundle installing Vaultite's own plugins, as Life OS (the directory's) does.
  fs.cpSync(path.join(import.meta.dirname, "..", "..", "fixtures", "bundles", "days"), path.join(VAULT, ".vaultite/bundles/days"), { recursive: true })
  // Bundles (core/bundles.ts): applying is small edits that leave unrelated keys alone, and restoring is a round trip.
  {
    const conf = (name: string) => { try { return JSON.parse(read(`.vaultite/${name}.json`)) } catch { return null } }
    const setConf = (name: string, o: unknown) => write(`.vaultite/${name}.json`, JSON.stringify(o))
    // Its plugins (Activity off) and pins are put back at the end: the areas after it need them.
    const pluginsBefore = conf("plugins"), pagesBefore = conf("pages"), editorBefore = conf("editor")
    setConf("plugins", { disabled: ["clipper"], enabled: ON, updatesOff: ["lighthouse"], custom: 1 })
    setConf("appearance", { theme: "light", textFont: "Georgia", scheme: "nord", tabBar: false })
    setConf("editor", { tabSize: 2, propertiesInDocument: "source" })
    setConf("pages", { pinned: ["People/Alice Park.md", "Dashboards/People.md"] })
    setConf("plugins/page-preview/data", { delay: 300 })
    await api("PATCH", "config/plugin/terminal", { allowRemote: true })
    for (const f of ["sidebars", "hotkeys"]) { try { fs.unlinkSync(path.join(VAULT, `.vaultite/${f}.json`)) } catch { /* none */ } }
    const desk = { name: "Desk", sidebars: { left: ["files:files"], right: [], collapsed: [] }, pinned: ["People/Alice Park.md", "Dashboards/People.md"] }
    writeWs({ workspaces: [desk] })
    const NAMES = ["plugins", "appearance", "editor", "pages", "sidebars", "hotkeys", "plugins/page-preview/data", "plugins/terminal/data", "plugins/history/data", "plugins/activity/data"]
    const before = Object.fromEntries(NAMES.map((n) => [n, conf(n)]))
    const slot1 = async () => (await api("GET", "workspaces"))[1].workspaces[0]
    const deskBefore = await slot1()

    let [code, r] = await api("GET", "bundles")
    check("bundles: the app's four, readable, Standard first and the default", r.bundles.filter((b: Any) => b.source === "app").map((b: Any) => b.id).join() === "standard,zen,research,browser" &&
      r.bundles.every((b: Any) => !b.problems.length || b.source !== "app") && r.default === "standard", r.bundles.map((b: Any) => [b.id, b.problems]))
    const LIFE = "Dashboards/Today.md,Dashboards/Home.md,Dashboards/People.md,Dashboards/Health.md,Dashboards/Learning.md,Dashboards/Projects.md,People/Alice Park.md"
    // (the pages of the plugins it installs are known once they are)
    const PREVIEWED = "Dashboards/Home.md,Dashboards/People.md,People/Alice Park.md"
    ;[code, r] = await api("GET", "bundles/days?workspace=1")
    const plan = r.plan
    check("bundles: the preview says what changes", code === 200 && plan.plugins.off.includes("machines") && plan.settings.some((s: Any) => s.plugin === "page-preview" && s.key === "trigger" && s.to === "hover") &&
      plan.pins.list.join() === PREVIEWED && plan.pins.workspace?.join() === plan.pins.list.join() && plan.panels.workspace === 1 &&
      plan.files.add.includes("Dashboards/Home.md") && plan.editor.some((c: Any) => c.change === "editor:propertiesInDocument" && c.from === "source" && c.to === null) && !plan.empty, plan)
    ;[code, r] = await api("POST", "bundles/days/apply", { workspace: 1 })
    check("bundles: one installing a plugin asks first (it runs code)", code === 409 && r.error.includes("Books"), [code, r])
    // (Books and others moved out of the app: Days installs them from a made-up Vaultite/plugins here)
    const github = process.env.VAULTITE_GITHUB
    process.env.VAULTITE_GITHUB = officialRepos(path.join($.tmp, "official"))
    ;[code, r] = await api("POST", "bundles/days/apply", { workspace: 1, allowCode: true })
    check("bundles: apply", code === 200 && r.applied === "Days", r)
    check("bundles: a plugin it installs is installed from Vaultite's plugins, on and allowed here", exists(".vaultite/plugins/books/manifest.json") &&
      conf("plugins-lock")?.books?.source === "Vaultite/plugins/books" && !!app.vaultPlugins.trust.approved("books", app.vaultPlugins.found.get("books")?.digest ?? { content: "", files: {} }), conf("plugins-lock"))
    if (github === undefined) delete process.env.VAULTITE_GITHUB; else process.env.VAULTITE_GITHUB = github
    const pj = conf("plugins"), look = conf("appearance")
    check("bundles: plugins.json keeps its other keys", pj.updatesOff?.[0] === "lighthouse" && pj.custom === 1 && pj.enabled.includes("today") && !pj.enabled.includes("machines") && pj.enabled.includes("books"), pj)
    check("bundles: appearance is the bundle's whole look but the user's own (theme, colours, fonts: left alone); one it sets to the default is removed", !("tabBar" in look) &&
      look.theme === "light" && look.textFont === "Georgia" && look.scheme === "nord" && look.density === "comfortable", look)
    check("bundles: the editor's settings: one it sets to the default is removed, the others kept", JSON.stringify(conf("editor")) === JSON.stringify({ tabSize: 2 }), conf("editor"))
    check("bundles: a plugin's settings: the key set, the others kept", JSON.stringify(conf("plugins/page-preview/data")) === JSON.stringify({ delay: 300, trigger: "hover" }), conf("plugins/page-preview/data"))
    check("bundles: pins are the bundle's, then the user's own", conf("pages").pinned.join() === LIFE, conf("pages"))
    check("bundles: its dashboard is added", exists("Dashboards/Home.md") && read("Dashboards/Home.md").includes("```base"))
    check("bundles: sidebars.json is the bundle's", JSON.stringify(conf("sidebars").left) === JSON.stringify(["search:search", "pages:pages", "files:files"]), conf("sidebars"))
    let d = await slot1()
    check("bundles: the current workspace follows: its own panels go, its pins get the same edits, the rest stays", d.name === "Desk" && !d.sidebars && d.pinned?.join() === LIFE, d)
    ;[, s] = await api("GET", "state")
    check("bundles: /api/state says what can be restored", s.bundles?.previous?.name === "Days" && s.bundles.onboarding === false, s.bundles)
    ;[, r] = await api("GET", "bundles/days?workspace=1")
    check("bundles: applied again it changes nothing", r.plan.empty === true, r.plan)
    // A vault that applied one of the bundles folded into others since has the one it's in now.
    const prevFile = read(".vaultite/bundles/previous.json"), appliedFile = read(".vaultite/bundles/applied.json")
    write(".vaultite/bundles/previous.json", JSON.stringify({ ...JSON.parse(prevFile), bundle: "minimal", name: "Minimal" }))
    write(".vaultite/bundles/standard/bundle.json", JSON.stringify({ name: "Standard" }))
    tidy(app.vault)
    const moved = JSON.parse(read(".vaultite/bundles/previous.json"))
    check("bundles: tidied, a folded bundle applied is the one it's in, and one of the user's under the app's id moves", moved.bundle === "standard" && moved.name === "Standard" &&
      moved.config && !exists(".vaultite/bundles/standard") && exists(".vaultite/bundles/standard-2/bundle.json"), [moved.bundle, moved.name])
    // One applied while it was the app's, in the directory since (Life OS): its setup and records stay, and imported from
    // there it takes its id, so it's the one in use again.
    for (const [f, text] of [["previous", prevFile], ["applied", appliedFile]]) write(`.vaultite/bundles/${f}.json`, JSON.stringify({ ...JSON.parse(text), bundle: "life-os", name: "Life OS" }))
    tidy(app.vault)
    check("bundles: tidied, one that left the app stays as it was", JSON.parse(read(".vaultite/bundles/previous.json")).bundle === "life-os" && JSON.parse(read(".vaultite/bundles/applied.json")).bundle === "life-os")
    const days = JSON.parse((await api("GET", "bundles/days/export?all=1"))[1])
    ;[code, r] = await api("POST", "bundles/import", { ...days, id: "life-os", files: { ...days.files, "bundle.json": { name: "Life OS", from: `Vaultite/plugins/bundles/life-os@${"a".repeat(40)}` } } })
    const life = (await api("GET", "bundles"))[1].bundles.find((b: Any) => b.id === "life-os")
    check("bundles: imported from the directory, it's the one in use", code === 200 && r.bundle?.id === "life-os" && life?.source === "vault" && !!life.applied && life.modified === false, [code, r?.bundle?.id, life])
    await api("DELETE", "bundles/life-os")
    write(".vaultite/bundles/applied.json", appliedFile)
    write(".vaultite/bundles/previous.json", JSON.stringify({ ...JSON.parse(prevFile), bundle: "everything", name: "Everything" }))
    tidy(app.vault)
    check("bundles: tidied, one that's gone stays as it was (restore still works)", JSON.parse(read(".vaultite/bundles/previous.json")).bundle === "everything")
    const stray = path.join(VAULT, "..", "Stray.json"), prevWas = JSON.parse(prevFile)
    fs.writeFileSync(stray, "[]")
    write(".vaultite/bundles/previous.json", JSON.stringify({ ...prevWas, config: { ...prevWas.config, "../../Stray": {} }, absent: [...prevWas.absent, "../../Stray"] }))
    fs.rmSync(path.join(VAULT, ".vaultite/bundles/standard-2"), { recursive: true })
    ;[code, r] = await api("POST", "bundles/restore")
    check("bundles: restore", code === 200 && r.restored === "Days" && r.trashed.includes("Dashboards/Home.md"), r)
    check("bundles: restore touches only the app's settings files, whatever previous.json names", fs.existsSync(stray))
    fs.rmSync(stray, { force: true })
    const after = Object.fromEntries(NAMES.map((n) => [n, conf(n)]))
    check("bundles: apply then restore is a round trip (every settings file as it was, absent ones absent)", JSON.stringify(after) === JSON.stringify(before),
      NAMES.filter((n) => JSON.stringify(after[n]) !== JSON.stringify(before[n])).map((n) => [n, before[n], after[n]]))
    d = await slot1()
    check("bundles: the workspace is as it was", JSON.stringify({ n: d.name, s: d.sidebars, p: d.pinned }) === JSON.stringify({ n: deskBefore.name, s: deskBefore.sidebars, p: deskBefore.pinned }), [d, deskBefore])
    check("bundles: the dashboard it added is in the trash, and nothing to restore any more", !exists("Dashboards/Home.md") && !exists(".vaultite/bundles/previous.json"))
    ;[code] = await api("POST", "bundles/restore")
    check("bundles: restore twice is a 404", code === 404, code)
    // One turning Workspaces on (Browser) changes the workspace the window goes to then: its own panels would show instead.
    {
      const plugins = conf("plugins")
      setConf("plugins", { ...plugins, enabled: ((plugins.enabled ?? []) as string[]).filter((id) => id !== "workspaces") })
      write(".vaultite/bundles/spaces/bundle.json", JSON.stringify({ name: "Spaces" }))
      write(".vaultite/bundles/spaces/plugins.json", JSON.stringify({ enabled: ["workspaces"] }))
      write(".vaultite/bundles/spaces/sidebars.json", JSON.stringify({ left: ["tabs:tabs"], right: [], collapsed: [] }))
      const planned = (await api("GET", "bundles/spaces"))[1].plan
      check("bundles: turning Workspaces on, the first in use is the one it changes (no device's pick)", planned.workspace === 1 && planned.panels.workspace === 1, planned.panels)
      ;[code] = await api("POST", "bundles/spaces/apply", { landing: 1 })
      d = await slot1()
      check("bundles: the workspace the window goes to drops its own panels", code === 200 && !d.sidebars && conf("sidebars")?.left?.join() === "tabs:tabs", [code, d.sidebars])
      ;[code] = await api("POST", "bundles/restore")
      d = await slot1()
      check("bundles: restored, Workspaces off and its panels back", code === 200 && JSON.stringify(d.sidebars) === JSON.stringify(deskBefore.sidebars) && !((conf("plugins").enabled ?? []) as string[]).includes("workspaces"), [d.sidebars, conf("plugins")])
      fs.rmSync(path.join(VAULT, ".vaultite/bundles/spaces"), { recursive: true })
      setConf("plugins", plugins)
    }
    // A snippet a bundle brings (an imported one's serif titles) goes off in another; the user's own stay.
    const lookThen = conf("appearance")
    write(".vaultite/bundles/serif/bundle.json", JSON.stringify({ name: "Serif", from: "alice/serif" }))
    write(".vaultite/bundles/serif/appearance.json", JSON.stringify({ snippets: ["Serif titles"] }))
    write(".vaultite/bundles/serif/snippets/Serif titles.css", "h1 { font-family: serif; }\n")
    setConf("appearance", { ...lookThen, snippets: ["Serif titles", "Wide lines"] })
    const snipsTo = async (id: string) => (await api("GET", `bundles/${id}`))[1].plan.appearance.find((c: Any) => c.key === "snippets")
    const toStandard = await snipsTo("standard"), toSerif = await snipsTo("serif")
    check("bundles: another bundle turns off a bundle's snippet, keeping the user's", JSON.stringify(toStandard?.to) === JSON.stringify(["Wide lines"]), toStandard)
    check("bundles: a bundle's own snippet stays on with it", (toSerif?.to ?? ["Serif titles", "Wide lines"]).join() === "Serif titles,Wide lines", toSerif)
    fs.rmSync(path.join(VAULT, ".vaultite/bundles/serif"), { recursive: true })
    // A restyle (only appearance.json) changes the keys it names, never another bundle's snippet.
    write(".vaultite/bundles/glassy/bundle.json", JSON.stringify({ name: "Glassy" }))
    write(".vaultite/bundles/glassy/appearance.json", JSON.stringify({ translucent: true }))
    const restyle = (await api("GET", "bundles/glassy"))[1].plan?.appearance ?? []
    check("bundles: a restyle sets only its own keys, other bundles' snippets kept", restyle.length === 1 && restyle[0].key === "translucent", restyle)
    fs.rmSync(path.join(VAULT, ".vaultite/bundles/glassy"), { recursive: true })
    setConf("appearance", lookThen)

    // A bundle of the user's that brings a vault plugin (runs code) and tries to set a `local` setting.
    write(".vaultite/bundles/coder/bundle.json", JSON.stringify({ name: "Coder" }))
    write(".vaultite/bundles/coder/plugins.json", JSON.stringify({ enabled: ["hello"] }))
    write(".vaultite/bundles/coder/plugins/hello/manifest.json", JSON.stringify({ id: "hello", name: "Hello", description: "Says hello", category: "other" }))
    write(".vaultite/bundles/coder/plugins/terminal/data.json", JSON.stringify({ allowRemote: false, allowUsers: ["x@example.com"] }))
    ;[code, r] = await api("GET", "bundles/coder")
    check("bundles: a local setting is skipped, never set", r.plan.skipped.length === 2 && !r.plan.settings.length && r.plan.code[0]?.id === "hello", r.plan)
    ;[code, r] = await api("POST", "bundles/coder/apply", {})
    check("bundles: code needs allowCode", code === 409 && !exists(".vaultite/plugins/hello/manifest.json"), [code, r])
    ;[code] = await api("POST", "bundles/coder/apply", { allowCode: true })
    check("bundles: with allowCode, the vault plugin is copied in and turned on", code === 200 && exists(".vaultite/plugins/hello/manifest.json") && conf("plugins").enabled.includes("hello") &&
      (await api("GET", "config/plugin/terminal"))[1].allowRemote === true, conf("plugins"))
    const hello = ((await api("GET", "plugins"))[1] as Any[]).find((p) => p.id === "hello")
    check("bundles: a vault plugin it brought with allowCode is allowed on this machine", hello?.loaded && !hello.approval, hello)
    ;[code] = await api("POST", "bundles/restore")
    check("bundles: restored, the plugin is off and its folder in the trash", code === 200 && !exists(".vaultite/plugins/hello") && !(conf("plugins").enabled ?? []).includes("hello"), conf("plugins"))

    // Save the current setup, export, import, delete.
    ;[code, r] = await api("POST", "bundles", { name: "My desk", workspace: 1 })
    const saved = (f: string) => { try { return JSON.parse(read(`.vaultite/bundles/my-desk/${f}`)) } catch { return null } }
    check("bundles: save writes the user's bundle", code === 200 && r.bundle.id === "my-desk" && saved("bundle.json")?.name === "My desk", r)
    check("bundles: saved: plugins, the workspace's pins, settings that differ from their defaults, never local ones", saved("plugins.json")?.disabled?.includes("clipper") &&
      saved("pages.json")?.pinned?.join() === deskBefore.pinned.join() && saved("plugins/page-preview/data.json")?.delay === 300 && saved("plugins/terminal/data.json") === null &&
      "tabBar" in (saved("appearance.json") ?? {}) && !("scheme" in saved("appearance.json")) && !("textFont" in saved("appearance.json")) && saved("hotkeys.json") === null,
      fs.readdirSync(path.join(VAULT, ".vaultite/bundles/my-desk"), { recursive: true }))
    check("bundles: saved, the editor's settings the app's bundles set and the user's own", JSON.stringify(saved("editor.json")) === JSON.stringify({ tabSize: 2, propertiesInDocument: "source" }), saved("editor.json"))
    ;[, r] = await api("GET", "bundles/my-desk/share")
    check("bundles: sharing lists the editor's settings, to leave out", r.items.some((x: Any) => x.path === "editor.json" && x.kind === "settings" && x.on && x.keys.includes("tabSize")), r.items)
    ;[code, r] = await api("GET", "bundles/my-desk/export")
    const exported = JSON.parse(r)
    check("bundles: export is one JSON file", code === 200 && exported.vaultite === "bundle" && exported.files["plugins.json"].disabled.includes("clipper"), exported)
    ;[code, r] = await api("POST", "bundles/import/preview", { file: exported, workspace: 1 })
    check("bundles: an import's preview: the bundle as it would be added, its plan, nothing written", code === 200 && r.bundle?.id === "my-desk-2" && !!r.plan && r.replaces === null &&
      r.file?.vaultite === "bundle" && !exists(".vaultite/bundles/my-desk-2"), [code, r?.bundle?.id, r?.replaces])
    ;[code, r] = await api("POST", "bundles/import", { file: r.file })
    check("bundles: import adds it under a free id", code === 200 && r.bundle.id === "my-desk-2" && exists(".vaultite/bundles/my-desk-2/pages.json"), r)
    const fromRepo = { ...exported, files: { ...exported.files, "bundle.json": { name: "Shared desk", from: "alice/desk" } } }
    const first = (await api("POST", "bundles/import", fromRepo))[1]
    ;[code, r] = await api("POST", "bundles/import/preview", fromRepo)
    check("bundles: one from a repository the user has replaces theirs", code === 200 && r.replaces === first.bundle?.id && r.bundle.id === first.bundle?.id, [first.bundle?.id, r.replaces])
    await api("DELETE", `bundles/${first.bundle?.id}`)
    ;[code, r] = await api("POST", "bundles/import", { vaultite: "bundle", files: { "../x.json": "{}" } })
    check("bundles: an import with a bad path is refused", code === 400, [code, r])
    ;[code] = await api("DELETE", "bundles/my-desk-2")
    check("bundles: delete one of yours (to the trash)", code === 200 && !exists(".vaultite/bundles/my-desk-2"))
    ;[code] = await api("DELETE", "bundles/zen")
    check("bundles: the app's can't be deleted", code === 400, code)

    // Sharing leaves out what's the user's own: a page with their text, pins to their notes.
    write(".vaultite/bundles/my-desk/Dashboards/Desk.md", "---\ntype: dashboard\n---\n\nPlans for Bob's party\n\n```block-inbox\n```\n")
    write(".vaultite/bundles/my-desk/Dashboards/Plain.md", "---\ntype: dashboard\n---\n\n## Today\n\n```block-inbox\n```\n")
    ;[code, r] = await api("GET", "bundles/my-desk/share")
    const item = (f: string) => r.items?.find((x: Any) => x.path === f)
    check("bundles: share lists the parts, the user's own off", code === 200 && item("Dashboards/Desk.md")?.own && !item("Dashboards/Desk.md").on &&
      item("Dashboards/Plain.md")?.on && item("plugins/page-preview/data.json")?.keys?.includes("delay") && r.dropped.join() === "People/Alice Park.md", r)
    let out = JSON.parse((await api("GET", "bundles/my-desk/export"))[1])
    check("bundles: shared, it's without them: the pin to a note of the user's is taken out, the app's page kept", !out.files["Dashboards/Desk.md"] &&
      !!out.files["Dashboards/Plain.md"] && out.files["pages.json"].pinned.join() === "Dashboards/People.md", Object.keys(out.files))
    out = JSON.parse((await api("POST", "bundles/my-desk/export", { include: ["Dashboards/Desk.md"], leave: ["plugins/page-preview/data.json"] }))[1])
    check("bundles: what's sent can be chosen", !!out.files["Dashboards/Desk.md"] && !out.files["plugins/page-preview/data.json"], Object.keys(out.files))
    out = JSON.parse((await api("GET", "bundles/my-desk/export?all=1"))[1])
    check("bundles: all of it, as kept (a delete's Undo)", !!out.files["Dashboards/Desk.md"] && out.files["pages.json"].pinned.includes("People/Alice Park.md"), Object.keys(out.files))

    // Files that aren't text (an image) go in and out as their bytes; one that can't be read is listed, saying why.
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0x00, 0xfe, 0x01])
    write(".vaultite/bundles/pics/bundle.json", JSON.stringify({ name: "Pics" }))
    fs.mkdirSync(path.join(VAULT, ".vaultite/bundles/pics/Lighthouse"), { recursive: true })
    fs.writeFileSync(path.join(VAULT, ".vaultite/bundles/pics/Lighthouse/lamp.png"), png)
    ;[code, r] = await api("GET", "bundles")
    check("bundles: one with an image is listed, readable", r.bundles.some((b: Any) => b.id === "pics" && !b.problems.length), r.bundles.map((b: Any) => [b.id, b.problems]))
    ;[code, r] = await api("GET", "bundles/pics/export")
    const pics = JSON.parse(r)
    check("bundles: export keeps an image's bytes", Buffer.from(pics.files["Lighthouse/lamp.png"]?.base64 ?? "", "base64").equals(png), pics.files)
    ;[code, r] = await api("POST", "bundles/import", pics)
    check("bundles: import writes them back", code === 200 && fs.readFileSync(path.join(VAULT, `.vaultite/bundles/${r.bundle?.id}/Lighthouse/lamp.png`)).equals(png), [code, r])
    await api("DELETE", `bundles/${r.bundle?.id}`)
    ;[code] = await api("POST", "bundles/pics/apply", {})
    check("bundles: applied, the image is in the vault as it was", code === 200 && fs.readFileSync(path.join(VAULT, "Lighthouse/lamp.png")).equals(png), code)
    ;[code, r] = await api("POST", "bundles/restore")
    check("bundles: restored, the image unchanged goes to the trash", code === 200 && !exists("Lighthouse/lamp.png") && r.trashed.includes("Lighthouse/lamp.png"), r)

    // A guide: listed, labelled in the plan, skippable like any file; one it doesn't hold is a problem.
    write(".vaultite/bundles/guided/bundle.json", JSON.stringify({ name: "Guided", guide: "Guides/How Guided works.md" }))
    write(".vaultite/bundles/guided/Guides/How Guided works.md", "How it works.\n")
    write(".vaultite/bundles/unguided/bundle.json", JSON.stringify({ name: "Unguided", guide: "Guides/Gone.md" }))
    ;[code, r] = await api("GET", "bundles")
    const guided = r.bundles.find((b: Any) => b.id === "guided"), unguided = r.bundles.find((b: Any) => b.id === "unguided")
    check("bundles: its guide is listed", guided?.guide === "Guides/How Guided works.md" && !guided.problems.length && r.bundles.find((b: Any) => b.id === "zen")?.guide, guided)
    check("bundles: a guide it doesn't hold is a problem", unguided?.guide === null && /guide/.test(unguided.problems.join()), unguided)
    ;[code, r] = await api("GET", "bundles/guided")
    check("bundles: the plan names its guide", r.plan.changes.some((c: Any) => c.id === "file:Guides/How Guided works.md" && /guide/.test(c.label)), r.plan.changes)
    ;[code] = await api("POST", "bundles/guided/apply", { skip: ["file:Guides/How Guided works.md"] })
    check("bundles: its guide can be left out", code === 200 && !exists("Guides/How Guided works.md"), code)
    await api("POST", "bundles/restore")
    ;[code, r] = await api("POST", "bundles/guided/apply", {})
    check("bundles: applied, the guide it added is what the app opens", code === 200 && r.open === "Guides/How Guided works.md", r.open)
    await api("POST", "bundles/restore")
    ;[code, r] = await api("POST", "bundles/guided/apply", { quiet: true })
    check("bundles: applied quiet (onboarding), it opens nothing", code === 200 && r.open === null && exists("Guides/How Guided works.md"), r.open)
    await api("POST", "bundles/restore")
    await api("DELETE", "bundles/pics")
    if (modesEnforced) {
      write(".vaultite/bundles/locked/bundle.json", JSON.stringify({ name: "Locked" }))
      fs.chmodSync(path.join(VAULT, ".vaultite/bundles/locked/bundle.json"), 0o000)
      ;[code, r] = await api("GET", "bundles")
      const locked = r.bundles.find((b: Any) => b.id === "locked")
      check("bundles: one that can't be read is listed with why", /can't be read/.test(locked?.problems?.[0] ?? ""), locked)
      ;[code] = await api("POST", "bundles/locked/apply", {})
      check("bundles: and isn't applied", code === 400, code)
      fs.chmodSync(path.join(VAULT, ".vaultite/bundles/locked/bundle.json"), 0o644)
      fs.rmSync(path.join(VAULT, ".vaultite/bundles/locked"), { recursive: true })
    }

    // A bundle of only the look and the new tab (its page a dashboard it brings), as the app's Save the
    // look made them: applied over any setup, plugins, panels and pins as they are.
    write("Dashboards/Lamp room.md", "---\ntype: dashboard\n---\n\n```block-inbox\n```\n")
    const lookBefore = conf("newtab"), appearanceBefore = conf("appearance")
    write(".vaultite/bundles/lamp-light/bundle.json", JSON.stringify({ name: "Lamp light", icon: "palette" }))
    write(".vaultite/bundles/lamp-light/appearance.json", JSON.stringify({ scheme: "nord" }))
    write(".vaultite/bundles/lamp-light/newtab.json", JSON.stringify({ page: "Dashboards/Lamp room.md", actions: ["file:new"] }))
    write(".vaultite/bundles/lamp-light/Dashboards/Lamp room.md", read("Dashboards/Lamp room.md"))
    fs.rmSync(path.join(VAULT, "Dashboards/Lamp room.md"))
    write(".vaultite/bundles/frosted/bundle.json", JSON.stringify({ name: "Frosted" }))
    write(".vaultite/bundles/frosted/appearance.json", JSON.stringify({ translucent: true, translucentPages: true }))
    const listed = (await api("GET", "bundles"))[1].bundles, lamp = listed.find((b: Any) => b.id === "lamp-light"), frosted = listed.find((b: Any) => b.id === "frosted")
    check("bundles: a picture is drawn from its sketch: its scheme, glass, the window as it is", lamp.scheme === "nord" && lamp.shape.glass === null && lamp.shape.tabBar === null &&
      lamp.panels === null && !("preview" in lamp) && frosted.kind === "look" && frosted.shape.glass === "pages", [lamp, frosted])
    // Saved bundles' screenshots from before (core/migrations.ts): gone, the rest kept.
    for (const f of ["preview.png", "preview-dark.png"]) fs.writeFileSync(path.join(VAULT, ".vaultite/bundles/frosted", f), "png")
    const { DONE, migrate } = await import("../../../core/migrations.ts")
    $.vault.patchConfig("migrations", { done: DONE.filter((d) => d !== "bundle-pictures-out-2026-11") })
    await migrate($.vault, false)
    check("bundles: saved ones' screenshots from before are taken out", !exists(".vaultite/bundles/frosted/preview.png") && !exists(".vaultite/bundles/frosted/preview-dark.png") &&
      exists(".vaultite/bundles/frosted/appearance.json"))
    fs.rmSync(path.join(VAULT, ".vaultite/bundles/frosted"), { recursive: true })
    setConf("appearance", { ...appearanceBefore, scheme: "dracula" })
    ;[code, r] = await api("GET", "bundles/lamp-light")
    check("bundles: only the look's plan: the scheme and the new tab's page, built in as it brings it; plugins and pins untouched", r.bundle.on === null &&
      r.plan.appearance.some((c: Any) => c.key === "scheme" && c.to === "nord") && r.plan.newtab.some((c: Any) => c.key === "page" && c.to === "Dashboards/Lamp room.md") &&
      r.plan.pins === null && !r.plan.plugins.on.length && !r.plan.plugins.off.length && !r.plan.panels.changed, r.plan)
    ;[code] = await api("POST", "bundles/lamp-light/apply", {})
    check("bundles: applied, the new tab shows its page", code === 200 && conf("newtab")?.page === "Dashboards/Lamp room.md" && conf("appearance")?.scheme === "nord" &&
      exists("Dashboards/Lamp room.md"), conf("newtab"))
    ;[code] = await api("POST", "bundles/restore")
    check("bundles: restored, the new tab as it was", code === 200 && !conf("newtab")?.page && conf("appearance")?.scheme === "dracula", conf("newtab"))
    await api("DELETE", "bundles/lamp-light")
    if (lookBefore) setConf("newtab", lookBefore); else fs.rmSync(path.join(VAULT, ".vaultite/newtab.json"), { force: true })
    setConf("appearance", appearanceBefore)

    // Plugins the user added (the vault's, on) that a bundle doesn't name: listed and left alone, or off too with
    // offAdded, which restore undoes.
    const pluginsHere = read(".vaultite/plugins.json")
    ;[code] = await api("POST", "bundles/coder/apply", { allowCode: true })
    ;[, r] = await api("GET", "bundles/standard")
    check("bundles: a plugin you added that it doesn't name is listed, left alone", code === 200 && r.plan.plugins.added.includes("hello") && !r.plan.plugins.off.includes("hello"), r.plan.plugins)
    ;[code] = await api("POST", "bundles/standard/apply", { offAdded: true })
    check("bundles: with offAdded, it's turned off too", code === 200 && !(conf("plugins").enabled ?? []).includes("hello"), conf("plugins"))
    ;[code] = await api("POST", "bundles/restore")
    check("bundles: restored, it's on again", code === 200 && conf("plugins").enabled.includes("hello"), conf("plugins"))
    await api("POST", "ops/plugin.uninstall", { id: "hello" })
    write(".vaultite/plugins.json", pluginsHere)

    // A plugin in both of plugins.json's lists (its default changed since): switching it leaves it in one, and opening
    // the vault tidies the rest.
    setConf("plugins", { ...conf("plugins"), disabled: ["clipper", "vim"], enabled: ["clipper", "vim", "books"] })
    await api("POST", "ops/plugin.enable", { id: "vim" })
    check("bundles: switched on, an opt-in plugin is only in enabled", !conf("plugins").disabled.includes("vim") && conf("plugins").enabled.includes("vim"), conf("plugins"))
    app.tidyPluginLists()
    check("bundles: tidied, each is in the list that counts for it", conf("plugins").disabled.join() === "clipper" && [...conf("plugins").enabled].sort().join() === "books,vim", conf("plugins"))
    write(".vaultite/plugins.json", pluginsHere)

    // A number the user set higher stays: a bundle never lowers it.
    const hist = conf("plugins/history/data")
    setConf("plugins/history/data", { keep_days: 90 })
    write(".vaultite/bundles/keep-days/bundle.json", JSON.stringify({ name: "Keep" }))
    write(".vaultite/bundles/keep-days/plugins/history/data.json", JSON.stringify({ keep_days: 30 }))
    ;[, r] = await api("GET", "bundles/keep-days")
    check("bundles: a number you set higher is never lowered", !r.plan.settings.some((x: Any) => x.plugin === "history" && x.key === "keep_days") &&
      r.plan.skipped.some((x: Any) => x.plugin === "history" && x.key === "keep_days" && /higher/.test(x.why)), [r.plan.settings, r.plan.skipped])
    fs.rmSync(path.join(VAULT, ".vaultite/bundles/keep-days"), { recursive: true })
    if (hist) setConf("plugins/history/data", hist); else fs.rmSync(path.join(VAULT, ".vaultite/plugins/history/data.json"), { force: true })
    for (const [name, was] of [["plugins", pluginsBefore], ["pages", pagesBefore], ["editor", editorBefore]] as const) {
      if (was) setConf(name, was); else fs.rmSync(path.join(VAULT, `.vaultite/${name}.json`), { force: true })
    }
  }
  // What the Bundles page builds on: each change's id, applying some of them, a copy without some (fork), the bundle in
  // use and what changed since (drift), trying one, and installs pinned to a commit.
  {
    const conf = (name: string) => { try { return JSON.parse(read(`.vaultite/${name}.json`)) } catch { return null } }
    const NAMES = ["plugins", "pages", "appearance", "editor", "sidebars", "newtab", "plugins/pages/data", "plugins/errors/data", "plugins/page-preview/data", "plugins/tabs/data", "plugins/web-viewer/data"]
    const kept = NAMES.map((n) => [n, exists(`.vaultite/${n}.json`) ? read(`.vaultite/${n}.json`) : null] as const)
    const { LOOK, PERSONAL_LOOK } = await import("../../../core/look.ts")
    const { EDITOR } = await import("../../../core/editor.ts")
    const SETTINGS = [["errors", "notify"], ["pages", "show"], ["page-preview", "trigger"], ["tabs", "archive_after"], ["web-viewer", "openLinks"]]
    const defaultOf = (id: string, key: string) => (app.plugins.find((p) => p.id === id)?.manifest.settings as Any)?.[key]?.default
    const appIds = new Set(app.plugins.filter((p) => p.tier !== "vault").map((p) => p.id))
    /** The setup as the app reads it: the look, the editor and the settings the app's bundles set (defaults filled in), the app's
     *  plugins that are off, the panels, the pins. */
    const setup = () => JSON.stringify({ look: { ...LOOK, ...conf("appearance") }, editor: { ...EDITOR, ...conf("editor") }, settings: SETTINGS.map(([id, k]) => conf(`plugins/${id}/data`)?.[k] ?? defaultOf(id, k)),
      off: [...app.vault.switchedOff()].filter((id) => appIds.has(id)).sort(), panels: (({ left, right, collapsed }: Any) => ({ left, right, collapsed }))(conf("sidebars") ?? {}),
      pins: conf("pages")?.pinned ?? [], opens: conf("newtab")?.opens ?? null })
    // (fresh: each applied clean, as the bundle says; tweaks are tested on their own below)
    const apply = (id: string, body: Any = {}) => api("POST", `bundles/${id}/apply`, { allowCode: true, fresh: true, ...body })
    const entry = async (id: string) => (await api("GET", "bundles"))[1].bundles.find((b: Any) => b.id === id)
    const github = process.env.VAULTITE_GITHUB
    const OFFICIAL = path.join($.tmp, "official")
    process.env.VAULTITE_GITHUB = officialRepos(OFFICIAL)
    await apply("standard")

    // Each change has an id, the same for the same bundle and setup.
    let [code, r] = await api("GET", "bundles/zen")
    const ids: string[] = r.plan.changes.map((c: Any) => c.id)
    const again: string[] = (await api("GET", "bundles/zen"))[1].plan.changes.map((c: Any) => c.id)
    check("bundles: each change has an id, the same each time, on its line too", ids.join() === again.join() && new Set(ids).size === ids.length &&
      ["appearance:tabBar", "editor:propertiesInDocument", "panels", "setting:pages.show", "plugin:glance"].every((x) => ids.includes(x)) && r.plan.settings.every((c: Any) => ids.includes(c.change)) &&
      r.plan.changes.every((c: Any) => typeof c.label === "string" && c.label), r.plan.changes)

    // Applying some of them: the ones skipped aren't made, nor kept to restore; restore still puts the rest back.
    const before = setup(), lookBefore = conf("appearance"), panelsBefore = JSON.stringify(conf("sidebars"))
    const SKIP = ["appearance:density", "panels", "setting:pages.show"]
    ;[code, r] = await apply("zen", { skip: SKIP })
    check("bundles: apply leaves out the changes skipped", code === 200 && [...r.plan.omitted].sort().join() === SKIP.join() && conf("appearance")?.density === lookBefore?.density &&
      conf("appearance")?.tabBar === false && conf("plugins/pages/data")?.show !== "tiles" && JSON.stringify(conf("sidebars")) === panelsBefore, [code, r?.plan?.omitted, conf("appearance")])
    const prev = JSON.parse(read(".vaultite/bundles/previous.json"))
    check("bundles: a change skipped isn't kept to restore", !("density" in (prev.config.appearance ?? {})) && !prev.config.sidebars && !prev.config["plugins/pages/data"], prev.config)
    let zen = await entry("zen")
    check("bundles: the bundle applied last, without what it was applied without, is in use", zen.applied?.skip?.join() === SKIP.join() && zen.modified === false && zen.inUse === true, zen)
    ;[code] = await api("POST", "bundles/restore")
    check("bundles: restored after applying some changes, the setup is as it was", code === 200 && setup() === before, [before, setup()])
    check("bundles: restored, the bundle in use is the one before", (await entry("standard"))?.applied && !(await entry("zen")).applied)

    // Drift: the bundle in use, changed since, says what differs; applying it again (Revert) puts it back.
    await apply("zen")
    await api("PATCH", "config/appearance", { density: "compact" })
    zen = await entry("zen")
    check("bundles: changed since, it's still in use, modified, saying what differs", zen.modified === true && zen.differs.join() === "appearance:density" && zen.inUse && zen.tweaked, zen)
    await apply("zen")
    check("bundles: applied fresh, it's as it was (Reset)", (await entry("zen")).modified === false)
    await api("PATCH", "config/editor", { propertiesInDocument: "source" })
    zen = await entry("zen")
    check("bundles: an editor setting changed since differs too", zen.modified === true && zen.differs.join() === "editor:propertiesInDocument", zen)
    await apply("zen")
    check("bundles: applied again, the editor's setting is the bundle's", conf("editor")?.propertiesInDocument === "hidden" && (await entry("zen")).modified === false, conf("editor"))
    // Save changes: one of the app's is saved as "My <Name>", the user's own over itself (its name, card and source kept).
    await api("PATCH", "config/appearance", { density: "compact" })
    check("bundles: saving suggests a name from the layout in use", (await api("GET", "bundles"))[1].saveName === "My Zen")
    ;[code, r] = await api("POST", "bundles", { over: "zen" })
    const mineId = r.bundle?.id
    check("bundles: Save changes to one of the app's makes \"My Zen\", now in use", code === 200 && r.bundle.name === "My Zen" && r.bundle.icon === "wind" && r.bundle.tint === "teal" &&
      (await entry(mineId))?.applied && (await entry(mineId)).modified === false && !(await entry("zen")).applied, r)
    write(`.vaultite/bundles/${mineId}/bundle.json`, JSON.stringify({ name: "My Zen", icon: "wind", tint: "teal", from: "alice/zen" }))
    await api("PATCH", "config/appearance", { paneTabBars: false, scheme: "dracula" })
    ;[code, r] = await api("POST", "bundles", { over: mineId })
    const savedOver = JSON.parse(read(`.vaultite/bundles/${mineId}/bundle.json`)), overLook = JSON.parse(read(`.vaultite/bundles/${mineId}/appearance.json`))
    check("bundles: Save changes to the user's own saves over it, its name and source kept (not the user's colours)", code === 200 && r.bundle.id === mineId && savedOver.from === "alice/zen" &&
      overLook.paneTabBars === false && !("scheme" in overLook) && (await entry(mineId)).modified === false, [r, savedOver])
    await api("PATCH", "config/appearance", { scheme: "nord" })

    // A saved bundle, applied after any other, is the setup it was saved from: the whole look, the settings the app's
    // bundles set (defaults said), plugins, panels, pins.
    await api("PATCH", "config/plugin/page-preview", { trigger: "hover" })
    await api("PATCH", "config/plugin/errors", { notify: null })
    await api("PATCH", "config/appearance", { lineNumbers: true, statusBar: ["today:routines"] })
    ;[code, r] = await api("POST", "bundles", { name: "Whole desk" })
    const whole = r.bundle.id, saved = setup(), savedLook = JSON.parse(read(`.vaultite/bundles/${whole}/appearance.json`))
    check("bundles: saved, it states the whole look but the user's own, and the app's bundles' settings, defaults too", Object.keys(LOOK).every((k) => (k in savedLook) !== PERSONAL_LOOK.includes(k as Any)) &&
      JSON.parse(read(`.vaultite/bundles/${whole}/editor.json`)).propertiesInDocument === "hidden" &&
      JSON.parse(read(`.vaultite/bundles/${whole}/plugins/errors/data.json`)).notify === true && (await api("GET", `bundles/${whole}`))[1].plan.empty, savedLook)
    for (const other of ["days", "standard", "zen", "research", "browser"]) {
      ;[code] = await apply(other)
      const between = setup()
      ;[code, r] = await apply(whole)
      const now = JSON.parse(setup()), was = JSON.parse(saved)
      check(`bundles: saved, applied after ${other}, it's the setup it was saved from`, code === 200 && between !== saved && setup() === saved,
        Object.keys(was).filter((k) => JSON.stringify(was[k]) !== JSON.stringify(now[k])).map((k) => [k, was[k], now[k]]))
    }

    // Browser: a new tab is the quick switcher, unseen tabs archive themselves; Standard after it, the defaults (no keys).
    await apply("browser")
    check("bundles: Browser's new tab opens the switcher and its tabs archive after 12 hours", conf("newtab")?.opens === "switcher" && conf("plugins/tabs/data")?.archive_after === "12h" &&
      conf("plugins/pages/data")?.show === "tiles" && conf("sidebars")?.left?.join() === "pages:pages,tabs:tabs", [conf("newtab"), conf("plugins/tabs/data"), conf("sidebars")])
    await apply("standard")
    check("bundles: Standard after it leaves no key of Browser's", !("opens" in (conf("newtab") ?? {})) && !("archive_after" in (conf("plugins/tabs/data") ?? {})), [conf("newtab"), conf("plugins/tabs/data")])

    // A copy without some changes (fork): applied anywhere, it does what the bundle without them does here.
    await apply("standard")
    const FORK = ["appearance:density", "editor:propertiesInDocument", "panels", "setting:pages.show", "plugin:glance"]
    ;[code, r] = await api("POST", "bundles/zen/fork", { skip: FORK })
    const forked = r.bundle
    check("bundles: fork makes the user's copy, its name free, its card copied", code === 200 && forked.name === "My Zen 2" && forked.source === "vault" &&
      forked.icon === "wind" && forked.tint === "teal" && !forked.from, r)
    ;[code] = await api("POST", "bundles/zen/fork", { skip: ["setting:nope.x"] })
    check("bundles: fork with an id that isn't a change is refused", code === 400, code)
    await apply("zen", { skip: FORK })
    const partial = setup()
    await api("POST", "bundles/restore")
    await apply(forked.id)
    check("bundles: the copy applied here is the bundle applied without those changes", setup() === partial, [partial, setup()])
    await apply("days")
    await apply(forked.id)
    check("bundles: and so it is after another (a value it skipped is this setup's, said)", setup() === partial, [partial, setup()])

    // Layouts leave the user's look alone: the app's say none of it, and applying one keeps theirs.
    for (const id of ["standard", "zen", "research", "browser"]) {
      const said = Object.keys(JSON.parse(fs.readFileSync(path.join(process.env.VAULTITE_BUNDLES ?? path.join(import.meta.dirname, "../../../bundles"), id, "appearance.json"), "utf8")))
      check(`bundles: ${id} says none of the user's own look`, !said.some((k) => PERSONAL_LOOK.includes(k as Any)), said)
    }
    await api("PATCH", "config/appearance", { theme: "dark", scheme: "dracula", textFont: "Georgia", animation: "off" })
    const mine = () => { const a = conf("appearance"); return JSON.stringify([a.theme, a.scheme, a.textFont, a.animation]) }
    const myLook = mine()
    for (const id of ["zen", "research", "browser", "standard"]) { await apply(id); check(`bundles: ${id} applied, the user's theme, colours and fonts stay`, mine() === myLook, conf("appearance")) }
    ;[code, r] = await api("POST", "bundles", { name: "Dracula desk", look: true })
    const looked = JSON.parse(read(`.vaultite/bundles/${r.bundle.id}/appearance.json`))
    check("bundles: saved with look, it says them (a bundle about looks)", code === 200 && looked.scheme === "dracula" && looked.textFont === "Georgia", looked)
    await api("PATCH", "config/appearance", { scheme: "nord" })
    await apply(r.bundle.id)
    check("bundles: and applied, it sets them", conf("appearance").scheme === "dracula", conf("appearance"))
    await api("DELETE", `bundles/${r.bundle.id}`)

    // Each layout's tweaks (herdr's model): left, they're kept; applied again, back; fresh (Reset) forgets them.
    const tweaksOf = (id: string) => { try { return JSON.parse(read(`.vaultite/bundles/tweaks/${id}.json`)) } catch { return null } }
    await apply("zen")
    await api("PATCH", "config/appearance", { tabBar: true })
    await api("PATCH", "config/plugin/pages", { show: "list" })
    zen = await entry("zen")
    check("bundles: tweaked, the layout in use is still in use, changed", zen.inUse && zen.modified && zen.tweaked && [...zen.differs].sort().join() === "appearance:tabBar,setting:pages.show" && !tweaksOf("zen"), [zen.differs, zen.inUse, zen.modified, zen.tweaked, tweaksOf("zen")])
    const tweakedSetup = setup()
    ;[code, r] = await apply("browser", { fresh: false })
    const t = tweaksOf("zen")
    check("bundles: leaving it keeps its tweaks, as values", code === 200 && t?.set?.["appearance.json"]?.tabBar === true && t.set["plugins/pages/data.json"]?.show === "list" &&
      Object.keys(t.set).length === 2 && !t.drop.length, t)
    zen = await entry("zen")
    check("bundles: listed, it has tweaks (not in use)", zen.tweaked === true && !zen.inUse && !zen.applied, zen)
    ;[, r] = await api("GET", "bundles/zen")
    check("bundles: its preview is with them; fresh, without", r.plan.settings.some((c: Any) => c.change === "setting:pages.show" && c.to === null) &&
      !(await api("GET", "bundles/zen?fresh=1"))[1].plan.settings.some((c: Any) => c.change === "setting:pages.show"), r.plan.settings)
    ;[code, r] = await apply("zen", { fresh: false })
    zen = await entry("zen")
    check("bundles: applied again, they're back", code === 200 && setup() === tweakedSetup && zen.modified && zen.inUse, [tweakedSetup, setup()])
    ;[code, r] = await apply("zen", { fresh: false })
    check("bundles: applied again while in use, nothing changes", code === 200 && r.plan.empty && setup() === tweakedSetup, r.plan.changes)
    await apply("browser", { fresh: false })
    await api("POST", "bundles/restore")
    check("bundles: restored after leaving it, it's the tweaked setup, its tweaks kept", setup() === tweakedSetup && (await entry("zen")).applied && !!tweaksOf("zen"), setup())
    ;[code] = await apply("zen")
    zen = await entry("zen")
    check("bundles: fresh (Reset), it's the bundle's and its tweaks are forgotten", code === 200 && !tweaksOf("zen") && !zen.modified && !zen.tweaked && conf("appearance").tabBar === false, zen)
    await api("POST", "bundles/restore")
    check("bundles: restored after a Reset, its tweaks are back", setup() === tweakedSetup && !!tweaksOf("zen"))
    ;[code, r] = await api("POST", "bundles", { name: undefined })
    check("bundles: saved without a name, it's \"My <the layout in use>\", and that layout is itself again", code === 200 && /^My Zen( \d)?$/.test(r.bundle.name) && !tweaksOf("zen") &&
      (await entry(r.bundle.id))?.applied, r)
    await api("DELETE", `bundles/${r.bundle.id}`)
    check("bundles: deleted, its tweaks go too", !tweaksOf(r.bundle.id))
    const [blank, blankR] = await api("POST", "bundles", { name: "  " }), [odd, oddR] = await api("POST", "bundles", { name: "Odd", look: "yes" })
    check("bundles: saved with a blank name, or a part that isn't true or false, nothing is saved and it says why", blank === 400 && /needs a name/.test(blankR.error) && odd === 400 && /look/.test(oddR.error), [blankR, oddR])

    // Back to Standard: the way back from a layout that hides everything, with its tweaks; from Standard itself, clean.
    await apply("standard")
    await api("PATCH", "config/appearance", { rails: false })
    await apply("zen", { fresh: false })
    ;[code, r] = await api("POST", "ops/bundle.standard", {})
    check("bundles: Back to Standard brings Standard with its tweaks, opening nothing", code === 200 && r.applied === "Standard" && r.open === null &&
      (await entry("standard")).applied && conf("appearance").rails === false, [code, r?.open, conf("appearance")])
    ;[code, r] = await api("POST", "ops/bundle.standard", {})
    check("bundles: from Standard, it's Standard clean", code === 200 && !("rails" in conf("appearance")) && !tweaksOf("standard"), conf("appearance"))

    // Packs and looks: listed by kind; applied over the layout, which stays the one in use.
    write(".vaultite/bundles/kit/bundle.json", JSON.stringify({ name: "Kit", kind: "pack" }))
    write(".vaultite/bundles/kit/plugins.json", JSON.stringify({ enabled: ["vim"] }))
    write(".vaultite/bundles/tint/bundle.json", JSON.stringify({ name: "Tint" }))
    write(".vaultite/bundles/tint/appearance.json", JSON.stringify({ scheme: "nord" }))
    write(".vaultite/bundles/odd/bundle.json", JSON.stringify({ name: "Odd", kind: "theme" }))
    const kinds = Object.fromEntries((await api("GET", "bundles"))[1].bundles.map((b: Any) => [b.id, b.kind]))
    check("bundles: each has its kind: the app's layouts, a pack said, a restyle a look", kinds.standard === "layout" && kinds.zen === "layout" && kinds.research === "layout" && kinds.browser === "layout" &&
      kinds.kit === "pack" && kinds.tint === "look" && kinds.days === "layout", kinds)
    check("bundles: a kind that isn't one is a problem", /kind/.test((await entry("odd")).problems.join()), (await entry("odd")).problems)
    ;[code] = await apply("kit")
    check("bundles: a pack applied, the layout stays the one in use", code === 200 && (conf("plugins").enabled ?? []).includes("vim") && (await entry("standard")).applied && !(await entry("kit")).applied)
    ;[code] = await apply("tint")
    check("bundles: a look applied, too", code === 200 && conf("appearance").scheme === "nord" && (await entry("standard")).applied)
    await api("POST", "bundles/restore")
    await api("POST", "bundles/restore")
    for (const id of ["kit", "tint", "odd"]) await api("DELETE", `bundles/${id}`)

    // Trying one: Keep, or Restore to before it; applying another meanwhile restores to before the trial too.
    const uninstallAll = async () => { for (const id of Object.keys(conf("plugins-lock") ?? {})) await api("POST", "ops/plugin.uninstall", { id }) }
    await apply("standard")
    await uninstallAll()
    const pre = setup()
    ;[code, r] = await apply("zen", { trial: true })
    let list = (await api("GET", "bundles"))[1]
    check("bundles: trying one: apply, the list and the state say so (kept in the vault)", code === 200 && r.trial?.id === "zen" && list.trial?.id === "zen" && list.trial.name === "Zen" &&
      (await api("GET", "state"))[1].bundles?.trial?.id === "zen" && JSON.parse(read(".vaultite/bundles/trial.json")).bundle === "zen", [r.trial, list.trial])
    ;[code, r] = await api("POST", "bundles/keep")
    check("bundles: Keep ends the trial, keeping its setup; restore still possible", code === 200 && r.kept === "Zen" && !r.trial && !exists(".vaultite/bundles/trial.json") &&
      exists(".vaultite/bundles/previous.json") && setup() !== pre, r)
    ;[code] = await api("POST", "bundles/keep")
    check("bundles: Keep with nothing tried is a 404", code === 404, code)
    await api("POST", "bundles/restore")
    check("bundles: restored after a kept trial, it's the setup from before", setup() === pre, [pre, setup()])
    await apply("zen", { trial: true })
    await apply("days", { trial: true })
    list = (await api("GET", "bundles"))[1]
    check("bundles: trying another while trying one: the trial is the new one", list.trial?.id === "days", list.trial)
    ;[code, r] = await api("POST", "bundles/restore")
    check("bundles: restored, it's the setup from before the first trial (and what it installed goes)", code === 200 && setup() === pre && !exists(".vaultite/bundles/trial.json") &&
      !exists(".vaultite/plugins/books"), [pre, setup(), r])
    await apply("zen", { trial: true })
    ;[code, r] = await apply(whole)
    list = (await api("GET", "bundles"))[1]
    check("bundles: another applied while trying ends the trial, its restore point the setup before it", code === 200 && !list.trial && !r.trial && list.applied?.id === whole, list.trial)
    await api("POST", "bundles/restore")
    check("bundles: restored, it's the setup from before the trial", setup() === pre && (await entry("standard")).applied, [pre, setup()])

    // Installs are pinned: a commit and its files' hash. The tag moving doesn't change what's installed; files that
    // aren't the ones recorded are refused, nothing installed.
    const repo = path.join(OFFICIAL, "Vaultite", "plugins")
    const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=Alice Park", "-c", "user.email=alice@example.com", "-c", "commit.gpgSign=false", "-c", "tag.gpgSign=false", ...a],
      { cwd: repo, encoding: "utf8", env: gitEnv() }).trim()
    const pinned = git("rev-parse", "books/v1.0.0^{commit}")
    const booksPin = standIn(OFFICIAL, "books")
    const manifest = path.join(repo, "books", "manifest.json"), stood = fs.readFileSync(manifest, "utf8")
    fs.writeFileSync(manifest, stood.replace("A stand-in for tests.", "Moved since."))
    git("commit", "-qam", "books moved")
    git("tag", "-f", "books/v1.0.0")
    const moved = git("rev-parse", "HEAD")
    const reader = (pin: Any) => write(".vaultite/bundles/reader/plugins.json", JSON.stringify({ enabled: ["books"], install: { books: { name: "Books", source: "Vaultite/plugins/books", tag: "books/v1.0.0", ...pin } } }))
    write(".vaultite/bundles/reader/bundle.json", JSON.stringify({ name: "Reader" }))
    reader({ commit: pinned, hash: booksPin.hash })
    ;[code, r] = await apply("reader")
    check("bundles: an install pinned to a commit gets its files, though its tag moved", code === 200 && conf("plugins-lock")?.books?.commit === pinned &&
      !read(".vaultite/plugins/books/manifest.json").includes("Moved since"), [code, r, conf("plugins-lock")?.books])
    ;[code, r] = await api("POST", "bundles", { name: "Reader again" })
    const readerAgain = r.bundle.id, savedPin = JSON.parse(read(`.vaultite/bundles/${readerAgain}/plugins.json`)).install?.books
    check("bundles: saved, a setup pins each install: its commit and files' hash", savedPin?.commit === pinned && savedPin?.hash === booksPin.hash && savedPin?.source === "Vaultite/plugins/books", savedPin)
    await api("POST", "bundles/restore")
    reader({ commit: pinned, hash: "0123456789abcdef" })
    write(".vaultite/bundles/reader/Reading/Shelf.md", "# Shelf\n")
    const now = setup()
    ;[code, r] = await apply("reader")
    check("bundles: files that aren't the ones recorded are refused, saying which and that nothing changed (installs go before the bundle's files)", code === 422 && /^Reader isn't applied: couldn't install Books/.test(r.error) &&
      /its files at commit \w{7} aren't the ones recorded/.test(r.error) && /Nothing was installed or changed/.test(r.error) && !exists(".vaultite/plugins/books") && !exists("Reading/Shelf.md") && setup() === now, [code, r])
    fs.rmSync(path.join(VAULT, ".vaultite/bundles/reader/Reading"), { recursive: true })

    // Getting a bundle the user has again (an update) says what changed, and replaces theirs only when told to.
    const exp = JSON.parse((await api("GET", `bundles/${readerAgain}/export?all=1`))[1])
    const v1 = { ...exp, files: { ...exp.files, "bundle.json": { name: "Shared reader", from: "alice/reader" } } }
    ;[code, r] = await api("POST", "bundles/import", v1)
    const shared = r.bundle?.id
    const v2pj = structuredClone(exp.files["plugins.json"])
    v2pj.install.books = { ...v2pj.install.books, commit: moved, hash: "fedcba9876543210" }
    const v2 = { ...v1, files: { ...v1.files, "plugins.json": v2pj, "appearance.json": { ...v1.files["appearance.json"], scheme: "nord" }, "Dashboards/Shelf.md": "---\ntype: dashboard\n---\n" } }
    delete v2.files["pages.json"]
    ;[code, r] = await api("POST", "bundles/import/preview", v2)
    check("bundles: an update's preview says what changed: files added, changed, removed, installs re-pinned", code === 200 && r.replaces === shared &&
      r.changes?.added.join() === "Dashboards/Shelf.md" && r.changes.changed.join() === "appearance.json,plugins.json" && r.changes.removed.join() === "pages.json" &&
      r.changes.installs.length === 1 && r.changes.installs[0].id === "books" && r.changes.installs[0].from === pinned && r.changes.installs[0].to === moved, r.changes)
    ;[code, r] = await api("POST", "bundles/import", v2)
    check("bundles: an update isn't taken without the user's go", code === 409 && /replac/.test(r.error) && !exists(`.vaultite/bundles/${shared}/Dashboards/Shelf.md`), [code, r])
    ;[code, r] = await api("POST", "bundles/import", { ...v2, replace: true })
    check("bundles: with it, theirs is replaced, not applied", code === 200 && r.bundle.id === shared && exists(`.vaultite/bundles/${shared}/Dashboards/Shelf.md`) && setup() === now, [code, r])
    check("bundles: the same again changes nothing", (await api("POST", "bundles/import/preview", { ...v2 }))[1].changes?.changed.length === 0)

    const lists = JSON.parse(read(".vaultite/plugins.json")), errorsData = exists(".vaultite/plugins/errors/data.json") ? read(".vaultite/plugins/errors/data.json") : null
    await api("PATCH", "config/plugins", { disabled: [...lists.disabled ?? [], "errors"] })
    await api("PATCH", "config/plugin/errors", { keep_days: 7 })
    ;[code, r] = await api("POST", "bundles", { name: "Always on" })
    const alwaysOnSave = r.bundle?.id
    check("bundles: an always-on plugin left in disabled is on, so a saved bundle keeps its settings", code === 200 &&
      JSON.parse(read(`.vaultite/bundles/${alwaysOnSave}/plugins/errors/data.json`)).keep_days === 7, r)
    await api("DELETE", `bundles/${alwaysOnSave}`)
    await api("PATCH", "config/plugins", { disabled: lists.disabled ?? null })
    if (errorsData === null) fs.rmSync(path.join(VAULT, ".vaultite/plugins/errors/data.json"), { force: true }); else write(".vaultite/plugins/errors/data.json", errorsData)

    git("tag", "-f", "books/v1.0.0", pinned)
    if (github === undefined) delete process.env.VAULTITE_GITHUB; else process.env.VAULTITE_GITHUB = github
    for (const id of [mineId, whole, forked.id, "reader", readerAgain, shared, "days"]) await api("DELETE", `bundles/${id}`)
    await uninstallAll()
    for (const f of ["previous", "applied", "trial"]) fs.rmSync(path.join(VAULT, `.vaultite/bundles/${f}.json`), { force: true })
    for (const [n, text] of kept) { if (text === null) fs.rmSync(path.join(VAULT, `.vaultite/${n}.json`), { force: true }); else write(`.vaultite/${n}.json`, text) }
  }
}
