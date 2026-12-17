import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { byUser, HTTPError, localDate, type OpCtx, OpError, Plugin, whoOf } from "../../../core/plugins.ts"
import { z } from "zod"
import { expired, folderSize, Gateway, guestPluginsOf, HostPlugins, ID, ROLES, ROOM, type Role, type Share, ShareSchema, sha } from "./gateway.ts"
import { machines, ShareListed, ShareWithLink, type Where } from "./machines.ts"

export const plugin = new Plugin(import.meta.url)

const OWNER = "sharing folders"
const Stored = z.looseObject({ shares: z.record(z.string(), z.unknown()).catch({}), guestPlugins: z.array(z.string()).catch([]) }).catch({ shares: {}, guestPlugins: [] })
const stored = () => Stored.parse(plugin.secrets().share ?? {})

export const shares = (): Record<string, Share> => Object.fromEntries(Object.entries(stored().shares)
  .flatMap(([id, v]) => { const s = ShareSchema.safeParse(v); return s.success ? [[id, s.data]] : [] }))
function save(fn: (all: Record<string, Share>) => void) {
  const all = shares()
  fn(all)
  plugin.saveSecrets({ ...stored(), shares: all })
  mirror()
}
const guestUrls = (): string[] => {
  const urls = plugin.service("mcp:guest-urls")?.()
  return Array.isArray(urls) ? urls.map((u) => String(u).replace(/\/+$/, "")).filter(Boolean) : []
}
const guestUrl = () => guestUrls()[0] ?? ""
const others = machines(plugin, guestUrl)

type People = Record<string, { guest: string; role: Role; expires: string }[]>
let kept: Shared[] = []
const mirror = () => plugin.keep("folders", [...Object.entries(shares()).map(([id, s]) => listed(id, s)), ...kept].filter((s) => !s.expired)
  .reduce<People>((out, s) => ((out[s.folder] ??= []).push({ guest: s.guest, role: s.role, expires: s.expires }), out), {}))
async function refresh() {
  try {
    const w = await others.where()
    plugin.keep("links", w ? linkBase(w) : "")
    kept = w && "host" in w ? await others.passOn(w.host, "share.list", {}, z.array(ShareListed)) : []
  } catch {}
  mirror()
}
plugin.onSync(() => { mirror(); if (!guestUrl()) void refresh() })
const refresher = setInterval(() => { if (!guestUrl()) void refresh() }, 120_000)
refresher.unref()
plugin.onUnload(() => clearInterval(refresher))
plugin.state(() => ({ sharedFolders: plugin.kept<People>("folders", {}), shareLinks: guestUrl() || plugin.kept<string>("links", "") }))

const seen = new Map<string, number>()
const gateway = new Gateway(plugin, shares, (id) => {
  if (Date.now() - (seen.get(id) ?? 0) < 600_000) return
  seen.set(id, Date.now())
  save((all) => { if (all[id]) all[id].used = new Date().toISOString() })
}, (x) => others.keeper((r) => (ID.test(x) ? r.id === x : r.hash === sha(x))), guestUrls)
plugin.provide("share:public", (req, res) => gateway.handle(req, res))
plugin.provide("share:upgrade", (req, socket, head) => gateway.upgrade(req, socket, head))
plugin.provide("share:gateway", () => gateway)
plugin.onChange((paths) => gateway.changed(paths))
const sharedFolders = () => [...new Set(Object.values(shares()).filter((s) => !expired(s)).map((s) => s.folder))]
/** The folders shared now (not expired): the vault's other machines type in their notes here, with the guests. */
plugin.provide("share:folders", sharedFolders)
/** The vault's other machines that share folders now, and which (`within`: asked again when the last answer is older, in ms; 10 s by default). */
plugin.provide("share:hosts", async (within?: number) => (await others.othersNow(within)).filter((o) => o.same && o.folders.length).map(({ m, folders }) => ({ m, folders })))
plugin.route("GET", "share/folders", async (req) => {
  await plugin.ownerOnly(req, "The shared folders")
  return { folders: sharedFolders(), links: guestUrl() || null,
    relayed: Object.entries(shares()).filter(([, s]) => s.via && !expired(s)).map(([id, s]) => ({ id, hash: s.token })) }
}, { lock: false, sync: false })
for (const method of ["GET", "POST", "PUT"]) plugin.route(method, "share/relay", async (req) => {
  await plugin.ownerOnly(req, "Passing on shared folders")
  if (!req.http) throw new HTTPError(400, "only over HTTP")
  return gateway.relayed(req.http)
}, { stream: true, lock: false })
plugin.socket("share/relay", (ws, req) => gateway.attachRelayed(ws, req), {
  accept: async (req) => {
    const why = await plugin.refusal(req, "Passing on shared folders")
    if (why) throw new HTTPError(403, why)
    if (!gateway.admitRelayed(req)) throw new HTTPError(403, "not a guest's socket")
  },
})
const pinger = setInterval(() => {
  for (const [ws, { g }] of gateway.sockets) {
    if (!gateway.holds(g)) ws.terminate()
    else ws.send(JSON.stringify({ type: "ping" }))
  }
}, 25_000)
pinger.unref()
plugin.onUnload(() => clearInterval(pinger))

