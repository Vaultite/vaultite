const EMBED = /!\[\[([^\]|#\n]+)[^\]\n]*\]\]|!\[[^\]\n]*\]\(<?([^)>\n]+)>?\)/g
export const PICTURE = /\.(png|jpe?g|gif|webp|avif|svg|heic)$/i
const SHOWN = /\.(png|jpe?g|gif|webp|avif|svg|heic|mp4|m4v|mov|webm)$/i

export function picturesIn(md: string): string[] {
  return [...new Set([...md.matchAll(EMBED)].flatMap((m) => {
    const t = (m[1] ?? m[2]).trim()
    return SHOWN.test(t) && !/^[a-z][a-z0-9+.-]+:/i.test(t) ? [t] : []
  }))]
}
export const withoutEmbeds = (md: string) => md.replace(EMBED, " ")
export const embed = (file: string) => `![[${file.includes("/") && !file.startsWith("/") ? file.slice(file.lastIndexOf("/") + 1) : file}]]`

export type Round = { tldr: string; pictures: string[] }
const TLDR = /^> \[!tldr\][^\n]*\n((?:>.*(?:\n|$))+)/gm
const plain = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 200)

export function roundsOf(body: string): Round[] {
  const marks = [...body.matchAll(TLDR)]
  const at = marks.length ? marks.map((m) => ({ from: m.index, tldr: plain(m[1].replace(/^>\s?/gm, "")) })) : [{ from: 0, tldr: "" }]
  return at.map((x, i) => ({ tldr: x.tldr, pictures: picturesIn(body.slice(i ? x.from : 0, at[i + 1]?.from)) })).filter((r) => r.pictures.length)
}

export const picturesAsked = (rounds: Round[] | undefined, gist: string): string[] =>
  (gist ? rounds?.find((r) => r.tldr === plain(gist))?.pictures : rounds?.at(-1)?.pictures) ?? []

export const whyIn = (body: string) => withoutEmbeds(body.replace(/```[\s\S]*?```/g, " ")).trim()
