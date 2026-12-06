import fs from "node:fs"
import type { Any, VaultTest } from "./harness.ts"

export default async ($: VaultTest) => {
  const { api, check, exists, read, write } = $
  const store = await import("../../../plugins/core/comments/store.ts")
  const { answer } = await import("../../../plugins/core/comments/socket.ts")
  const text = await import("../../../plugins/core/comments/text.ts")
  check("comments: text found nearest the line it was said to be on", text.nearest("a\nx\nb\nx\n", "x", 4) === 6 && text.nearest("a\nx\nb\nx\n", "x") === 2 && text.nearest("abc", "z") === -1)
  {
    const { DONE, migrate } = await import("../../../core/migrations.ts")
    write(".vaultite/plugins/companion/comments/Old/N.md.json", JSON.stringify({ comments: [{ id: "n0ld", kind: "comment", agent: "Claude", t: 1, text: "Kept from before", line: 1 }] }))
    write(".vaultite/plugins/comments/files/Both.md.json", JSON.stringify({ comments: [] }))
    write(".vaultite/plugins/companion/comments/Both.md.json", JSON.stringify({ comments: [{ id: "n0ne", kind: "comment", agent: "Claude", t: 1, text: "Older copy", line: 1 }] }))
    const comp = $.vault.readConfig("plugins/companion/data") ?? {}, keys = $.vault.readConfig("hotkeys") ?? {}
    $.vault.setConfig("plugins/companion/data", { ...comp, comments: "sidebar" })
    $.vault.setConfig("hotkeys", { ...keys, "companion:comment": ["Mod+Shift+M"] })
    $.vault.patchConfig("migrations", { done: DONE.filter((d) => d !== "comments-own-plugin-2026-12") })
    await migrate($.vault, false)
    const moved = JSON.parse(read(".vaultite/plugins/comments/files/Old/N.md.json")).comments
    check("comments: a vault's comments move out of the companion's folder, one there already kept", moved[0]?.id === "n0ld" && !exists(".vaultite/plugins/companion/comments") &&
      JSON.parse(read(".vaultite/plugins/comments/files/Both.md.json")).comments.length === 0, moved)
    const c2 = $.vault.readConfig("plugins/companion/data") ?? {}, k2 = $.vault.readConfig("hotkeys") ?? {}
    check("comments: and the companion's comments setting and hotkey become this plugin's", !("comments" in c2) && $.vault.readConfig("plugins/comments/data")?.show === "sidebar" &&
      JSON.stringify(k2["comments:add"]) === '["Mod+Shift+M"]' && !("companion:comment" in k2), { c2, k2 })
    store.loadAll(true)
    check("comments: read where they moved", store.comments.get("n0ld")?.path === "Old/N.md")
    for (const f of ["Old/N.md.json", "Both.md.json"]) fs.rmSync($.vault.abs(`.vaultite/plugins/comments/files/${f}`))
    $.vault.setConfig("plugins/companion/data", comp)
    $.vault.setConfig("plugins/comments/data", {})
    $.vault.setConfig("hotkeys", keys)
    store.loadAll(true)
  }
  {
    // Comments and suggestions kept: a sidecar per note, read again when the server starts or another machine writes it.
    const side = (p: string) => `.vaultite/plugins/comments/files/${p}.json`
    const kept = (p: string) => (exists(side(p)) ? JSON.parse(read(side(p))).comments : null)
    const status = async (): Promise<Any[]> => [...store.comments.values()]
    check("comments: an item's line follows its text, or its line's text; gone, null",
      store.anchorLine("x\na\nb\n", { find: "b", line: 2 }) === 3 && store.anchorLine("x\ny\na\n", { anchor: "a", line: 1 }) === 3 &&
      store.anchorLine("x\n", { find: "b", line: 1 }) === null && store.anchorLine("x\ny\n", { line: 9 }) === 2)
    write("Kept/K.md", "# K\n\nMeet Bob\nPlan the trip\n")
    let [, cm] = await api("POST", "ops/comments.add", { path: "Kept/K.md", find: "Bob", text: "Bob is in Lisbon." })
    const [, ln] = await api("POST", "ops/comments.add", { path: "Kept/K.md", line: 4, text: "Which trip?" })
    const [, sg] = await api("POST", "ops/comments.suggest", { path: "Kept/K.md", find: "Plan", replace: "Book" })
    await api("POST", "ops/comments.add", { id: cm.id, text: "Back on Friday." })
    answer(cm.id, "reply", "Thanks")
    let k = kept("Kept/K.md")
    check("comments: comments and suggestions are kept in the note's sidecar, replies too", k?.length === 3 && !("path" in k[0]) &&
      k.find((n: Any) => n.id === cm.id)?.replies?.map((r: Any) => r.text).join() === "Back on Friday.,Thanks" && k.find((n: Any) => n.id === ln.id)?.anchor === "Plan the trip", k)
    store.loadAll(true)
    check("comments: and read again as the server starts", (await status()).filter((n) => n.path === "Kept/K.md").map((n) => n.id).sort().join() === [cm.id, ln.id, sg.id].sort().join())
    write("Kept/K.md", "# K\n\nNew line\nAnother\nMeet Bob\nPlan the trip\n")
    store.loadAll()
    k = kept("Kept/K.md")
    check("comments: lines written above move them with their text", k.find((n: Any) => n.id === cm.id).line === 5 && k.find((n: Any) => n.id === ln.id).line === 6, k)
    write("Kept/K.md", "# K\n\nNew line\nAnother\nMeet\n")
    store.loadAll()
    k = kept("Kept/K.md")
    check("comments: their text gone, a comment stays by its last line, orphaned, a suggestion goes", k.length === 2 && k.find((n: Any) => n.id === cm.id).line === 5 &&
      k.find((n: Any) => n.id === cm.id).orphaned && k.find((n: Any) => n.id === ln.id).line === 5 && !(await status()).some((n) => n.id === sg.id), k)
    write("Kept/K.md", "# K\n\nNew line\nMeet Bob\n")
    store.loadAll()
    k = kept("Kept/K.md")
    check("comments: its text back (an undo), it's found again", k.find((n: Any) => n.id === cm.id).line === 4 && !k.find((n: Any) => n.id === cm.id).orphaned, k)
    write("Kept/K.md", "# K\n\nNew line\nAnother\nMeet\n")
    store.loadAll()
    k = kept("Kept/K.md")

    write(side("Kept/K.md"), JSON.stringify({ comments: [...k, { id: "czz1", kind: "comment", agent: "Claude", t: 1, text: "From the phone", line: 1 }] }))
    $.app.changed([side("Kept/K.md")])
    check("comments: a sidecar another machine wrote is read again", (await status()).some((n) => n.id === "czz1" && n.path === "Kept/K.md"))

    await api("POST", "ops/file.move", { from: "Kept/K.md", to: "Kept/Sub/L.md" })
    check("comments: moved or renamed, the sidecar follows its note", !exists(side("Kept/K.md")) && kept("Kept/Sub/L.md")?.length === 3 &&
      (await status()).filter((n) => n.path === "Kept/Sub/L.md").length === 3)
    await api("POST", "ops/file.move", { from: "Kept/Sub", to: "Kept/Moved" })
    check("comments: and with its folder", kept("Kept/Moved/L.md")?.length === 3 && !exists(side("Kept/Sub/L.md")))
    const [, del] = await api("DELETE", "file", { path: "Kept/Moved/L.md" })
    check("comments: deleted, it goes into the trash with it", kept(del.trashed)?.length === 3 && !exists(side("Kept/Moved/L.md")), del)
    await api("POST", "file/restore", { path: del.trashed })
    check("comments: and comes back with it", kept("Kept/Moved/L.md")?.length === 3 && !exists(side(del.trashed)))
    for (const n of await status()) if (n.path === "Kept/Moved/L.md") answer(n.id, "dismiss")
    const sc = JSON.parse(read(side("Kept/Moved/L.md")))
    check("comments: dismissed comments stay in the note's history, in its sidecar", sc.comments.length === 0 && sc.past.length === 3 && sc.past.every((n: Any) => n.dismissed), sc)
    let [, h] = await api("POST", "ops/comments.history", { path: "Kept/Moved/L.md" })
    check("comments: history lists them", h.open.length === 0 && h.past.length === 3 && h.past.some((n: Any) => n.id === cm.id && n.replies?.length === 2), h)
    store.reopen(cm.id)
    ;[, h] = await api("POST", "ops/comments.history", { path: "Kept/Moved/L.md" })
    check("comments: one reopened is back in the margin, as it was", h.open.some((n: Any) => n.id === cm.id && n.replies?.length === 2 && !n.dismissed) && h.past.length === 2, h)
    store.loadAll(true)
    ;[, h] = await api("POST", "ops/comments.history", { path: "Kept/Moved/L.md" })
    check("comments: history is read again as the server starts", h.open.length === 1 && h.past.length === 2, h)
    const back = h.past[0].id
    await api("POST", "ops/comments.add", { id: back, text: "One more thing" })
    ;[, h] = await api("POST", "ops/comments.history", { path: "Kept/Moved/L.md" })
    check("comments: its agent's word in a dismissed thread brings it back", h.open.some((n: Any) => n.id === back && n.replies?.at(-1)?.text === "One more thing") && h.past.length === 1, h)
    await api("POST", "ops/comments.clear", {})
    await api("DELETE", "file", { path: "Kept/Moved/L.md" })
    const left = (await status()).filter((n) => n.path?.endsWith("Kept/Moved/L.md"))
    check("comments: a note deleted takes its history to the trash", left.length === 0 && !exists(side("Kept/Moved/L.md")), [left, exists(side("Kept/Moved/L.md"))])
  }

}
