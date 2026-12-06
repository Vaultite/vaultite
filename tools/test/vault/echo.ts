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

async function edits($: VaultTest, told: string) {
  const walks = looks.walks, stats = looks.stats, stale: number[] = []
  for (let i = 0; i < 20; i++) {
    const word = `lanternecho${i}x${"y".repeat(i)}`
    fs.writeFileSync(path.join($.VAULT, REL), `Edit ${i}: ${word}.\n`)
    if (!await found($, word)) stale.push(i)
  }
  const per = { walks: (looks.walks - walks) / 20, stats: Math.round((looks.stats - stats) / 20) }
  $.check(`echo${told}: a file an agent edits straight on disk is found by its next request at once, 20 times of 20`, !stale.length, stale)
  $.check(`echo${told}: ...with no walk of the vault (one at most: the watcher is vouched for 10 s) and a few stats a request`, per.walks <= 1 / 20 && per.stats < 40, per)
  const was = { ...looks }, names = new Set<unknown>()
  for (let i = 0; i < 10; i++) names.add(await lampNamed($))
  $.check(`echo${told}: its requests with nothing changed between look at nothing: no walk, no stat, no vault plugin's folder`,
    looks.walks === was.walks && looks.stats === was.stats && looks.plugins === was.plugins && [...names].join() === "Lamp", [was, looks, [...names]])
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
  let walked = 0
  for (let tries = 0; tries < 5; tries++) {
    await vault.synced()
    const heard = () => `${vault.heardCount}:${vault.settingsVersion}`, before = heard(), walks = looks.walks
    await vault.synced({ drained: true })
    walked = looks.walks - walks
    if (!walked || heard() === before) return walked
  }
  return walked
}

async function watched($: VaultTest, late: boolean) {
  const { VAULT, check, vault, write } = $, abs = path.join(VAULT, REL)
  const told = late && process.platform === "linux" ? ", told late" : ""
  const { Live } = await import("../../../core/live.ts")
  const live = new Live(vault).start({ late })
  try {
    for (let i = 0; i < 40 && !vault.entries.get(REL)?.body.includes(`probe ${i - 1}.`); i++) { write(REL, `probe ${i}.\n`); await $.sleep(100) }
    const walked = await walksOfAReadWithNothingHeard($)
    check(`echo${told}: an agent's read with nothing heard doesn't walk (a read that heard a late event of an earlier area, as a delete Windows tells once its handles close, is taken again)`, walked === 0, walked)
    const names = [await lamp($, "Lamp")]
    await edits($, told)
    await makes($, told)
    names.push(await lamp($, "Lamp, renamed"), await lamp($, null))
    check(`echo${told}: a vault plugin an agent makes, edits, then deletes on disk is as it left it at its next request`, JSON.stringify(names) === '["Lamp","Lamp, renamed",null]', names)
    await vault.synced()
    const walks = looks.walks
    const folders = looks.plugins
    fs.writeFileSync(abs, "Edited by an agent, then written through the API.\n")
    const [put] = await servedAsServerTsDoes($, "PUT", "file", { path: REL, text: "Written through the API.\n", base: "Edited by an agent, then written through the API.\n" })
    check(`echo${told}: an agent's write after its edit on disk has that edit as its base, without a walk, the vault's plugins looked at once, not again after it`,
      put === 200 && looks.walks === walks && looks.plugins - folders <= (WINDOWS_TELLS_OF_THE_WRITE_BEFORE_IT_ENDS ? 2 : 1), [put, looks.walks - walks, looks.plugins - folders])
    fs.rmSync(path.join(VAULT, ".vaultite/echo.nosync"), { recursive: true, force: true })
    fs.writeFileSync(abs, "Edited with the echoes' folder gone.\n")
    check(`echo${told}: with no echo to hear (its folder gone), the walk answers as before`, await found($, "echoes' folder gone"))
  } finally {
    live.close()
  }
}

const WINDOWS_TELLS_OF_THE_WRITE_BEFORE_IT_ENDS = process.platform === "win32"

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
