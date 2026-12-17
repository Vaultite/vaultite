import type { VaultTest } from "./harness.ts"

export async function workspaceLook({ api, check, readWs, write, WS_DIR, clearWs, vars: { vau } }: VaultTest) {
  await guideChecks(vau, check)
  const changed = await vau("workspace", "look", "9", "--name", "Drafts", "--icon", "origami", "--tint", "teal", "--container", "work")
  const list = await vau("workspace")
  check("workspace: CLI names and lists the complete look", changed.code === 0 && list.out.includes("Drafts") && list.out.includes("Browser containers: personal, work, agents") &&
    list.out.includes("icon=origami tint=teal container=work"), [changed, list])
  const look = (values: Record<string, string | string[] | undefined>) => api("POST", "ops/workspace.look", { n: 9, ...values })
  for (const bad of [{ tint: "teel" }, { icon: "image:Missing.png" }, { icon: "origamii" }, { container: "unknown" },
    { icon: "star", clear: ["icon"] }, { name: "two\nlines" }, { pinned: [] }, {}]) {
    const [status] = await look(bad)
    check("workspace: reject a bad look without writing", status === 400 && readWs().workspaces[8].icon === "origami", [bad, status])
  }
  write("Day.svg", "<svg/>")
  const [missing, problem] = await look({ icon: "image:Day.svg | Night.svg" })
  check("workspace: validate the second image too", missing === 400 && JSON.stringify(problem).includes("Night.svg"), problem)
  write("Night.svg", "<svg/>")
  const pair = await vau("workspace", "look", "9", "--icon", "image:Day.svg | Night.svg")
  check("workspace: set an image pair from the CLI", pair.code === 0 && readWs().workspaces[8].icon === "image:Day.svg | Night.svg", pair)
  await concurrent(api, check, readWs)
  write(`${WS_DIR}/9.json`, JSON.stringify({ icon: "image:Lost.png", tint: "typo" }))
  const [, listed] = await api("POST", "ops/workspace.list", {})
  check("workspace: warn on bad hand edits", listed.warnings?.[8]?.length === 2, listed)
  const clear = await vau("workspace", "look", "9", "--clear", "icon,tint")
  check("workspace: clearing the last fields frees a blank slot", clear.code === 0 && !readWs().workspaces[8], clear)
  clearWs()
}

async function guideChecks(vau: VaultTest["vars"]["vau"], check: VaultTest["check"]) {
  const single = await vau("docs", "workspace.look")
  check("docs: one operation with its own examples and flags", single.code === 0 && single.out.includes("vau workspace look 2") &&
    single.out.includes("--container") && !single.out.includes("workspace.delete"), single)
  const guide = await vau("docs", "workspaces")
  check("docs: one shared help block across workspace operations", guide.code === 0 && guide.out.split("Only switching changes").length === 2 &&
    guide.out.includes("### workspace.delete") && guide.out.includes("### workspace.look"), guide.out.slice(-800))
}

async function concurrent(api: VaultTest["api"], check: VaultTest["check"], readWs: VaultTest["readWs"]) {
  const [[status, result], [saved]] = await Promise.all([api("POST", "ops/workspace.look", { n: 9, icon: "👩‍💻", clear: ["container"] }),
    api("PUT", "workspaces/9", { pinned: ["Notes/Idea.md"], state: { recent: "keep" }, sidebars: { left: ["files:files"], heights: { "files:files": 123 } } })])
  const slot = readWs().workspaces[8]
  check("workspace: concurrent writes keep the panel, state, pins and untouched fields", status === 200 && saved === 200 && result.icon === "👩‍💻" &&
    !slot.container && slot.name === "Drafts" && slot.tint === "teal" && slot.sidebars.heights["files:files"] === 123 &&
    slot.pinned[0] === "Notes/Idea.md" && slot.state.recent === "keep", [slot, result])
}
