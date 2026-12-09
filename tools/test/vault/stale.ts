import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { mock } from "node:test"
import type { Any, VaultTest } from "./harness.ts"
import { request } from "../fakes.ts"
import { ECHO_DIR, looks } from "../../../core/listing.ts"
import { watchVault } from "../../../core/vaultwatch.ts"
import type { Live } from "../../../core/live.ts"
import { Kind, Vault } from "../../../core/vault.ts"

const agent = () => request({ "x-vaultite-client": "cli", "x-vaultite-agent": "claude-code" }, { remote: "127.0.0.1" })

async function asked({ app, publicOf }: VaultTest, method = "GET", route = "plugins", body: Any = {}): Promise<[number, Any]> {
  const http = agent(), parts = route.split("/")
  if (!app.unsynced(method, parts)) await app.syncPlugins({ trusting: app.trusts(http), http })
  const res = await app.run(method, parts, {}, body, http)
  return [res.status, publicOf(res.body)]
}

const WINDOWS_WONT_MOVE_A_FOLDER_WITH_A_FILE_OPEN = ["EPERM", "EACCES", "EBUSY"]
async function moved($: VaultTest, from: string, to: string) {
  for (let tries = 0; ; tries++) {
    try { return fs.renameSync(from, to) } catch (e) {
      const code = e instanceof Error && "code" in e ? String(e.code) : ""
      if (process.platform !== "win32" || tries >= 40 || !WINDOWS_WONT_MOVE_A_FOLDER_WITH_A_FILE_OPEN.includes(code)) throw e
      await $.sleep(50)
    }
  }
}

const lantern = () => new Kind({ type: "stalelantern", collection: "stalelanterns", folder: "Stale", parse: (fm) => [{ lit: fm.lit ?? null }, []], render: (item) => [{ type: "stalelantern", lit: item.lit }, ""] })

async function kinds($: VaultTest, told: string) {
  const { vault, check, write } = $, rel = "Stale/Lantern.md"
  write(rel, "---\ntype: stalelantern\nlit: yes\n---\n")
  await asked($)
  const walks = looks.walks
  const k = vault.register(lantern())
  await asked($)
  const first = vault.entries.get(rel)?.kind === k, walked = looks.walks - walks
  await asked($)
  check(`stale${told}: a kind registered has its files at the next request (one walk, not one each request)`, first && walked === 1 && looks.walks - walks === 1, [first, walked, looks.walks - walks])
  vault.unregister(k)
  await asked($)
  check(`stale${told}: a kind taken away lets go of them at the next request`, vault.entries.get(rel)?.kind === null, vault.entries.get(rel)?.kind?.type)
}

async function folders($: VaultTest, told: string) {
  const { vault, check, write, VAULT } = $
  for (const n of ["One", "Two", "Three"]) write(`Stale/Moved/Deep/${n}.md`, `${n}.\n`)
  await asked($)
  await moved($, path.join(VAULT, "Stale/Moved"), path.join(VAULT, "Stale/Renamed"))
  await asked($)
  const at = (dir: string) => ["One", "Two", "Three"].filter((n) => vault.entries.has(`Stale/${dir}/Deep/${n}.md`)).length
  check(`stale${told}: a folder renamed on disk has its files under the new name at the next request, none under the old`, at("Renamed") === 3 && at("Moved") === 0, [at("Renamed"), at("Moved")])
  fs.rmSync(path.join(VAULT, "Stale/Renamed"), { recursive: true, maxRetries: 10 })
  await asked($)
  check(`stale${told}: a folder deleted on disk takes its files at the next request`, at("Renamed") === 0, at("Renamed"))
  write("Stale/Shape.md", "A file.\n")
  await asked($)
  fs.rmSync(path.join(VAULT, "Stale/Shape.md"))
  write("Stale/Shape.md/Inside.md", "In a folder of the file's name.\n")
  await asked($)
  check(`stale${told}: a file replaced by a folder of its name: the file gone, the folder's file there`, !vault.entries.has("Stale/Shape.md") && vault.entries.has("Stale/Shape.md/Inside.md"))
  fs.rmSync(path.join(VAULT, "Stale/Shape.md"), { recursive: true })
  await asked($)
}

