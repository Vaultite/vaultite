import os from "node:os"
import path from "node:path"
import { check } from "../lib.ts"

{
  const T = await import("../../../core/target.ts")
  type Row = [string, ReturnType<typeof T.parseTarget>]
  const TARGETS: Row[] = [
    ["file:Notes/Idea.md", { kind: "file", path: "Notes/Idea.md" }],
    ["file:a.md", { kind: "file", path: "a.md" }],
    ["file:Projects/Lighthouse/Plan v2.md", { kind: "file", path: "Projects/Lighthouse/Plan v2.md" }],
    ["file:Notes/a:b.md", { kind: "file", path: "Notes/a:b.md" }],
    ["file:.vaultite/settings/appearance.json", { kind: "file", path: ".vaultite/settings/appearance.json" }],
    ["file:", { kind: "file", path: "" }],
    ["file:/Users/alice/Pictures/Lighthouse.png", { kind: "outside", abs: "/Users/alice/Pictures/Lighthouse.png" }],
    ["file:/x/b.pdf", { kind: "outside", abs: "/x/b.pdf" }],
    ["file:/", { kind: "outside", abs: "/" }],
    ["file:C:\\Users\\alice\\Lighthouse.pdf", { kind: "outside", abs: "C:\\Users\\alice\\Lighthouse.pdf" }],
    ["file:c:/Users/alice/Lighthouse.pdf", { kind: "outside", abs: "c:/Users/alice/Lighthouse.pdf" }],
    ["file:\\\\studio\\share\\a.md", { kind: "outside", abs: "\\\\studio\\share\\a.md" }],
    ["file:C:notes.md", { kind: "file", path: "C:notes.md" }],
    ["view:inbox", { kind: "view", name: "inbox" }],
    ["view:terminal-instructions", { kind: "view", name: "terminal-instructions" }],
    ["view:folder", { kind: "view", name: "folder" }],
    ["view:folder/", { kind: "view", name: "folder", arg: "" }],
    ["view:folder/Projects/Lighthouse", { kind: "view", name: "folder", arg: "Projects/Lighthouse" }],
    ["view:folder//Users/alice/Projects", { kind: "view", name: "folder", arg: "/Users/alice/Projects" }],
    ["view:terminal/", { kind: "view", name: "terminal", arg: "" }],
    ["view:terminal/claude-k3j2", { kind: "view", name: "terminal", arg: "claude-k3j2" }],
    ["view:terminal/claude-remote1@studio", { kind: "view", name: "terminal", arg: "claude-remote1@studio" }],
    ["view:terminal/claude_work-qa2@box", { kind: "view", name: "terminal", arg: "claude_work-qa2@box" }],
    ["view:terminal/resume-claude-0b5c9e2a-4f1d-4c4e-9a7e-2d6f1b3c8e90", { kind: "view", name: "terminal", arg: "resume-claude-0b5c9e2a-4f1d-4c4e-9a7e-2d6f1b3c8e90" }],
    ["view:claude-session/new", { kind: "view", name: "claude-session", arg: "new" }],
    ["view:claude-session/chat-7@studio", { kind: "view", name: "claude-session", arg: "chat-7@studio" }],
    ["view:diff/chat-7", { kind: "view", name: "diff", arg: "chat-7" }],
    ["view:search/lighthouse plan", { kind: "view", name: "search", arg: "lighthouse plan" }],
    ["view:search/alice@example.com", { kind: "view", name: "search", arg: "alice@example.com" }],
    ["view:web", { kind: "view", name: "web" }],
    ["view:web/", { kind: "view", name: "web", arg: "" }],
    ["view:web/https://example.com/a?b=c#d", { kind: "view", name: "web", arg: "https://example.com/a?b=c#d" }],
    ["view:web/@work/https://github.com/b", { kind: "view", name: "web", arg: "@work/https://github.com/b" }],
    ["view:web/https://example.com/@alice", { kind: "view", name: "web", arg: "https://example.com/@alice" }],
    ["view:app/com.apple.Notes:12", { kind: "view", name: "app", arg: "com.apple.Notes:12" }],
    ["view:", { kind: "view", name: "" }],
    ["new", { kind: "page", id: "new" }],
    ["settings", { kind: "page", id: "settings" }],
    ["plugins", { kind: "page", id: "plugins" }],
    ["", { kind: "page", id: "" }],
    ["filed", { kind: "page", id: "filed" }],
    ["File:a.md", { kind: "page", id: "File:a.md" }],
  ]
  const same = <V>(a: V, b: V) => JSON.stringify(a) === JSON.stringify(b)
  const wrong = TARGETS.flatMap(([s, t]) => (same(T.parseTarget(s), t) ? [] : [s]))
  check("targets: every shape in use parses to its kind and parts", !wrong.length, wrong)
  const lossy = TARGETS.flatMap(([s, t]) => (T.targetString(T.parseTarget(s)) === s && same(T.parseTarget(T.targetString(t)), t) ? [] : [s]))
  check("targets: every shape round-trips, from the string and from its parts", !lossy.length, lossy)

  check("targets: a file's path, in the vault or outside it", T.tabPath("file:Notes/a.md") === "Notes/a.md" && T.tabPath("file:/x/b.pdf") === "/x/b.pdf"
    && T.tabPath("view:inbox") === null && T.tabPath("new") === null)
  check("targets: a vault path is never an outside file's", T.vaultPath("file:Notes/a.md") === "Notes/a.md" && T.vaultPath("file:/x/b.pdf") === null
    && T.vaultPath("view:folder/Notes") === null && T.outsidePath("file:/x/b.pdf") === "/x/b.pdf" && T.outsidePath("file:Notes/a.md") === null)
  check("targets: built from their parts", T.fileTarget("Notes/a.md") === "file:Notes/a.md" && T.fileTarget("/x/b.pdf") === "file:/x/b.pdf"
    && T.viewTarget("inbox") === "view:inbox" && T.viewTarget("terminal", "abc") === "view:terminal/abc" && T.viewTarget("folder", "") === "view:folder/"
    && T.viewTarget("web", null) === "view:web" && T.asView("terminal/abc") === "view:terminal/abc" && T.asView("view:terminal/abc") === "view:terminal/abc")
  check("targets: a view's name and arg", T.viewName("view:terminal/abc") === "terminal" && T.viewName("view:inbox") === "inbox" && T.viewName("file:a.md") === null
    && T.viewArg("view:terminal/abc") === "abc" && T.viewArg("view:inbox") === null && T.viewArg("view:terminal/") === "" && T.viewArg("view:folder/a/b", "folder") === "a/b"
    && T.viewArg("view:terminal/abc", "web") === null && T.viewArg("file:a.md") === null)
  check("targets: a view is its name's with or without an arg, never a longer name's", T.isViewOf("view:terminal", "terminal") && T.isViewOf("view:terminal/abc", "terminal")
    && !T.isViewOf("view:terminals", "terminal") && !T.isViewOf("view:terminal-instructions", "terminal") && !T.isViewOf("file:terminal", "terminal")
    && T.isFileTarget("file:/x") && !T.isFileTarget("view:x") && T.isViewTarget("view:x") && !T.isViewTarget("new"))
  check("targets: a web tab's address and container", same(T.webPlace("view:web/@work/https://github.com/b"), { url: "https://github.com/b", container: "work" })
    && same(T.webPlace("view:web/https://example.com/@alice"), { url: "https://example.com/@alice" }) && same(T.webPlace("view:web/"), { url: "" })
    && T.webPlace("view:web") === null && T.webPlace("view:webs/x") === null && T.webPlace("file:web/x") === null
    && T.webTarget("https://a.com") === "view:web/https://a.com" && T.webTarget("https://a.com", "work") === "view:web/@work/https://a.com")
  const here = path.resolve(os.tmpdir(), "Lighthouse.pdf"), there = T.parseTarget(T.fileTarget(here))
  check("targets: this machine's own full path is an outside file, never a vault path", there.kind === "outside" && there.abs === here
    && T.vaultPath(T.fileTarget(here)) === null && T.outsidePath(T.fileTarget(here)) === here && T.tabPath(T.fileTarget(here)) === here, here)
  check("targets: a Windows path is outside the vault: a drive's, a share's", T.vaultPath("file:C:\\Users\\alice\\a.md") === null && T.vaultPath("file:D:/a.md") === null
    && T.vaultPath("file:\\\\studio\\share\\a.md") === null && T.outsidePath("file:C:\\Users\\alice\\a.md") === "C:\\Users\\alice\\a.md")
  const pl = await import("../../../core/desktop/places.ts")
  check("targets: a pane showing a Windows outside file isn't a vault note", pl.paneSource("file:C:\\Users\\alice\\a.md").kind === "view" && pl.paneSource("file:Notes/a.md").path === "Notes/a.md")
  const HASHES: [string, string][] = [["file:Notes/Idea.md", "file/Notes%2FIdea.md"], ["view:terminal/abc", "view/terminal%2Fabc"], ["new", "new"], ["settings", "settings"],
    ["file:/x/b c.pdf", "file/%2Fx%2Fb%20c.pdf"], ["view:web/https://a.com/?q=1", "view/web%2Fhttps%3A%2F%2Fa.com%2F%3Fq%3D1"], ["view:inbox", "view/inbox"]]
  const off = HASHES.flatMap(([to, hash]) => (T.hashOf(to) === hash && T.targetOf(hash) === to ? [] : [to]))
  check("targets: a target's hash and back", !off.length, off)
  check("targets: a hash that can't be decoded is taken as it is", T.targetOf("file/100%.md") === "file:100%.md" && T.targetOf("view/a%zz") === "view:a%zz")
}
