import { execFileSync, spawn } from "node:child_process"
import fs from "node:fs"
import http from "node:http"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import type { Any, VaultTest } from "./harness.ts"
import { toClipboard } from "../../../core/cli.ts"
import { portOf } from "../../../core/listening.ts"

// Several shards run vau as a dependency. Run the subprocesses once so they don't race for Windows' clipboard.
export default async ({ check, sleep, tmp, TOOLS }: VaultTest) => {
  const big = "line of text\n".repeat(200_000)
  const entry = (id: string, cli: string, params: Record<string, Any> = {}) => ({ id, plugin: null, summary: id, help: "", kind: "read", params: { type: "object", properties: params }, args: [], cli, mcp: null, result: null, owner: null })
  const stub = http.createServer((req, res) => {
    let body = ""
    req.on("data", (c) => { body += c })
    req.on("end", () => {
      const send = (status: number, out: unknown, type = "application/json") => { res.writeHead(status, { "Content-Type": type }); res.end(typeof out === "string" ? out : JSON.stringify(out)) }
      if (req.url?.split("?")[0] === "/api/ops") return send(200, [entry("big.text", "big"), entry("bad.thing", "boom"), entry("in.chunks", "chunks"), entry("echo.body", "echo", { body: { type: "string", stdin: true, description: "x" } })])
      if (req.url?.startsWith("/api/ops/big.text")) return send(200, big, "text/plain")
      if (req.url?.startsWith("/api/ops/bad.thing")) return send(500, { error: "it broke" })
      const pieces = Buffer.from(`${"café ".repeat(3000)}fin`), chunked = () => { for (let i = 0; i < pieces.length; i += 1001) res.write(pieces.subarray(i, i + 1001)); res.end() }
      if (req.url?.startsWith("/api/ops/in.chunks")) return void (res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" }), chunked())
      if (req.url?.startsWith("/api/ops/echo.body")) return send(200, `body: ${JSON.parse(body || "{}").body ?? "(none)"}`, "text/plain")
      send(404, { error: "not found" })
    })
  })
  await new Promise<void>((ok) => stub.listen(0, "127.0.0.1", ok))
  const url = `http://127.0.0.1:${portOf(stub)}`
  const bin = path.join(TOOLS, "..", "bin", "vau")
  const run = (args: string[], o: { stdin?: "pipe" | "ignore"; input?: string; stopAfter?: number; env?: Record<string, string> } = {}) => new Promise<{ code: number | null; out: string; err: string; ms: number }>((resolve) => {
    const t = Date.now()
    const p = spawn(process.execPath, [bin, ...args], { stdio: [o.stdin ?? "pipe", "pipe", "pipe"], env: { PATH: process.env.PATH ?? "", HOME: tmp, VAULTITE_URL: url, ...o.env } })
    let out = "", err = ""
    p.stdout!.on("data", (c) => {
      out += c
      if (o.stopAfter && out.length >= o.stopAfter) p.stdout!.destroy() // (`| head -c`: the reader goes away)
    })
    p.stderr!.on("data", (c) => { err += c })
    if (o.input !== undefined) p.stdin?.end(o.input)
    const kill = setTimeout(() => p.kill(), 10_000)
    p.on("close", (code) => { clearTimeout(kill); resolve({ code, out, err, ms: Date.now() - t }) })
  })
  let r = await run(["big"], { stopAfter: 10 })
  check("bin/vau: piped into a reader that stops, it ends quietly", r.code === 0 && !r.err, { code: r.code, err: r.err.slice(0, 300) })
  const whole = await Promise.all([run(["big"], { stdin: "ignore" }), run(["chunks"], { stdin: "ignore" })])
  check("bin/vau: a long answer, and one in chunks with a character split across two, come whole", isDeepStrictEqual(whole.map((x) => [x.code, x.out]), [[0, big], [0, `${"café ".repeat(3000)}fin\n`]]), whole.map((x) => [x.code, x.out.length]))
  r = await run(["echo"])
  check("bin/vau: stdin an open socket nobody writes to isn't waited for", r.code === 0 && r.out === "body: (none)\n" && r.ms < 5000, r)
  r = await run(["echo"], { input: "piped text\n" })
  check("bin/vau: a stdin param from a socket that writes", r.code === 0 && r.out === "body: piped text\n", r)
  r = await run(["echo", "--body", "-"], { stdin: "ignore" })
  check("bin/vau: - with stdin /dev/null is empty, not a hang", r.code === 0 && r.out === "body: \n", r)
  r = await run(["boom"], { stdin: "ignore" })
  check("bin/vau: a server error is exit 1, on stderr", r.code === 1 && r.out === "" && r.err === "vau boom: it broke\n", r)
  r = await run(["nope"], { stdin: "ignore" })
  check("bin/vau: an unknown command is exit 2, on stderr", r.code === 2 && r.out === "" && r.err.includes("no command 'nope'"), r)
  r = await run(["chunks", "--count"], { stdin: "ignore" })
  check("bin/vau: --count on a text-only answer is an error", r.code === 1 && r.out === "" && r.err.includes("--count reads a list"), r)
  r = await run([], { stdin: "ignore" })
  check("bin/vau: no arguments without a terminal is the help, exit 0", r.code === 0 && r.out.startsWith("vau: drive Vaultite"), r.out.slice(0, 100))
  stub.close()

  const fake = path.join(tmp, "fakebin")
  fs.mkdirSync(fake, { recursive: true })
  if (process.platform === "win32") {
    const text = `copied text ${process.pid}`
    const said = await toClipboard(text)
    // (read again a few times: the clipboard is the machine's, and its history service may hold it open as it reads it)
    let back = "", reads = 0
    while (reads < 5 && back.trim() !== text) {
      if (reads++) await sleep(500)
      back = execFileSync("powershell.exe", ["-NoProfile", "-Command", "Get-Clipboard -Raw"], { encoding: "utf8" })
    }
    check("vau --copy: the text through the system's tool", said === "" && back.trim() === text, { said, reads })
  } else {
    fs.writeFileSync(path.join(fake, "pbcopy"), `#!/bin/sh\nexec /bin/cat > "${path.join(fake, "clip.txt")}"\n`, { mode: 0o755 })
    const said = await toClipboard("copied text", "darwin", { PATH: fake })
    check("vau --copy: the text through the system's tool", said === "" && fs.readFileSync(path.join(fake, "clip.txt"), "utf8") === "copied text", said)
  }
  check("vau --copy: no tool says which it looked for", (await toClipboard("x", "linux", { PATH: fake })).includes("xclip"))
}
