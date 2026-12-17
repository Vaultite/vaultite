export function serverAddress(typed: string): { url: string; accessLink?: string } | null {
  const t = typed.trim()
  if (!t) return null
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(t) ? t : `https://${t}`)
    if (!/^https?:$/.test(u.protocol) || !u.hostname || u.username || u.password) return null
    u.hash = ""
    const more = u.protocol === "https:" && (!!u.search || u.pathname !== "/")
    return more ? { url: u.origin, accessLink: u.href } : { url: u.origin }
  } catch { return null }
}
