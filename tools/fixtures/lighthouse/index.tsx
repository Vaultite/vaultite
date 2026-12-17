// Lighthouse's frontend: ```block-lighthouse, drawn from its route (GET /api/lighthouse).
import { createFile, definePlugin, notify, Panel, useLive } from "@vaultite"
import { Lamp } from "lucide-react"
import { EditorView, WidgetType } from "@codemirror/view"
import { label } from "./label"
import "./lamp.css"

type Beam = { beam: string; keepers: number }

// (a class extending the app's CodeMirror as the module loads, in a module sharing it with a chunk: it's there first)
class LampMark extends WidgetType { toDOM() { return Object.assign(document.createElement("span"), { textContent: "Lamp" }) } }

function BeamCard() {
  const { data } = useLive<Beam>("lighthouse")
  return (
    <Panel title="Lighthouse" icon={Lamp} tint="var(--blue)">
      <p className="text-[15px] tracking-[0.0625em] md:tracking-[0.125em] md:hidden" data-lighthouse>{label(data)}</p>
    </Panel>
  )
}

export default definePlugin({
  blocks: { lighthouse: () => <BeamCard /> },
  newFiles: [{ label: "New keeper", icon: Lamp, make: async (folder) => (await createFile(folder, "Keeper", "---\ntype: keeper\n---\n")).path }],
  commands: [{ id: "lighthouse:beam", name: "Say the lighthouse's beam", run: () => notify("The beam is on") },
    { id: "lighthouse:mark", name: "Mark the lamp", run: () => notify(new LampMark().toDOM().textContent ?? "") },
    { id: "lighthouse:logbook", name: "Read the lighthouse's logbook", run: async () => notify((await import("./logbook")).logbook()) },
    { id: "lighthouse:tally", name: "Tally the beam", run: async () => notify(await (await import("./logbook")).tally(21)) }],
  // (notes say whether the beam's plugin is in their editor: the app's CodeMirror, not a copy of it)
  editor: (ctx) => (ctx.kind === "markdown" ? EditorView.contentAttributes.of({ "data-lighthouse": "" }) : []),
  mockLive: () => ({ lighthouse: { beam: "on", keepers: 2 } }),
})