function folderOf(p: unknown) {
  const rel = String(p ?? "").replaceAll("\\", "/").split("/").filter((x) => x && x !== ".").join("/")
  if (!rel) throw new OpError("name a folder: the whole vault is never shared")
  if (rel.split("/").some((x) => x === ".." || x.startsWith("."))) throw new OpError(`${rel} is hidden: it can't be shared`)
  const abs = plugin.vault.abs(rel)
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) throw new OpError(`no folder '${rel}'`, 404)
  const root = fs.realpathSync.native(plugin.vault.path), real = fs.realpathSync.native(abs)
  if (!real.startsWith(root + path.sep)) throw new OpError(`${rel} is a link to a folder outside the vault: it can't be shared`)
  return path.relative(root, real).split(path.sep).join("/")
}

function reserved(name: string) {
  const who = whoOf("cli", name), companion = String(plugin.peer("companion")?.settings().name ?? "")
  return who.source !== name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40)
    || /^(you|owner|guest|companion|claude|codex|gemini|cursor|chatgpt|agent)$/i.test(name.trim()) || (!!companion && companion.toLowerCase() === name.trim().toLowerCase())
}

async function where(ctx: OpCtx) {
  const w = await others.where(ctx)
  if (!w) throw new OpError("sharing needs a machine of yours on the internet: sign it in to Vaultite Cloud (Settings, Share & sync; vau cloud sign-in), or give it an own tunnel (mcp.public in data/config.json, vau docs mcp)", 409)
  return w
}
const linkBase = (w: Where) => ("here" in w ? w.here : w.url)
async function hostOf(ctx: OpCtx) {
  const w = guestUrl() ? null : await others.where(ctx)
  return w && "host" in w ? w.host : null
}
const changed = () => void refresh()

async function yes(ctx: OpCtx, op: string, params: Record<string, string | number | null | undefined>, what: string) {
  if (byUser(ctx.who) || ctx.who.client?.startsWith("machine/")) return
  const ask = plugin.service("inbox:ask"), answerOf = plugin.service("inbox:answer")
  if (!ask || !answerOf) throw new OpError(`${what} needs the user's yes, asked in the Inbox, which is off: they can do it themselves (a folder's menu, Share…)`, 403)
  const key = sha(JSON.stringify([op, params])).slice(0, 40)
  const event = await ask({ source: "share", key, title: `${ctx.who.label} asks to ${what}`, body: `${op} ${JSON.stringify(params, null, 2)}` })
  const answer = await answerOf(event, 45_000)
  if (answer === "approve" || answer === "deny") plugin.service("inbox:drop")?.("share", key)
  if (answer === "approve") return
  if (answer === "deny") throw new OpError(`The user said no: don't ${what}.`, 403)
  throw new OpError(`Waiting for the user's yes: Vaultite asked them in the Inbox and on their phone whether you may ${what}. Tell them, and run this again with the same arguments once they approve.`, 409)
}

const listed = (id: string, s: Share): Shared => ({ id, folder: s.folder, guest: s.guest, role: s.role, created: s.created, expires: s.expires, expired: expired(s), used: s.used ?? null,
  here: gateway.here(id), plugins: s.plugins ?? [] })
type Shared = z.infer<typeof ShareListed>
const line = (s: Shared) => `- ${s.id}: ${s.folder} with ${s.guest}, ${s.role}, ${s.expired ? "expired" : `until ${localDate(Date.parse(s.expires))}`}${s.here ? ", here now" : s.used ? `, last here ${localDate(Date.parse(s.used))}` : ""}`

