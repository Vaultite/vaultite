"""Working proofs for the type director's eye: big glyphs on their metrics, control strings at size.

    python design/typeface/tools/proof.py <name>     (writes specimens/proofs/<name>-*.png)
"""
from __future__ import annotations

import sys
from pathlib import Path

from shoot import HERE, font_css, shoot

CHARS = "nohOHaegsv012"
SANS = "nohOHag"


def page(body: str, dark: bool = False) -> str:
    bg, fg, mute = ("#14161a", "#ece8e1", "#7d8590") if dark else ("#fbfaf7", "#1b1c1f", "#8a8f98")
    return f"""<!doctype html><meta charset=utf-8><style>{font_css()}
body{{margin:0;padding:28px 32px;background:{bg};color:{fg};font-family:'Inter';}}
.l{{font:11px/1.3 'Inter';color:{mute};letter-spacing:.02em;margin:18px 0 4px}}
.big{{font-size:150px;line-height:1.15;white-space:nowrap}}
.m{{font-size:64px;line-height:1.15;white-space:nowrap}}
.s{{font-size:16px;line-height:1.5}}
.metric{{background:linear-gradient(to bottom,transparent calc(50% - .5px),transparent 0)}}
</style>{body}"""


def glyph_proof(name: str) -> None:
    out = HERE / "specimens" / "proofs"
    rows = []
    for fam, label in (("VS Regular", "Serif Regular (text)"), ("VS Light", "Serif Light (display)")):
        rows.append(f"<div class=l>{label}</div><div class=big style=\"font-family:'{fam}'\">noaeg</div>")
        rows.append(f"<div class=big style=\"font-family:'{fam}'\">sv HO 012</div>")
    rows.append(f"<div class=l>Sans Regular</div><div class=big style=\"font-family:'VSans'\">noag HO</div>")
    shoot(page("".join(rows)), out / f"{name}-glyphs.png", 1260)
    rows = []
    for fam in ("VS Regular", "VS Light", "VSans"):
        rows.append(f"<div class=l>{fam}</div><div class=m style=\"font-family:'{fam}'\">nnonoon HHOHOOH</div>")
        rows.append(f"<div class=m style=\"font-family:'{fam}'\">noanaeagasavan</div>" if fam != "VSans" else
                    f"<div class=m style=\"font-family:'{fam}'\">nnanogonnaHOgga</div>")
    words = "season seven vegan saga noon gone songs ago vase oven goose save sang agenesis seance Havanas nonsense"
    for fam in ("VS Regular", "PT Serif", "Literata"):
        rows.append(f"<div class=l>{fam} 16 px</div><div class=s style=\"font-family:'{fam}'\">{words}</div>")
    shoot(page("".join(rows)), out / f"{name}-strings.png", 900)


def zoom(name: str, text: str, fams: tuple[str, ...] = ("VS Regular", "VS Light")) -> None:
    rows = "".join(f"<div style=\"font:330px/1.25 '{f}';white-space:nowrap\">{text}</div>" for f in fams)
    shoot(page(rows), HERE / "specimens" / "proofs" / f"{name}-zoom.png", 1300)


if __name__ == "__main__":
    if len(sys.argv) > 2:
        zoom(sys.argv[1], sys.argv[2])
    else:
        glyph_proof(sys.argv[1])
