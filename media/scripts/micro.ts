const root = process.argv[2]
const { turnsOf } = await import(`${root}/plugins/core/claude-code/turns.ts`)
const T0 = Date.UTC(2026, 10, 2, 9), at = (s: number) => new Date(T0 + s * 1000).toISOString()
function entry(n: number): any {
  const k = n % 12
  if (k === 0) return { k: "user", id: `u${n}`, text: `Now do part ${n}`, at: at(n) }
  if (k === 1) return { k: "thinking", id: `m${n}:0`, text: "x", at: at(n) }
  if (k === 11) return { k: "result", id: `r${n}`, ok: true, ms: 40000, at: at(n) }
  if (k === 7) return { k: "tool", id: `t${n}`, name: "Grep", summary: "", input: {}, result: "x", at: at(n), parent: `t${n - 1}` }
  if (k % 3 === 0) return { k: "text", id: `m${n}:1`, text: "p", at: at(n) }
  return { k: "tool", id: `t${n}`, name: "Bash", summary: "", input: {}, result: "ok", at: at(n) }
}
for (const N of [300, 4000, 10000]) {
  const map = new Map<string, any>()
  for (let n = 0; n < N; n++) { const e = entry(n); map.set(e.id, e) }
  map.set("us", { k: "user", id: "us", text: "Explain", at: at(N) })
  const g = turnsOf(), away = new Set([""])
  let text = ""
  for (let i = 0; i < 300; i++) { text += "w "; map.set("s:0", { k: "text", id: "s:0", text, at: at(N), live: true }); g([...map.values()], new Set([""])) }
  const t = performance.now(), R = 2000
  for (let i = 0; i < R; i++) { text += "w "; map.set("s:0", { k: "text", id: "s:0", text, at: at(N), live: true }); g([...map.values()], new Set([""])) }
  const copy = performance.now()
  for (let i = 0; i < R; i++) { [...map.values()] }
  const end = performance.now()
  console.log(N, "update incl copy", ((copy - t) / R * 1000).toFixed(1), "µs; copy alone", ((end - copy) / R * 1000).toFixed(1), "µs")
}