plugin.op({
  id: "share.create",
  cli: "share create",
  owner: OWNER,
  summary: "Share a folder with one person: a link of their own, to read it in a browser (and comment or edit, by role) until it expires.",
  help: `The link is shown only now (it's kept as a hash): send it to that person only. They see the folder and nothing else
of the vault; read, comment (margin threads) or edit (its notes). \`days\` it lasts (default 30); \`vau share revoke\` ends it sooner.

  vau share create "Projects/Lighthouse" --guest "Alice Park" --role comment --days 14`,
  kind: "write",
  params: {
    folder: { type: "string", format: "path", required: true, description: "the folder to share (a vault path)" },
    guest: { type: "string", required: true, description: "who it's for: their name, as their comments and edits show" },
    role: { type: "string", enum: ROLES, default: "read", description: "read; comment: and add comments; edit: and change its notes" },
    days: { type: "number", default: 30, description: "how many days the link works (1 to 365)" },
  },
  args: ["folder"],
  lock: false,
  run: async ({ folder, guest, role = "read", days = 30 }, ctx) => {
    const rel = folderOf(folder), name = String(guest).trim().slice(0, 60)
    if (!name) throw new OpError("`guest`: who it's for")
    if (reserved(name)) throw new OpError(`${name} is an agent's name or one the app uses: give the guest their own`)
    if (!ROLES.includes(role)) throw new OpError(`\`role\` is one of ${ROLES.join(", ")}`)
    const n = Math.round(Number(days))
    if (!(n >= 1 && n <= 365)) throw new OpError("`days`: 1 to 365")
    const w = await where(ctx)
    await yes(ctx, "share.create", { folder: rel, guest: name, role, days: n }, `share ${rel} with ${name} (${role}, ${n} days) over the internet`)
    if ("host" in w) {
      const made = await others.passOn(w.host, "share.create", { folder: rel, guest: name, role, days: n }, ShareWithLink)
      changed()
      return made
    }
    const url = linkBase(w)
    const id = crypto.randomBytes(8).toString("base64url"), token = crypto.randomBytes(32).toString("base64url")
    const s: Share = { folder: rel, guest: name, role, created: new Date().toISOString(), expires: new Date(Date.now() + n * 86_400_000).toISOString(), token: sha(token),
      ...("via" in w ? { via: w.via.id } : {}),
      room: (({ notes, bytes }) => ({ notes: notes + ROOM.notes, bytes: bytes + ROOM.bytes }))(folderSize(plugin.vault, rel)) }
    save((all) => { all[id] = s })
    return { ...listed(id, s), link: `${url}/s/${token}` }
  },
  text: (r) => `Shared ${r.folder} with ${r.guest} (${r.role}) until ${localDate(Date.parse(r.expires))}: ${r.link}\nThis link is shown only now: send it to ${r.guest} only.`,
  did: (p) => ({ action: "settings", text: `Shared ${p.folder} with ${p.guest}`, paths: [String(p.folder)] }),
})

plugin.op({
  id: "share.list",
  cli: "share list",
  owner: OWNER,
  summary: "The folders shared and with whom: role, until when, when they were last there.",
  help: "  vau share list\n  vau share list Projects/Lighthouse",
  kind: "read",
  params: { folder: { type: "string", format: "path", description: "only this folder's shares" } },
  args: ["folder"],
  run: async ({ folder }, ctx) => {
    const w = await others.where(ctx), host = w && "host" in w ? w.host : null
    plugin.keep("links", !!w)
    const theirs = host ? await others.passOn(host, "share.list", folder ? { folder } : {}, z.array(ShareListed)) : []
    if (host && !folder) { kept = theirs; mirror() }
    return [...theirs, ...Object.entries(shares()).filter(([, s]) => !folder || s.folder === folder).map(([id, s]) => listed(id, s))]
      .sort((a, b) => a.folder.localeCompare(b.folder) || a.created.localeCompare(b.created))
  },
  text: (r: Shared[]) => (r.length ? r.map(line).join("\n") : "No folder is shared."),
})

