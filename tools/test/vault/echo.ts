import fs from "node:fs"
import path from "node:path"
import type { Any, VaultTest } from "./harness.ts"
import { request } from "../fakes.ts"
import { looks } from "../../../core/listing.ts"

const agent = () => request({ "x-vaultite-client": "cli", "x-vaultite-agent": "claude-code" }, { remote: "127.0.0.1" })
const REL = "Notes/Echo.md", LAMP = ".vaultite/plugins/echolamp/manifest.json"

async function servedAsServerTsDoes({ app, publicOf }: VaultTest, method: string, route: string, body: Any = {}): Promise<[number, Any]> {
  const http = agent(), parts = route.split("/")
  if (!app.unsynced(method, parts)) await app.syncPlugins({ trusting: app.trusts(http), http })
  const res = await app.run(method, parts, {}, body, http)
  return [res.status, publicOf(res.body)]
}

async function found($: VaultTest, word: string, file = REL) {
  const [st, hits] = await servedAsServerTsDoes($, "POST", "ops/file.search", { query: word })
  return st === 200 && JSON.stringify(hits).includes(file)
}

async function lampNamed($: VaultTest) {
  return (await servedAsServerTsDoes($, "GET", "plugins"))[1].find((p: Any) => p.id === "echolamp")?.name ?? null
}

async function lamp($: VaultTest, name: string | null) {
  const file = path.join($.VAULT, LAMP)
  if (name === null) fs.rmSync(path.dirname(file), { recursive: true })
  else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ id: "echolamp", name, description: "Made up." })) }
  return lampNamed($)
}

function since(was: typeof looks) {
  const stale = Object.entries(looks.stale).filter(([, n], i) => n > Object.values(was.stale)[i]!).map(([why]) => why)
  return { walks: looks.walks - was.walks, stats: looks.stats - was.stats, plugins: looks.plugins - was.plugins, unheard: looks.unheard - was.unheard, stale }
}
const now = () => ({ ...looks, stale: { ...looks.stale } })

async function edits($: VaultTest, told: string) {
  const start = now(), stale: number[] = []
  for (let i = 0; i < 20; i++) {
    const word = `lanternecho${i}x${"y".repeat(i)}`
    fs.writeFileSync(path.join($.VAULT, REL), `Edit ${i}: ${word}.\n`)
    if (!await found($, word)) stale.push(i)
  }
  const edited = since(start)
  $.check(`echo${told}: a file an agent edits straight on disk is found by its next request at once, 20 times of 20`, !stale.length, stale)
  $.check(`echo${told}: ...with no walk of the vault while its echoes are heard in time (one at most: the watcher is vouched for 10 s) and a few stats a request`,
    edited.unheard > 0 || (edited.walks <= 1 && edited.stats < 40 * 20), edited)
  const was = now(), names = new Set<unknown>()
  for (let i = 0; i < 10; i++) names.add(await lampNamed($))
  const asked = since(was)
  $.check(`echo${told}: its requests with nothing changed between answer the same, and while its echoes are heard in time look at nothing: no walk, no stat, no vault plugin's folder`,
    [...names].join() === "Lamp" && (asked.unheard > 0 || asked.walks + asked.stats + asked.plugins === 0), [asked, [...names]])
}

async function makes($: VaultTest, told: string) {
  const missed: number[] = []
  for (let i = 0; i < 8; i++) {
    const made = `Notes/Echo ${i}.md`, word = `lanternnew${i}`
    fs.writeFileSync(path.join($.VAULT, made), `${word}\n`)
    const there = await found($, word, made)
    fs.rmSync(path.join($.VAULT, made))
    if (!there || await found($, word, made)) missed.push(i)
  }
  $.check(`echo${told}: a file an agent makes, then deletes, is found and then not, each at its next request`, !missed.length, missed)
}

async function walksOfAReadWithNothingHeard({ vault }: VaultTest) {
  let read = since(now())
  for (let tries = 0; tries < 5; tries++) {
    await vault.synced()
    const heard = () => `${vault.heardCount}:${vault.settingsVersion}`, before = heard(), was = now()
    await vault.synced({ drained: true })
    read = since(was)
    if (!read.walks || heard() === before) return read
  }
  return read
}

async function watched($: VaultTest, late: boolean) {
  const { VAULT, check, vault, write } = $, abs = path.join(VAULT, REL)
  const told = late && process.platform === "linux" ? ", told late" : ""
  const { Live } = await import("../../../core/live.ts")
  await $.settled()
  const live = new Live(vault).start({ late })
  try {
    for (let i = 0; i < 40 && !vault.entries.get(REL)?.body.includes(`probe ${i - 1}.`); i++) { write(REL, `probe ${i}.\n`); await $.sleep(100) }
    const read = await walksOfAReadWithNothingHeard($)
    check(`echo${told}: an agent's read with nothing heard, its echo heard in time, doesn't walk (a read that heard a late event of an earlier area, as a delete Windows tells once its handles close, is taken again)`,
      read.unheard > 0 || read.walks === 0, read)
    const names = [await lamp($, "Lamp")]
    await edits($, told)
    await makes($, told)
    names.push(await lamp($, "Lamp, renamed"), await lamp($, null))
    check(`echo${told}: a vault plugin an agent makes, edits, then deletes on disk is as it left it at its next request`, JSON.stringify(names) === '["Lamp","Lamp, renamed",null]', names)
    await walksOfAReadWithNothingHeard($)
    const was = now()
    fs.writeFileSync(abs, "Edited by an agent, then written through the API.\n")
    const [put] = await servedAsServerTsDoes($, "PUT", "file", { path: REL, text: "Written through the API.\n", base: "Edited by an agent, then written through the API.\n" })
    const wrote = since(was)
    check(`echo${told}: an agent's write after its edit on disk has that edit as its base`, put === 200 && $.read(REL) === "Written through the API.\n", [put, $.read(REL)])
    check(`echo${told}: ...without a walk while its echoes are heard in time, the vault's plugins looked at once, not again after it`,
      wrote.unheard > 0 || (wrote.walks === 0 && wrote.plugins <= 1), wrote)
    fs.rmSync(path.join(VAULT, ".vaultite/echo.nosync"), { recursive: true, force: true })
    fs.writeFileSync(abs, "Edited with the echoes' folder gone.\n")
    check(`echo${told}: with no echo to hear (its folder gone), the walk answers as before`, await found($, "echoes' folder gone"))
  } finally {
    live.close()
  }
}

export default async ($: VaultTest) => {
  for (const late of process.platform === "linux" ? [false, true] : [true]) await watched($, late)
  const host = $.app.plugins.find((p) => p.id === "terminal")!
  const stand = { id: "terminal.lantern", summary: "Nothing of the vault (a stand-in).", kind: "read" as const, sync: false as const, run: () => ({ lit: true }) }
  host.ops.push(stand)
  try {
    const was = { ...looks }
    const [st, b] = await servedAsServerTsDoes($, "POST", "ops/terminal.lantern")
    $.check("echo: an op that reads no vault file (sync: false) is answered with no walk and no stat, even to an agent with no watcher",
      st === 200 && b.lit === true && looks.walks === was.walks && looks.stats === was.stats && $.app.unsynced("POST", ["ops", "terminal.lantern"]), [st, b, looks, was])
  } finally {
    host.ops.splice(host.ops.indexOf(stand), 1)
    fs.rmSync(path.join($.VAULT, REL), { force: true })
    await $.vault.synced()
  }
}
