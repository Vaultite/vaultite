import { readFileSync } from "node:fs"
import { check } from "../lib.ts"

{
  const { disarmLinks, DRAWN, linkOf } = await import("../../../plugins/core/documents/untrusted.ts")
  const { parseHTML } = await import("linkedom")
  const src = readFileSync(new URL("../../../plugins/core/documents/Docx.tsx", import.meta.url), "utf8")
  check("Documents: a Word file's embedded HTML (its altChunks) is never drawn", DRAWN.renderAltChunks === false && /renderAsync\([^)]*\bDRAWN\)/.test(src))
  const hrefs = ["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:x", "file:///etc/hosts",
    "page.html", "//example.com/", "https://example.com/a", "HTTP://example.com/", "mailto:alice@example.com", "#heading-2"]
  const { document } = parseHTML(`<div>${hrefs.map((h, i) => `<a id="l${i}" href="${h.replace(/"/g, "&quot;")}">x</a>`).join("")}</div>`)
  disarmLinks(document)
  const left = hrefs.map((_, i) => document.getElementById(`l${i}`)?.getAttribute("href") ?? null)
  check("Documents: a Word file's links keep only web, mail and in-document addresses; nothing else can run or navigate",
    left.slice(0, 7).every((h) => h === null) && left.slice(7).join() === hrefs.slice(7).join() && /disarmLinks\(body\)/.test(src), left)
  check("Documents: a click on a Word file's link opens it as the app opens links, or scrolls to its place, never by the browser",
    linkOf("https://example.com/a")?.to === "web" && linkOf("mailto:a@example.com")?.to === "mail" && linkOf("#a%20b")?.to === "place"
    && linkOf("javascript:alert(1)") === null && linkOf("") === null && /e\.preventDefault\(\)/.test(src))
}

{
  const { clean, CSP, inPage, shownAs } = await import("../../../plugins/core/ebooks/untrusted.ts")
  const { DOMParser } = await import("linkedom")
  class XMLSerializer { serializeToString(n: { toString(): string }) { return n.toString() } }
  Object.assign(globalThis, { DOMParser, XMLSerializer })
  const page = (body: string, root = `<html xmlns="http://www.w3.org/1999/xhtml">`) => clean(`${root}<head><title>t</title></head><body>${body}</body></html>`, "application/xhtml+xml")
  const links = ["java&#9;script:alert(1)", " JavaScript:alert(1)", "java&#10;script:alert(1)", "vbscript:x", "data:text/html,x", "file:///etc/hosts", "vaultite://command/x"]
  const kept = ["chapter2.xhtml#p3", "#note-1", "https://example.com/a", "mailto:alice@example.com", "blob:http://127.0.0.1/1"]
  const out = page([...links, ...kept].map((h) => `<a href="${h}">x</a>`).join("") + `<img src="data:image/png;base64,AA" onerror="x()"/><script>x()</script>`)
  check("Books: a page keeps only web, mail and in-book links (read as the browser reads them), no script and no handler",
    !/script:|vbscript|data:text|file:|vaultite:|onerror|<script/i.test(out.text.replace(CSP, "")) && kept.every((h) => out.text.includes(`href="${h}"`)) && out.text.includes("data:image/png"), out.text)
  const X = "http://www.w3.org/1999/xhtml", S = "http://www.w3.org/2000/svg", html = (namespaceURI: string | null) => ({ localName: "html", namespaceURI })
  const shown = [shownAs(html(X), "application/xhtml+xml", false), shownAs({ localName: "svg", namespaceURI: S }, "image/svg+xml", false), shownAs(html("urn:x"), "application/xhtml+xml", false),
    shownAs({ localName: "svg", namespaceURI: X }, "application/xml", false), shownAs(html(X), "application/xhtml+xml", true), shownAs(html(X), "text/html", false), shownAs(null, "text/xml", false)]
  const csp = (t: string) => t.includes(`<meta http-equiv="Content-Security-Policy" content="${CSP}"`)
  check("Books: only an HTML page in HTML's namespace is shown as it came, with the CSP first in its head; a drawing goes inside one, anything else is read again as HTML",
    shown.join() === "page,drawing,html,html,html,html,html" && inPage("<svg/>").startsWith(`<html xmlns="${X}"><head><meta`) && csp(inPage("<svg/>")) && /<head><meta[^>]*Content-Security-Policy/.test(page("<p>x</p>").text), shown)
  Reflect.deleteProperty(globalThis, "DOMParser"); Reflect.deleteProperty(globalThis, "XMLSerializer")
}