async function links($: VaultTest, told: string) {
  const { vault, check, VAULT } = $
  if (process.platform === "win32") return
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "stale-out-"))
  try {
    fs.writeFileSync(path.join(out, "Far.md"), "Far away, first.\n")
    fs.symlinkSync(out, path.join(VAULT, "Stale/Linked"))
    await asked($)
    await asked($)
    const walks = looks.walks, desktop = () => request({ "x-vaultite-client": "app/desktop" }, { remote: "127.0.0.1" })
    for (let i = 0; i < 3; i++) for (const op of ["settings.get", "inbox.decisions", "inbox.hold"]) await $.app.run("POST", ["ops", op], {}, { name: "plugin/companion" }, desktop())
    await asked($)
    check(`stale${told}: with a link out of the vault, the menu bar's polls and an agent's request trust the watchers: no walk (issue 104)`, looks.walks === walks, looks.walks - walks)
    fs.writeFileSync(path.join(out, "Far.md"), "Far away, edited behind the link.\n")
    await asked($)
    check(`stale${told}: a note behind a link out of the vault, edited there, is read again at the next request, heard, not walked`,
      !!vault.entries.get("Stale/Linked/Far.md")?.body.includes("edited") && looks.walks === walks, [vault.entries.get("Stale/Linked/Far.md")?.body, looks.walks - walks])
    fs.rmSync(path.join(VAULT, "Stale/Linked"))
    await asked($)
    const lamp = path.join(out, "stalelamp"), named = async () => (await asked($))[1].find((p: Any) => p.id === "stalelamp")?.name ?? null
    const manifest = (name: string) => fs.writeFileSync(path.join(lamp, "manifest.json"), JSON.stringify({ id: "stalelamp", name, description: "Made up." }))
    fs.mkdirSync(lamp)
    manifest("Lamp")
    fs.symlinkSync(lamp, path.join(VAULT, ".vaultite/plugins/stalelamp"))
    const names = [await named()]
    manifest("Lamp, renamed where no watcher looks")
    names.push(await named())
    check(`stale${told}: a vault plugin linked from outside the vault (one being written), edited there, is as edited at the next request`, JSON.stringify(names) === '["Lamp","Lamp, renamed where no watcher looks"]', names)
    fs.rmSync(path.join(VAULT, ".vaultite/plugins/stalelamp"))
    await asked($)
  } finally {
    fs.rmSync(path.join(VAULT, "Stale/Linked"), { force: true })
    fs.rmSync(path.join(VAULT, ".vaultite/plugins/stalelamp"), { force: true })
    fs.rmSync(out, { recursive: true, force: true })
  }
}

async function patterns($: VaultTest, told: string) {
  const { vault, check, write, VAULT } = $, rel = "Stale/Patterns/A person.md", settings = ".vaultite/plugins/templates/data.json"
  const was = fs.existsSync(path.join(VAULT, settings)) ? fs.readFileSync(path.join(VAULT, settings), "utf8") : null
  write(rel, "---\ntype: person\n---\n")
  await asked($)
  const person = vault.entries.get(rel)?.kind?.type
  write(settings, JSON.stringify({ folder: "Stale/Patterns" }))
  await asked($)
  const pattern = vault.entries.get(rel)?.kind ?? null
  if (was === null) fs.rmSync(path.join(VAULT, settings)); else write(settings, was)
  await asked($)
  check(`stale${told}: a setting an agent edits on disk that changes what a file is (the templates' folder: its notes are no items) holds at the next request, and back`,
    person === "person" && pattern === null && vault.entries.get(rel)?.kind?.type === "person", [person, pattern?.type, vault.entries.get(rel)?.kind?.type])
}

