import fs from "node:fs"
import path from "node:path"
import type { Any, VaultTest } from "./harness.ts"

type Guest = { cookie: string; at: string }
type Asks = { op: (id: string, params: Any) => Promise<Any>; get: (p: string, headers?: Record<string, string>) => Promise<Response> }
const IDS = ["lanes", "flare"]

function plugin($: VaultTest, id: string, safe: boolean) {
  const manifest: Any = { id, name: id === "lanes" ? "Lanes" : "Flare", description: "Made up: columns of a note.", version: "1.0.0",
    disclosures: {}, blocks: { [id]: { description: "a note's sections side by side", options: {} } } }
  if (safe) manifest.guestSafe = true
  $.write(`.vaultite/plugins/${id}/manifest.json`, JSON.stringify(manifest))
  $.write(`.vaultite/plugins/${id}/index.tsx`, `import { definePlugin } from "@vaultite"\nexport default definePlugin({ blocks: { ${id}: () => <div data-${id}>${id}</div> } })\n`)
}

async function install($: VaultTest) {
  plugin($, "lanes", true)
  plugin($, "flare", false)
  $.vault.setConfig("plugins", { ...$.vault.config("plugins"), enabled: [...($.vault.config("plugins").enabled ?? []), ...IDS] })
  await $.app.syncPlugins()
  const rows = async (): Promise<Any> => (await $.api("GET", "plugins"))[1]
  for (const id of IDS) await $.api("POST", "ops/plugin.allow", { id, hash: (await rows()).find((p: Any) => p.id === id)?.hash })
  let lanes: Any = null
  for (let i = 0; i < 100 && !lanes?.bundle; i++, await $.sleep(100)) lanes = (await rows()).find((p: Any) => p.id === "lanes")
  return { lanes, flare: (await rows()).find((p: Any) => p.id === "flare") }
}

async function uninstall($: VaultTest) {
  await $.app.callOp("share.guest-plugins", { plugins: [] }, { client: "app/web", agent: null, label: "You", source: "app" })
  $.vault.setConfig("plugins", { ...$.vault.config("plugins"), enabled: ($.vault.config("plugins").enabled ?? []).filter((x: string) => !IDS.includes(x)) })
  for (const id of IDS) {
    fs.rmSync(path.join($.VAULT, `.vaultite/plugins/${id}`), { recursive: true, force: true })
    $.app.vaultPlugins.trust.forget(id)
  }
  await $.app.syncPlugins()
}

export async function guestPlugins($: VaultTest, asks: Asks, mine: { id: string } & Guest, other: Guest) {
  const { lanes, flare } = await install($)
  const as = (g: Guest) => ({ cookie: g.cookie })
  const guest = {
    theirs: async (g: Guest): Promise<string[]> => (await (await asks.get(`${g.at}/api/state`, as(g))).json()).state.vaultPlugins.map((p: Any) => p.id),
    code: (g: Guest) => asks.get(`${g.at}/api/plugins/lanes/${lanes?.bundle}/bundle.js`, as(g)),
    page: async (g: Guest) => $.built ? /window\.vaultiteShare = (.*)<\/script>/.exec(await (await asks.get(`${g.at}/`, as(g))).text())?.[1] ?? "" : "lanes",
  }
  try {
    $.check("share plugins: a guest-safe plugin is listed for the owner, one that isn't never", lanes?.guestSafe === true && !flare?.guestSafe
      && JSON.stringify((await asks.op("share.plugins", {})).map((p: Any) => p.id)) === JSON.stringify(["lanes"]), lanes)
    await oneShare($, asks, guest, mine, other)
    await everyShare($, asks, guest, mine, other)
  } finally {
    await uninstall($)
  }
}

type Seen = { theirs: (g: Guest) => Promise<string[]>; code: (g: Guest) => Promise<Response>; page: (g: Guest) => Promise<string> }

async function oneShare($: VaultTest, { op }: Asks, { theirs, code, page }: Seen, mine: { id: string } & Guest, other: Guest) {
  $.check("share plugins: before the owner says yes, a guest loads none of it (its code neither)", !(await theirs(mine)).includes("lanes") && (await code(mine)).status === 403
    && !(await page(mine)).includes("lanes") === $.built)
  const refused = await op("share.update", { id: mine.id, plugins: ["flare"] }), none = await op("share.update", { id: mine.id, plugins: ["nope"] })
  $.check("share plugins: a share takes only an installed plugin that says it's guest-safe", /guest-safe/.test(String(refused.error)) && none.status === 404, [refused, none])
  const set = await op("share.update", { id: mine.id, plugins: ["lanes"] })
  const js = await code(mine)
  $.check("share plugins: turned on for one share, its guest loads it: listed, its code served, in their page's plugins", set.plugins?.includes("lanes")
    && (await theirs(mine)).includes("lanes") && js.status === 200 && (await js.text()).includes("data-lanes") && (await page(mine)).includes("lanes"), set)
  $.check("share plugins: another share's guest doesn't", !(await theirs(other)).includes("lanes") && (await code(other)).status === 403)
  await op("share.update", { id: mine.id, plugins: [] })
}

async function everyShare($: VaultTest, { op }: Asks, { theirs }: Seen, mine: Guest, other: Guest) {
  const refused = await op("share.guest-plugins", { plugins: IDS }), set = await op("share.guest-plugins", { plugins: ["lanes"] })
  $.check("share plugins: every share takes only guest-safe plugins too", /guest-safe/.test(String(refused.error)) && set.plugins?.[0] === "lanes", [refused, set])
  $.check("share plugins: turned on for every share, every guest loads it; one that isn't guest-safe never, whatever the owner says",
    (await theirs(other)).includes("lanes") && (await theirs(mine)).includes("lanes") && !(await theirs(other)).includes("flare"))
  const listed = (await op("share.plugins", {}))[0]
  $.check("share plugins: the list says it's on for every share", listed?.everyShare === true && listed.loads === true, listed)
  $.vault.setConfig("plugins", { ...$.vault.config("plugins"), enabled: ($.vault.config("plugins").enabled ?? []).filter((x: string) => x !== "lanes") })
  await $.app.syncPlugins()
  $.check("share plugins: turned off in the vault, no guest loads it", !(await theirs(other)).includes("lanes"))
}
