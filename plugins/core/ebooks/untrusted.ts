export const CSP = "default-src 'none'; img-src blob: data:; media-src blob: data:; style-src blob: data: 'unsafe-inline'; font-src blob: data:"

const XHTML = "http://www.w3.org/1999/xhtml", SVG = "http://www.w3.org/2000/svg"
const PARSED = ["application/xhtml+xml", "application/xml", "image/svg+xml", "text/html", "text/xml"] as const
type Parsed = typeof PARSED[number]

const RUNS = "script, iframe, frame, frameset, object, embed, applet, base, meta[http-equiv]"
const ADDRESS = /(^|:)(href|src|action|formaction|poster|background|data)$/i
const GOES = /^(a|area|form|button|input)$/i
const schemeAsBrowsersRead = (v: string) => /^([a-z][a-z0-9+.-]*):/i.exec(v.replace(/[\u0000- \u007f]/g, ""))?.[1].toLowerCase() ?? ""
const WEB = new Set(["", "http", "https", "mailto", "blob"])

function scrub(doc: Document) {
  for (const el of doc.querySelectorAll(RUNS)) el.remove()
  for (const el of doc.querySelectorAll("*")) {
    if (/^(set|animate|animatetransform|animatemotion)$/i.test(el.localName) && /href/i.test(el.getAttribute("attributeName") ?? "")) { el.remove(); continue }
    for (const a of [...el.attributes]) {
      const scheme = ADDRESS.test(a.name) ? schemeAsBrowsersRead(a.value) : ""
      if (/^on/i.test(a.name) || !(WEB.has(scheme) || (scheme === "data" && !GOES.test(el.localName)))) el.removeAttributeNode(a)
    }
  }
}

const meta = `<meta http-equiv="Content-Security-Policy" content="${CSP}"/>`

type Root = { localName: string; namespaceURI: string | null } | null
export function shownAs(root: Root, type: string, failed: boolean): "page" | "drawing" | "html" {
  if (type === "text/html" || failed || !root) return "html"
  if (root.localName === "html" && root.namespaceURI === XHTML) return "page"
  return root.localName === "svg" && root.namespaceURI === SVG ? "drawing" : "html"
}

export function clean(text: string, type: string) {
  const as = PARSED.find((t) => t === type)
  if (!as) throw new TypeError(`DOMParser can't parse ${type}`)
  const parse = (t: Parsed) => new DOMParser().parseFromString(text, t)
  let doc = parse(as)
  const shown = shownAs(doc.documentElement, as, !!doc.querySelector("parsererror"))
  if (shown === "html" && as !== "text/html") doc = parse("text/html")
  scrub(doc)
  const root = doc.documentElement
  if (shown === "drawing") return { text: inPage(new XMLSerializer().serializeToString(root)), type: "application/xhtml+xml" }
  let head = [...root.children].find((c) => c.localName === "head") ?? null
  if (!head) { head = doc.createElementNS(XHTML, "head"); root.prepend(head) }
  const m = doc.createElementNS(XHTML, "meta")
  m.setAttribute("http-equiv", "Content-Security-Policy")
  m.setAttribute("content", CSP)
  head.prepend(m)
  return shown === "page" ? { text: new XMLSerializer().serializeToString(doc), type: as } : { text: `<!DOCTYPE html>${root.outerHTML}`, type: "text/html" }
}

export const inPage = (svg: string) => `<html xmlns="${XHTML}"><head>${meta}<style>html, body { margin: 0; height: 100% } body > svg { width: 100%; height: 100% }</style></head><body>${svg}</body></html>`