plugin.op({
  id: "share.update",
  cli: "share update",
  owner: OWNER,
  summary: "Change what a share's guest may do (read, comment, edit), or how long their link works from now; the link stays the same.",
  help: "Its id is in `vau share list`.\n\n  vau share update <id> --role edit\n  vau share update <id> --days 30",
  kind: "write",
  params: {
    id: { type: "string", required: true, description: "the share's id (vau share list)" },
    role: { type: "string", enum: ROLES, description: "read; comment: and add comments; edit: and change its notes" },
    days: { type: "number", description: "the link works this many days from now (1 to 365)" },
    plugins: { type: "array", items: { type: "string" }, description: "the guest-safe plugins its guest loads beyond every share's (vau share guest-plugins); none: only those" },
  },
  args: ["id"],
  lock: false,
  run: async ({ id, role, days, plugins }, ctx) => {
    if (role !== undefined && !ROLES.includes(role)) throw new OpError(`\`role\` is one of ${ROLES.join(", ")}`)
    const n = days === undefined ? null : Math.round(Number(days))
    if (n !== null && !(n >= 1 && n <= 365)) throw new OpError("`days`: 1 to 365")
    if ([role, n ?? undefined, plugins].every((x) => x === undefined)) throw new OpError("say what changes: `role`, `days` or `plugins`")
    let s = shares()[id]
    const host = s ? null : await hostOf(ctx), there = kept.find((x) => x.id === id)
    if (!s && !host) throw new OpError(`no share ${id} (vau share list)`, 404)
    const who = s ?? there
    const ids = plugins === undefined ? undefined : [...new Set(plugins.map(String))]
    await yes(ctx, "share.update", { id, role, days: n, plugins: ids?.join(",") }, `change ${who ? `${who.guest}'s access to ${who.folder}` : `a share's access (${id})`} (${changes(role, n, ids)})`)
    if (host) {
      const r = await others.passOn(host, "share.update", { id, role, days: n ?? undefined, plugins: ids }, ShareListed)
      changed()
      return r
    }
    s = shares()[id]
    if (!s) throw new OpError(`no share ${id} (vau share list)`, 404)
    const was = s.role
    if (ids) await guestSafe(ids)
    save((all) => { all[id] = updated(all[id], role, n, ids) })
    if ((role && role !== was) || ids) gateway.close(id)
    return listed(id, shares()[id])
  },
  text: (r) => `${r.guest} can ${r.role === "read" ? "view" : r.role} ${r.folder} until ${localDate(Date.parse(r.expires))}${r.plugins?.length ? `, with ${r.plugins.join(", ")}` : ""}.`,
  did: (p) => ({ action: "settings", text: `Changed a share (${p.id})` }),
})

plugin.op({
  id: "share.new-link",
  cli: "share new-link",
  owner: OWNER,
  summary: "Give a share's guest a new link: the one they have stops working at once (their open pages too); their access stays as it was.",
  help: `Links are kept only as a hash, so one that's lost can't be shown again: this makes another, shown only now, to send
to the same person. Its id is in \`vau share list\`.

  vau share new-link <id>`,
  kind: "write",
  params: { id: { type: "string", required: true, description: "the share's id (vau share list)" } },
  args: ["id"],
  lock: false,
  run: async ({ id }, ctx) => {
    let s = shares()[id]
    const host = s ? null : await hostOf(ctx), there = kept.find((x) => x.id === id)
    if (!s && !host) throw new OpError(`no share ${id} (vau share list)`, 404)
    const who = s ?? there
    await yes(ctx, "share.new-link", { id }, who ? `give ${who.guest} a new link to ${who.folder} (their link stops working)` : `give a share's guest a new link (${id})`)
    if (host) {
      const r = await others.passOn(host, "share.new-link", { id }, ShareWithLink)
      changed()
      return r
    }
    s = shares()[id]
    if (!s) throw new OpError(`no share ${id} (vau share list)`, 404)
    const w = await where(ctx)
    if ("host" in w) throw new OpError(`${w.host.label} keeps this vault's shares now: this one can't make its links`, 409)
    const token = crypto.randomBytes(32).toString("base64url")
    save((all) => { all[id] = { ...all[id], token: sha(token), ...("via" in w ? { via: w.via.id } : {}) }; if (!("via" in w)) delete all[id].via })
    gateway.close(id)
    return { ...listed(id, shares()[id]), link: `${linkBase(w)}/s/${token}` }
  },
  text: (r) => `${r.guest}'s new link to ${r.folder}: ${r.link}\nTheir old link stops working. This one is shown only now: send it to ${r.guest} only.`,
  did: (p) => ({ action: "settings", text: `Gave a share a new link (${p.id})` }),
})

plugin.op({
  id: "share.revoke",
  cli: "share revoke",
  owner: OWNER,
  summary: "Turn a share off: its link stops working at once, and its guest's open pages stop.",
  help: "Its id is in `vau share list`.\n\n  vau share revoke <id>",
  kind: "destructive",
  params: { id: { type: "string", required: true, description: "the share's id (vau share list)" } },
  args: ["id"],
  lock: false,
  run: async ({ id }, ctx) => {
    let s = shares()[id]
    const host = s ? null : await hostOf(ctx), there = kept.find((x) => x.id === id)
    if (!s && !host) throw new OpError(`no share ${id} (vau share list)`, 404)
    const who = s ?? there
    await yes(ctx, "share.revoke", { id }, who ? `stop sharing ${who.folder} with ${who.guest}` : `turn off a share (${id})`)
    if (host) {
      const r = await others.passOn(host, "share.revoke", { id }, ShareListed)
      changed()
      return r
    }
    s = shares()[id]
    if (!s) throw new OpError(`no share ${id} (vau share list)`, 404)
    save((all) => { delete all[id] })
    gateway.close(id)
    return listed(id, s)
  },
  text: (r) => `${r.guest} can't open ${r.folder} any more.`,
  did: (p) => ({ action: "settings", text: `Stopped sharing (${p.id})` }),
})