async function swapped($: VaultTest, told: string) {
  const { vault, check, write, VAULT } = $, at = (rel: string) => path.join(VAULT, rel)
  write("Stale/Kept/Note.md", "The folder in place.\n")
  write("Stale/Coming/Note.md", "The folder that takes its place.\n")
  await asked($)
  await moved($, at("Stale/Kept"), at("Stale/Kept.old"))
  await moved($, at("Stale/Coming"), at("Stale/Kept"))
  await asked($)
  const took = vault.entries.get("Stale/Kept/Note.md")?.body.includes("takes its place")
  write("Stale/Kept/Note.md", "Edited after the swap.\n")
  await asked($)
  const edited = vault.entries.get("Stale/Kept/Note.md")?.body.trim()
  write("Stale/Kept.old/Note.md", "The old one, edited after the swap.\n")
  await asked($)
  const now = [edited, vault.entries.get("Stale/Kept.old/Note.md")?.body.trim(), vault.entries.get("Stale/Kept/Note.md")?.body.trim()]
  check(`stale${told}: a folder put in another's place (the old one renamed aside) is the one watched after: an edit in each is read at the next request`,
    took === true && now.join("|") === "Edited after the swap.|The old one, edited after the swap.|Edited after the swap.", [took, now])
}

async function cases($: VaultTest, told: string) {
  const { vault, check, write, VAULT } = $
  write("Stale/lower.md", "A name in lower case.\n")
  write("Stale/lowerdir/In.md", "In a folder named in lower case.\n")
  if (!fs.existsSync(path.join(VAULT, "Stale/LOWER.md"))) return
  await asked($)
  await moved($, path.join(VAULT, "Stale/lower.md"), path.join(VAULT, "Stale/Lower.md"))
  await moved($, path.join(VAULT, "Stale/lowerdir"), path.join(VAULT, "Stale/LowerDir"))
  await asked($)
  const names = [...vault.entries.keys()].filter((r) => /^stale\/lower/i.test(r)).sort()
  check(`stale${told}: a file and a folder renamed only in their letters' case (a disk that ignores case) are under the new names at the next request`,
    names.join() === "Stale/Lower.md,Stale/LowerDir/In.md", names)
}

async function unknown($: VaultTest, told: string) {
  const { vault, check } = $
  await asked($)
  const walks = looks.walks
  await vault.hear(null)
  check(`stale${told}: a watcher that can't say what changed (Windows' buffer ran over) is a walk`, looks.walks - walks === 1, looks.walks - walks)
}

async function together({ check }: VaultTest) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "stale-together-")), note = "Notes/Beside.md", kept = ".vaultite/plugins/provenance/authorship/Notes/Beside.md.json"
  const write = (rel: string, text: string) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text) }
  try {
    const alone = new Vault(root)
    write(note, "First.\n")
    alone.watching(true, () => false)
    await alone.walkNow()
    const walked = alone.walked, strangers = alone.strangers, settings = alone.settingsVersion
    write(note, "Edited, and longer.\n")
    write(kept, '{ "spans": [] }\n')
    await alone.hear([kept, note])
    const got = [alone.walked === walked, alone.strangers - strangers, alone.entries.get(note)?.body.trim(), alone.settingsVersion - settings, alone.entries.has(kept) || alone.others.has(kept)]
    check("stale: a settings file heard with a note (an agent's write, and its authorship kept beside it) is no unknown file: both are read, without a walk",
      JSON.stringify(got) === '[true,0,"Edited, and longer.",1,false]', got)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
}

async function joined($: VaultTest, told: string) {
  const { vault, check, write, sleep } = $, rel = "Stale joined.md"
  await asked($)
  const listings = mock.method(fs.promises, "readdir")
  let late: Promise<unknown> | null = null
  try {
    const walk = vault.synced()
    while (listings.mock.callCount() < 2) await sleep(0)
    write(rel, "Written while a walk was past its folder.\n")
    late = vault.synced({ drained: true })
    await Promise.all([walk, late])
  } finally { listings.mock.restore() }
  const had = vault.entries.has(rel)
  fs.rmSync(path.join($.VAULT, rel), { force: true })
  check(`stale${told}: a request that comes while a walk is under way doesn't take that walk's answer: what was written before it is there`, late !== null && had, late !== null)
}

