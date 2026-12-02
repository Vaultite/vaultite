import fs from "node:fs"
import path from "node:path"
import type { VaultTest } from "./harness.ts"

// What a decision's answer tells the agent that asked it (decisions.ts): no server, no files.
export default async ($: VaultTest) => {
  const { check } = $
  const { decidedText, linkTo, listOf, optionsText, settledOf, toldOf } = await import("../../../plugins/core/inbox/decisions.ts")
  const waits = { question: "Ship the Lighthouse sidebar?", options: ["Ship", "Wait"], default: "Wait", blocking: true }
  const took = { ...waits, blocking: false }
  check("decision answers told: one it waits on says the answer, a default it took and the user changed says so, a default kept says nothing",
    toldOf(waits, "Wait") === "\"Ship the Lighthouse sidebar?\": Wait" &&
    toldOf(took, "Ship") === "\"Ship the Lighthouse sidebar?\": you went with \"Wait\"; the user wants \"Ship\" instead, so change it" && toldOf(took, "Wait") === "")
  check("decision answers told: several to one session are one reply, numbered; one alone isn't",
    decidedText(["\"A?\": Yes", "\"B?\": No"]) === "The user decided 2 of your questions: 1. \"A?\": Yes 2. \"B?\": No" && decidedText(["\"A?\": Yes"]) === "The user decided: \"A?\": Yes")
  check("decision options as text: the default marked, each with what it causes when it says",
    optionsText({ options: ["Keep", "Go back"], effects: ["the island stays quiet"], default: "Keep" }) === "Keep (default): the island stays quiet · Go back" &&
    optionsText({ options: ["A", "B"], default: "B" }, " / ") === "A / B (default)" && optionsText({}) === "")
  check("decision files: a list kept is read as given, none is empty; a link's page by its wikilink",
    listOf(["a", "b"]).join() === "a,b" && listOf(null).length === 0 && listOf(undefined).length === 0 &&
    linkTo("[[Inbox/Fix done · A|the fix]]") === "Inbox/Fix done · A" && linkTo(" Inbox/B.md ") === "Inbox/B.md")
  const ns = (reply: string) => settledOf(reply, 3).map((x) => `${x.n}:${x.why}`).join()
  check("questions an answer settles: only a verdict of settled, with its reason, on a question that's there; a no, NONE or prose settles none",
    ns(`Here: [{"n": 1, "settled": false, "why": "NONE"}, {"n": 2, "settled": true, "why": "the Lighthouse sidebar shipped"}, {"n": 3, "settled": true}]`) === "2:the Lighthouse sidebar shipped" &&
    ns(`[{"n": 7, "settled": true, "why": "x"}, {"n": 1.5, "settled": true, "why": "x"}]`) === "" &&
    ns("NONE") === "" && ns("1: NONE\n2: still open") === "" && ns(`[{"n": "2", "settled": "yes"}]`) === "" && ns("[not json]") === "")

  const { picturesAsked, picturesIn, roundsOf, whyIn } = await import("../../../plugins/core/inbox/embeds.ts")
  const body = "> [!tldr] In short\n> The header is done.\n\n![[Attachments/a.png]]\n\n> [!info]- Details\n> ![[b.png|300]]\n\n## Fix done · Header\n\n> [!tldr] In short\n> Colours fixed.\n\n![](c.jpg) ![[Notes/Idea]] ![x](https://example.com/d.png)\n"
  const rounds = roundsOf(body)
  check("a report's pictures, by its rounds: embeds of the vault's pictures, in order; a note or a web picture isn't one",
    picturesIn(body).join() === "Attachments/a.png,b.png,c.jpg" && rounds.map((r) => r.pictures.join("+")).join() === "Attachments/a.png+b.png,c.jpg" && roundsOf("Words only").length === 0, rounds)
  check("a decision shows the round that asked it, not a later one; the latest when its TL;DR then isn't known; none when that round had none",
    picturesAsked(rounds, "The header is done.").join() === "Attachments/a.png,b.png" && picturesAsked(rounds, "").join() === "c.jpg" &&
    picturesAsked(rounds, "Another round").length === 0 && picturesAsked(undefined, "x").length === 0)
  check("a decision's why is its words: no blocks, no embeds", whyIn("The job drew both.\n\n![[a.png]]\n\n```block-decisions\n```") === "The job drew both.")
  const { specOf } = await import("../../../plugins/core/inbox/decisions.ts")
  const shown = specOf("Which Lighthouse header? | Sidebar: on the left ![[/tmp/a b.png]]* | Top bar: across the top ![[b.png]] | why: The header job drew both. ![[c.png]]")
  const listed = specOf({ question: "Keep the Lighthouse blue?", options: [{ label: "Keep", does: "it stays", picture: "x.png" }, "Go back: green"], default: "Keep", why: "It ran.", images: ["/tmp/y.png"] })
  check("decision specs: a picture in an option's text is that option's, out of its words; one in the why or images is the question's",
    shown.options.join() === "Sidebar,Top bar" && shown.effects.join() === "on the left,across the top" && shown.pictures.join() === "/tmp/a b.png,b.png" && shown.default === "Sidebar" &&
    shown.why === "The header job drew both." && shown.images.join() === "c.png" && listed.pictures.join() === "x.png," && listed.images.join() === "/tmp/y.png", [shown, listed])
  const { cli } = await import("../../../plugins/core/inbox/cli.ts"), { Ctx } = await import("../../../core/cli.ts")
  const pic = path.join($.tmp, "a b.png"), sent: string[] = []
  fs.writeFileSync(pic, "png")
  class Away extends Ctx { override async call(_m: string, _r: string, b?: { name?: string }) { sent.push(String(b?.name)); return { path: "Attachments/a b.png" } } }
  const given = { question: "Which?", options: [`A: one ![[${pic}]]`, "B: two"], images: [pic, "/nowhere/z.png"], decision: [JSON.stringify({ question: "q", images: [pic] })] }
  const away = await cli.ops!["inbox.ask"].params!({ ...given }, new Away({ url: "https://home.example:8447" }), [])
  const here = await cli.ops!["inbox.ask"].params!({ ...given }, new Away({ url: "http://127.0.0.1:8793" }), [])
  check("vau inbox ask from another machine: its pictures go to the server first, once each, and are named as the vault has them; a server here reads them itself",
    sent.join() === "a b.png" && JSON.stringify(away).split("Attachments/a b.png").length === 4 && !JSON.stringify(away).includes(JSON.stringify(pic).slice(1, -1)) && JSON.stringify(away).includes("/nowhere/z.png") && JSON.stringify(here) === JSON.stringify(given), [sent, away])
}