function updated(s: Share, role?: Role, n?: number | null, ids?: string[]): Share {
  const next = { ...s }
  if (role) next.role = role
  if (n) next.expires = new Date(Date.now() + n * 86_400_000).toISOString()
  if (ids) next.plugins = ids
  return next
}
const changes = (role?: string, n?: number | null, ids?: string[]) =>
  [role, n && `${n} days`, ids && `plugins: ${ids.join(", ") || "none of its own"}`].filter(Boolean).join(", ")
const installed = async () => HostPlugins.parse(await plugin.host.api("GET", "plugins"))
const vaultChoice = () => stored().guestPlugins
gateway.everyShare = vaultChoice
async function guestSafe(ids: string[]) {
  const rows = await installed()
  for (const x of ids) {
    const p = rows.find((r) => r.id === x)
    if (!p) throw new OpError(`\`plugins\`: no installed plugin '${x}' (vau share plugins lists the ones guests may load)`, 404)
    if (p.guestSafe !== true) throw new OpError(`\`plugins\`: ${x} doesn't say it's guest-safe (its manifest's "guestSafe"), so it never loads for guests`)
  }
}

plugin.op({
  id: "share.plugins",
  cli: "share plugins",
  owner: OWNER,
  summary: "The installed plugins guests may load (they say they're guest-safe), and whether each is on for every share's guests or a share's own.",
  help: `A guest's page draws a third-party plugin's blocks only when both say yes: the plugin (\`"guestSafe": true\` in its
manifest: it only draws, and needs nothing a guest can't do) and you, for every share (\`vau share guest-plugins columns\`)
or one (\`vau share update <id> --plugins columns,tabs\`); the share sheet's menu for a person does both. Its code
runs in the guest's browser with the guest's access only. Kanban, Excalidraw and Dataview are always theirs when on.

  vau share plugins`,
  kind: "read",
  params: {},
  run: async () => {
    const rows = await installed(), all = vaultChoice(), loads = new Set(guestPluginsOf(rows, all).map((p) => p.id))
    return rows.filter((p) => p.guestSafe === true).map((p) => ({ id: p.id, name: p.name ?? p.id, on: !!p.on, everyShare: all.includes(p.id),
      loads: loads.has(p.id), shares: Object.entries(shares()).filter(([, s]) => s.plugins?.includes(p.id)).map(([id]) => id) }))
  },
  text: (r: { id: string; name: string; on: boolean; everyShare: boolean; shares: string[] }[]) => r.length
    ? r.map((p) => `- ${p.id} (${p.name}): ${!p.on ? "off here" : p.everyShare ? "every share's guests" : p.shares.length ? `shares ${p.shares.join(", ")}` : "no guests yet"}`).join("\n")
    : "No installed plugin says it's guest-safe.",
})

plugin.op({
  id: "share.guest-plugins",
  cli: "share guest-plugins",
  owner: OWNER,
  summary: "Choose the guest-safe plugins every share's guests load (a share can add its own: share update --plugins); none: only theirs.",
  help: "Kept on the machine that keeps the shares, as they are. `vau share plugins` lists the ones that may.\n\n  vau share guest-plugins columns,tabs\n  vau share guest-plugins ''",
  kind: "write",
  params: { plugins: { type: "array", items: { type: "string" }, required: true, description: "installed plugins that say they're guest-safe (vau share plugins); none: none for every share" } },
  args: ["plugins"],
  lock: false,
  run: async ({ plugins }, ctx) => {
    const ids = [...new Set(plugins.map(String).filter(Boolean))]
    await yes(ctx, "share.guest-plugins", { plugins: ids.join(",") }, `let every share's guests load ${ids.join(", ") || "no plugin of yours"}`)
    const host = await hostOf(ctx)
    if (host) return others.passOn(host, "share.guest-plugins", { plugins: ids }, z.object({ plugins: z.array(z.string()) }))
    await guestSafe(ids)
    plugin.saveSecrets({ ...stored(), guestPlugins: ids })
    for (const id of Object.keys(shares())) gateway.close(id)
    return { plugins: ids }
  },
  text: (r) => (r.plugins.length ? `Every share's guests load ${r.plugins.join(", ")}.` : "No plugin of yours loads for every share's guests."),
  did: () => ({ action: "settings", text: "Chose the plugins every share's guests load" }),
})