async function clock($: VaultTest, told: string) {
  const { vault, check } = $
  await asked($)
  const walks = looks.walks
  vault.walked = Date.now() + 3_600_000
  const vouched = vault.vouched()
  await asked($)
  check(`stale${told}: a clock set back (the last walk an hour ahead of now) isn't an index vouched for till then: the next request walks, once`, !vouched && looks.walks - walks === 1 && vault.vouched(), [vouched, looks.walks - walks])
}

async function deaf({ check, sleep }: VaultTest) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "stale-deaf-")), unheard = () => {}
  const { watcher, echo } = watchVault(root, () => true, true, unheard, { wait: 30, rest: 600 })
  const writes = mock.method(fs.promises, "writeFile"), tried = () => writes.mock.calls.filter((c) => String(c.arguments[0]).includes("echo.nosync")).length
  try {
    fs.rmSync(path.join(root, ECHO_DIR), { recursive: true })
    fs.writeFileSync(path.join(root, ECHO_DIR), "a file where the echoes' folder was: none can be written")
    const tries: number[] = [], asks = async () => { const heard = await echo!(); tries.push(heard ? -1 : tried()) }
    await asks(); await asks()
    await sleep(650)
    await asks(); await asks()
    await sleep(650)
    await asks()
    check("stale: a vault whose watcher tells of no echo (a network disk) is asked again after a rest twice as long each time, and answered at once meanwhile",
      tries.join() === "1,1,2,2,2", tries)
  } finally {
    writes.mock.restore()
    watcher.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
}

async function flooded($: VaultTest, told: string, live: Live) {
  const { vault, check, VAULT } = $, dir = path.join(VAULT, "Stale/Flood")
  await asked($)
  const walks = looks.walks
  for (let i = 0; i < 4096; i++) live.add("Stale/Probe.md")
  await asked($)
  check(`stale${told}: more events at once than a watcher's queue is sure to hold is a walk at the next request`, looks.walks - walks === 1, looks.walks - walks)
  if (process.platform !== "linux") return
  const write = (text: string) => execFileSync(process.execPath, ["-e", `for (let i = 0; i < 9000; i++) { const f = process.argv[1] + "/f" + i + ".md"; require("fs").writeFileSync(f, process.argv[2]); require("fs").utimesSync(f, 1, 1 + i) }`, dir, text])
  fs.mkdirSync(dir)
  write("first")
  await asked($)
  write("edited, a longer text")
  await asked($)
  const edited = fs.readdirSync(dir).filter((n) => vault.entries.get(`Stale/Flood/${n}`)?.body.includes("edited")).length
  check(`stale${told}: 9000 files edited while the server was busy, more than Linux's watcher keeps, are all as edited at the next request`, edited === 9000, edited)
  fs.rmSync(dir, { recursive: true })
  await asked($)
}

async function watched($: VaultTest, late: boolean) {
  const told = late && process.platform === "linux" ? ", told late" : ""
  const { Live } = await import("../../../core/live.ts")
  await $.settled()
  const live = new Live($.vault).start({ late })
  try {
    $.write("Stale/Probe.md", "probe.\n")
    await $.vault.synced()
    for (const part of [kinds, patterns, folders, swapped, cases, links, unknown, joined, clock]) await part($, told)
    await flooded($, told, live)
  } finally {
    live.close()
    await $.removeFolder("Stale")
    await $.settled()
  }
}

export default async ($: VaultTest) => {
  for (const late of process.platform === "linux" ? [false, true] : [true]) await watched($, late)
  await together($)
  await deaf($)
}
