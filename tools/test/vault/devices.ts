import fs from "node:fs"
import path from "node:path"
import type { Any, VaultTest } from "./harness.ts"

export default async ($: VaultTest) => {
  const { api, check } = $
  // The user's devices (plugins/core/tabs): each app and browser's tabs, named by what it is and where, renamed by the
  // user, closed from another device only while it's open.
  const from = (ua: string, extra: Record<string, string> = {}) =>
    ({ headers: { "user-agent": ua, ...extra }, socket: { remoteAddress: "127.0.0.1" } }) as Any
  const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36"
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
  const tabs = [{ to: "file:Notes/Idea.md" }, { to: "view:connections", label: "Connections" }]
  await api("PUT", "tabs/devices/brave0000001", { tabs }, from(MAC, { "sec-ch-ua": '"Brave";v="155", "Chromium";v="155", "Not(A:Brand";v="24"' }))
  await api("PUT", "tabs/devices/chromium0001", { tabs }, from(MAC, { "sec-ch-ua": '"Chromium";v="155", "Not(A:Brand";v="24"' }))
  await api("PUT", "tabs/devices/iphone000001", { tabs }, from(IPHONE, { "sec-ch-ua": '"Chromium";v="155"' }))
  const named = async () => Object.fromEntries((((await api("GET", "tabs/devices"))[1] as Any).devices as Any[]).map((d) => [d.id, d]))
  let all = await named()
  check("devices: a Chromium browser is named by its brand, not \"Chrome\"", all.brave0000001?.name === "Brave on Mac" && all.chromium0001?.name === "Chromium on Mac", all)
  check("devices: a phone's browser by its system (and its user agent, whatever hints come with it)", all.iphone000001?.name === "Safari on iPhone" && all.iphone000001.kind === "phone", all.iphone000001)
  check("devices: none is open (no window says it's that device)", Object.values(all).every((d: Any) => !d.live))
  await api("POST", "tabs/devices/brave0000001/label", { label: "Desk" })
  await api("PUT", "tabs/devices/brave0000001", { tabs: tabs.slice(0, 1) }, from(MAC, { "sec-ch-ua": '"Brave";v="155"' }))
  all = await named()
  check("devices: the user's name for one stays as it sends its tabs", all.brave0000001?.label === "Desk" && all.brave0000001.tabs.length === 1, all.brave0000001)
  await api("POST", "tabs/devices/brave0000001/label", { label: "" })
  check("devices: and an empty one gives it its own back", !(await named()).brave0000001?.label)
  const [status] = await api("POST", "tabs/devices/brave0000001/close", {})
  check("devices: tabs can't be closed on a device that isn't open", status === 409, status)
  const [, here] = await api("GET", "tabs/devices/here")
  check("devices: the server says which devices have windows open on it", Array.isArray(here?.devices), here)
  const [, listed] = await api("POST", "ops/tabs.devices", {})
  check("devices: vau tabs devices lists them with their tabs", listed?.devices?.length === 3 && listed.devices[0].tabs.length === 1, listed)
  const [shut, why] = await api("POST", "ops/tabs.device-close", { device: "safari on iphone" })
  check("devices: vau tabs device-close finds one by name, and says it isn't open", shut === 409 && /Safari on iPhone isn't open now/.test(why?.error), [shut, why])
  const dir = path.join($.VAULT, ".vaultite/plugins/tabs")
  check("devices: kept by the server, nothing written into the vault", !fs.existsSync(dir) || !fs.readdirSync(dir).some((f) => f.startsWith("device-")))
  for (const id of ["brave0000001", "chromium0001", "iphone000001"]) await api("DELETE", `tabs/devices/${id}`)
  check("devices: forgotten, they're gone", !Object.keys(await named()).length)
  // A device's file from before (iCloud carried them between machines): taken in at the next start, then removed.
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, "device-oldmac000001.json"), JSON.stringify({ name: "Mac app on Studio", kind: "desktop", at: new Date().toISOString(), tabs: [{ to: "file:Notes/Idea.md" }] }))
  all = await named()
  check("devices: a device's file from before is taken in, and removed", all.oldmac000001?.name === "Mac app on Studio" && all.oldmac000001.tabs[0].to === "file:Notes/Idea.md" &&
    !fs.existsSync(path.join(dir, "device-oldmac000001.json")), all)
  await api("DELETE", "tabs/devices/oldmac000001")

  await organizing($)
}

async function organizing({ api, check }: VaultTest) {
  const { placeOf, planOf, looseOf } = await import("../../../plugins/core/tabs/organize.ts")
  check("organize tabs: a tab's place in words: a note's path, a page's address without its query or container, a terminal",
    placeOf("file:Projects/Lighthouse/Plan.md").kind === "note" && placeOf("view:web/@work/https://github.com/lighthouse/app/pull/4?x=1").where === "github.com/lighthouse/app/pull/4"
    && placeOf("view:terminal/k3j2h1g0").kind === "terminal", placeOf("view:web/@work/https://github.com/lighthouse/app/pull/4?x=1"))
  const tab = (id: string, extra: Any = {}) => ({ id, title: `Tab ${id}`, where: [`file:${id}.md`], ...extra })
  const ask = { tabs: [tab("a"), tab("b"), tab("c", { pinned: true }), tab("d", { group: "gx" }), tab("e"), tab("f"), tab("g")],
    groups: [{ id: "gx", name: "Lighthouse" }] }
  check("organize tabs: only loose tabs are sorted (no pinned, none in a group), or one group's with scope",
    looseOf(ask).map((t) => t.id).join() === "a,b,e,f,g" && looseOf({ ...ask, scope: "gx" }).map((t) => t.id).join() === "d")
  const plan = planOf(ask, { new: [{ name: "Trip to Lisbon now.", tabs: [2, 3, 3, 9] }, { name: "Alone", tabs: [3] }, { name: "lighthouse", tabs: [4] }, null],
    join: [{ group: "g1", tabs: [1, 5] }, { group: "g7", tabs: [3] }] })
  check("organize tabs: an answer keeps tabs it was given, each once; drops lone and unknown groups; a known group's name joins it",
    JSON.stringify(plan.groups) === JSON.stringify([{ name: "Trip to Lisbon now", tabs: ["b", "e"] }, { group: "gx", tabs: ["a", "g", "f"] }]), plan)
  const [st, none] = await api("POST", "tabs/organize", { tabs: [tab("a"), tab("b", { pinned: true })], groups: [] })
  const [bad] = await api("POST", "tabs/organize", { tabs: "all of them" })
  check("organize tabs: fewer than 2 loose tabs: nothing to do, Claude not asked; a malformed ask refused", st === 200 && none.groups.length === 0 && bad === 400, [st, none, bad])
}
