const seen = new Map<string, string>()

export const isWebView = (to: string) => to === "view:web" || to.startsWith("view:web/")
export const previewOf = (id: string) => seen.get(id) ?? ""
export const rememberPreview = (id: string, url: string) => { if (id && url) seen.set(id, url) }
