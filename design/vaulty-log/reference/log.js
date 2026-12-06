// One renderer for the log's entries (panel, page and phone differ only by data-fit on .log). The kinds and their states
// are the spec's (README.md, "Entry kinds"); content.js holds the made-up days drawn by the mocks.
(() => {
  const S = (n, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${window.ICONS[n]}</svg>`
  const I = (n, cls = "") => `<span class="ico ${cls}">${S(n)}</span>`
  const ST = {
    working: { word: "Working" }, waiting: { icon: "clock", tint: "var(--muted-foreground)", word: "Waiting for its machine" },
    needs: { icon: "circle-pause", tint: "var(--orange)", word: "Needs you" }, review: { icon: "circle-check", tint: "var(--purple)", word: "Ready for review" },
    done: { icon: "circle-check", tint: "var(--green)", word: "Done" }, failed: { icon: "circle-alert", tint: "var(--red)", word: "Failed" },
    stopped: { icon: "circle-stop", tint: "var(--muted-foreground)", word: "Stopped" },
  }
  const stIcon = (s, cls = "st") => s === "working"
    ? `<span class="spin ${cls}" style="width:calc(var(--icon) - 1px);height:calc(var(--icon) - 1px);margin:0.5px"></span>`
    : `<span class="ico ${cls}" style="color:${ST[s].tint}">${S(ST[s].icon, 2.25)}</span>`
  const h = (s) => s ?? ""

  function ask(a, hover) {
    if (!a) return ""
    const where = a.note ? `<div class="where link tertiary"><a>${I("file-text")}<span>${a.note}</span></a>${hover && a.time ? `<span class="more">· ${a.time}</span>` : ""}</div>`
      : a.via ? `<div class="where tertiary"><span>via ${a.via}</span>${a.time ? `<span class="more">· ${a.time}</span>` : ""}</div>` : ""
    const meta = `<div class="meta tertiary">${a.voice ? `${I("mic")}<span>${a.voice}</span><span>·</span>` : ""}${a.device ? `<span>${a.device}</span><span>·</span>` : ""}<span>${h(a.time)}</span></div>`
    return `<div class="ask">${where}<div class="bubble${a.live ? " live" : ""}">${a.text}</div>${where ? "" : meta}</div>`
  }

  function did(d) {
    if (!d) return ""
    const cls = ["did", d.hover && "hover", d.open && "open", d.thinking && "thinking"].filter(Boolean).join(" ")
    const line = `<div class="${cls}">${d.thinking ? "" : I(d.icon || "pencil")}<span class="t">${d.text}</span>${d.thinking ? "" : I("chevron-right", "chev")}</div>`
    if (!d.open || !d.acts) return line
    return line + `<div class="acts-list">${d.acts.map((a) => `<div class="act"><div class="row">${I(a.icon || "pencil")}<span>${a.text}</span></div>${a.diff ? `<div class="diff">${a.diff.map(([k, t]) => `<div class="${k}"><span>${k === "add" ? "+" : "−"}</span><span>${t}</span></div>`).join("")}</div>` : ""}</div>`).join("")}</div>`
  }

  function card(s) {
    const cls = ["card", s.state === "needs" && s.q && "needs", s.hover && "hover", s.flash && "flash"].filter(Boolean).join(" ")
    const r2 = s.r2 ?? [s.where, s.byYou && "started by you", s.now].filter(Boolean).join(" · ")
    return `<div class="${cls}" data-state="${s.state}">
      <div class="r1">${stIcon(s.state)}<span class="title">${s.title}</span><span class="el">${h(s.elapsed)}${s.hover ? I("arrow-up-right") : ""}</span></div>
      ${s.q && s.by ? `<div class="r2">${s.by}</div>` : ""}${s.q ? `<div class="q">${s.q}</div>` : r2 ? `<div class="r2">${r2}</div>` : ""}
      ${s.q && s.answer ? `<div class="answer">${s.answer.map((b, i) => `<button class="btn ${i === 0 ? "primary" : "secondary"}">${b}</button>`).join("")}<span class="sp"></span><button class="btn quiet">Reply</button></div>` : ""}
    </div>`
  }

  function group(g) {
    return `<div class="card group">${g.sessions.map((s) => `<div class="row">${stIcon(s.state)}<span class="title">${s.title}</span><span class="r2i">${h(s.r2)}</span><span class="sp"></span><span class="el">${h(s.elapsed)}</span></div>`).join("")}</div>`
  }

  function later(l) {
    return `<div class="later${l.hover ? " hover" : ""}">${stIcon(l.state)}<span class="title">${l.title}</span><span class="w">${l.text}</span><span class="sp"></span><span class="up">${I("arrow-up")}${l.hover ? "Where it started" : ""}</span></div>`
  }

  function entry(e) {
    switch (e.k) {
      case "day": return `<div class="day${e.gap ? " gap" : ""}">${e.label}</div>`
      case "turn": return `<div class="turn${e.hover ? " hover" : ""}">${ask(e.ask, e.hover)}${did(e.did)}${e.reply ? `<div class="reply">${e.reply}</div>` : ""}${e.card ? card(e.card) : ""}${e.group ? group(e.group) : ""}</div>`
      case "card": return card(e)
      case "group": return group(e)
      case "later": return later(e)
      case "raw": return e.html
    }
    return ""
  }

  function composer(c = {}, name) {
    const typed = c.typed ? `<span class="txt typed">${c.typed}<span class="caret"></span></span>` : `<span class="txt">Ask ${name}</span>`
    return `<div class="composer"><div class="field${c.focus ? " focus" : ""}">
      <span class="fbtn${c.hoverAttach ? " hover" : ""}">${I("plus")}</span>${typed}
      <span class="fbtn${c.hoverMic ? " hover" : ""}${c.rec ? " rec" : ""}">${I("mic")}</span>${c.typed ? `<span class="fbtn send">${I("arrow-up")}</span>` : ""}
    </div></div>`
  }

  window.I = I
  window.stIcon = stIcon
  window.renderLog = (root, o) => {
    const name = o.name || "Vaulty"
    const head = o.head === false ? "" : `<div class="log-head${o.headHover ? " hover" : ""}"><canvas data-vaulty="${o.mood || "awake"}" data-cell="1"></canvas><span class="name">${name}</span>
      <span class="acts"><span class="hbtn">${I("maximize-2")}</span><span class="hbtn${o.moreOn ? " on" : ""}">${I("ellipsis")}</span></span></div>`
    const body = o.empty ? o.empty : `<div class="log-body"><div class="log-scroll${o.pin || o.fadeTop ? " fade-top" : ""}"><div class="stream">${o.entries.map(entry).join("")}</div></div>${o.pin ? `<div class="day pin"><span>${o.pin}</span></div>` : ""}${o.latest ? `<div class="latest">${I("arrow-down")}Latest</div>` : ""}</div>`
    root.innerHTML = `<div class="log" data-fit="${o.fit || "panel"}">${head}${body}${o.composer === false ? "" : composer(o.composer, name)}</div>`
    if (o.scrollTo !== undefined) { const sc = root.querySelector(".log-scroll"); sc.style.justifyContent = "flex-start"; sc.scrollTop = o.scrollTo }
    window.drawVaulty(document)
  }
})()
