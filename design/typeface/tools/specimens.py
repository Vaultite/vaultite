"""The specimens Lucas reviews: hero, note page, control strings, comparisons, skeleton, signatures.

    python design/typeface/tools/specimens.py [prefix]     (PNGs in design/typeface/specimens/)

Text uses only drawn characters: the lowercase, A E H I L N O T V, 0 1 2 and . , : - ’
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image

from shoot import HERE, font_css, shoot

OUT = HERE / "specimens"

LIGHT = dict(bg="#f7f5f0", fg="#1c1d20", mute="#8b8e95", line="#e4e0d8", card="#fffefb", teal="#2a8f86")
DARK = dict(bg="#121417", fg="#ebe7df", mute="#80858d", line="#2a2e34", card="#191c20", teal="#5cc2b6")

HEAD = "Own your notes."
SUB = ("Every note is a plain text file on your own computer. Vaultite lets you and your AIs write in it, "
       "and it stays yours.")
P1 = ("A notebook is only as good as the trust you have in it. In Vaultite every note is a plain file in a "
      "folder you own, so the words outlive the app that wrote them.")
P2 = ("The AI writes here too. It drafts a weekly review, links people to the projects they work on, and files "
      "away what you jotted on the train. Nothing is hidden: each change is a line you can read.")
WORDS = ("season seven vegan saga noon gone songs ago vase oven goose save sang agenesis seance Havanas nonsense "
         "evasions oneness")


def css(t: dict) -> str:
    return f"""{font_css()}
*{{box-sizing:border-box}}
body{{margin:0;background:{t['bg']};color:{t['fg']};-webkit-font-smoothing:antialiased}}
.cap{{font:500 11px/1.3 'Inter';color:{t['mute']};letter-spacing:.02em}}
.serif{{font-family:'VS Regular'}} .disp{{font-family:'VS Light'}}
"""


def trim(png: Path, bg: str) -> None:
    im = Image.open(png).convert("RGB")
    col = tuple(int(bg[i:i + 2], 16) for i in (1, 3, 5))
    px = im.load()
    w, h = im.size
    bottom = h
    while bottom > 1 and all(abs(px[x, bottom - 1][0] - col[0]) < 6 for x in range(0, w, 7)):
        bottom -= 1
    im.crop((0, 0, w, min(h, bottom + 64))).save(png, optimize=True)


def render(name: str, body: str, t: dict, height: int = 1800) -> Path:
    png = OUT / f"{name}.png"
    shoot(f"<!doctype html><meta charset=utf-8><style>{css(t)}</style>{body}", png, height)
    trim(png, t["bg"])
    return png


def hero(t: dict) -> str:
    return f"""<div style="padding:28px 40px 70px">
<div style="display:flex;align-items:center;gap:22px;font:15px 'VS Regular'">
 <span style="display:inline-block;width:14px;height:14px;background:{t['teal']};transform:rotate(45deg);border-radius:2px"></span>
 <span style="font-size:19px">Vaultite</span><span style="flex:1"></span>
 <span style="color:{t['mute']}">Notes</span><span style="color:{t['mute']}">Install</span>
 <span style="border:1px solid {t['line']};padding:6px 14px;border-radius:999px">Try Vaultite</span></div>
<div style="font:76px/1.02 'VS Light';letter-spacing:-0.012em;margin:120px 0 26px">{HEAD}</div>
<div style="font:21px/1.48 'VS Regular';max-width:600px;color:{t['fg']};opacity:.86">{SUB}</div>
<div style="margin-top:34px;display:flex;gap:12px;font:15px 'VS Regular'">
 <span style="background:{t['fg']};color:{t['bg']};padding:10px 20px;border-radius:999px">Try Vaultite</span>
 <span style="padding:10px 20px;border:1px solid {t['line']};border-radius:999px">On github</span></div>
<div class=cap style="margin-top:90px">Vaultite Serif Light 76 px, Regular 21 px and 15 px. Stage 1 test font.</div>
</div>"""


def note(t: dict) -> str:
    side = "".join(f"<div style=\"padding:7px 12px;border-radius:7px;{'background:' + t['line'] if i == 0 else ''}\">"
                   f"{s}</div>" for i, s in enumerate(
                       ["On keeping a quiet notebook", "Lighthouse, week 12", "Alice", "Reading list",
                        "Ideas to look at later"]))
    return f"""<div style="display:flex;min-height:100vh;font-family:'VS Regular'">
<div style="width:210px;border-right:1px solid {t['line']};padding:22px 10px;font-size:13.5px;line-height:1.3">
 <div style="padding:0 12px 16px;font-size:15px;display:flex;gap:9px;align-items:center">
 <span style="display:inline-block;width:10px;height:10px;background:{t['teal']};transform:rotate(45deg);border-radius:1.5px"></span>
 Notes</div>{side}</div>
<div style="flex:1;padding:44px 46px 60px">
 <div style="color:{t['mute']};font-size:13px">Notes / 2021</div>
 <div style="font:40px/1.1 'VS Light';letter-spacing:-0.01em;margin:14px 0 8px">On keeping a quiet notebook</div>
 <div style="color:{t['mute']};font-size:13px;margin-bottom:24px">Edited 12 Nov, 10:20</div>
 <div style="font-size:16px;line-height:1.6;max-width:500px">
 <p style="margin:0 0 14px">{P1}</p><p style="margin:0 0 22px">{P2}</p>
 <div style="font-size:21px;margin:0 0 10px">Lighthouse, week 12</div>
 <div>- Ask Alice about the launch note</div><div>- Look at the two open tasks</div>
 <div style="margin-bottom:24px">- Leave the rest alone</div>
 <div style="background:{t['card']};border:1px solid {t['line']};border-radius:12px;padding:14px 16px">
 <div style="font-size:13px;color:{t['teal']};margin-bottom:6px">Vaulty</div>
 I linked three notes to Lighthouse and left the rest alone. Two of them mention the launch date, so I added
 them to the week’s note.</div></div>
 <div class=cap style="margin-top:34px">Vaultite Serif Light 40 px, Regular 21, 16 and 13.5 px.</div>
</div></div>"""


def control(t: dict) -> str:
    rows = []
    for fam, label in (("VS Regular", "Serif Regular, text"), ("VS Light", "Serif Light, display"),
                       ("VSans", "Sans Regular, interface")):
        txt = "nnonoon HHOHOOH" if fam != "VSans" else "nnonoon HHOHOOH"
        rows.append(f"<div class=cap style='margin:18px 0 2px'>{label}, 64 px</div>"
                    f"<div style=\"font:64px/1.15 '{fam}';white-space:nowrap\">{txt}</div>")
        alt = "noanaeagasavan 012" if fam != "VSans" else "nanogan HOgaHOn"
        rows.append(f"<div style=\"font:64px/1.15 '{fam}';white-space:nowrap\">{alt}</div>")
    for fam in ("VS Regular", "VS Light"):
        rows.append(f"<div class=cap style='margin:22px 0 4px'>{fam.replace('VS', 'Serif')}, 16 px</div>"
                    f"<div style=\"font:16px/1.55 '{fam}'\">{WORDS}</div>")
    return f"<div style='padding:26px 40px 40px'>{''.join(rows)}</div>"


REFS = [
    ("VS Light", "Vaultite Serif Light", ""),
    ("Newsreader", "Newsreader Light, display (a Tiempos Headline stand-in)", "font-variation-settings:'opsz' 72;font-weight:300;"),
    ("PT Serif", "PT Serif (vaultite.com today)", ""),
    ("Literata Light", "Literata Light", ""),
    ("Instrument Serif", "Instrument Serif (what to stay away from)", ""),
]
BODY = [
    ("VS Regular", "Vaultite Serif Regular", ""),
    ("PT Serif", "PT Serif", ""),
    ("Literata", "Literata", ""),
    ("Newsreader", "Newsreader, text (Tiempos Text stand-in)", "font-variation-settings:'opsz' 16;"),
    ("Geist", "Geist (what to stay away from)", ""),
    ("Inter", "Inter (vaultite.com body today)", ""),
]


def compare(t: dict) -> str:
    rows = [f"<div class=cap style='margin:16px 0 0'>{label}</div>"
            f"<div style=\"font:58px/1.12 '{fam}';{extra}white-space:nowrap;letter-spacing:-0.01em\">Own your notes.</div>"
            for fam, label, extra in REFS]
    rows.append("<div style='height:22px'></div>")
    rows += [f"<div class=cap style='margin:14px 0 3px'>{label}, 16 px</div>"
             f"<div style=\"font:16px/1.55 '{fam}';{extra}\">{P1}</div>" for fam, label, extra in BODY]
    return f"<div style='padding:24px 40px 40px'>{''.join(rows)}</div>"


def skeleton(t: dict) -> str:
    fs = 150
    lines = "".join(
        f"<div style='position:absolute;left:0;right:0;top:{top}px;border-top:1px solid {t['teal']};opacity:.5'></div>"
        f"<div class=cap style='position:absolute;right:0;top:{top - 15}px'>{lab}</div>"
        for top, lab in ((fs * (0.96 - 0.72), "caps 720"), (fs * (0.96 - 0.54), "x-height 540"),
                         (fs * 0.96, "baseline"), (fs * (0.96 + 0.23), "descender 230")))
    row = (lambda fam, txt: f"<div style='position:relative;height:{fs * 1.25}px;margin:0 0 26px'>{lines}"
           f"<div style=\"position:absolute;top:0;font:{fs}px/{fs * 1.25}px '{fam}';white-space:nowrap;"
           f"height:{fs * 1.25}px\">{txt}</div></div>")
    return (f"<div style='padding:26px 40px 30px'><div class=cap>One skeleton: Serif Regular, Serif Light, Sans "
            f"Regular on the same metrics</div><div style='height:14px'></div>"
            f"{row('VS Regular', 'Hong ag')}{row('VS Light', 'Hong ag')}{row('VSans', 'Hong ag')}"
            f"<div style=\"font:30px/1.3 'VS Regular';margin-top:6px\">Hang on <span style=\"font-family:'VSans'\">"
            f"Hang on</span> <span style=\"font-family:'VS Light'\">Hang on</span></div></div>")


def signatures(t: dict) -> str:
    cell = (lambda txt, lab, fam="VS Regular", size=230:
            f"<div style='flex:1;min-width:0'><div style=\"font:{size}px/1.1 '{fam}';text-align:center\">{txt}</div>"
            f"<div class=cap style='text-align:center;margin-top:4px'>{lab}</div></div>")
    return (f"<div style='padding:26px 40px 40px'><div class=cap>The signatures, Serif Regular at 230 px</div>"
            f"<div style='display:flex;gap:10px;margin-top:6px'>"
            f"{cell('g', 'the ear: a cut stone set on the bowl')}{cell('a', 'terminals sliced, never balled')}"
            f"{cell('n', 'wedge serifs, two flat facets')}</div>"
            f"<div style='display:flex;gap:10px;margin-top:26px'>"
            f"{cell('i.', 'dots are cut gems: table, crown, point')}{cell('t', 'the t’s top: one facet')}"
            f"{cell('e', 'the e ends on the shared cut')}</div>"
            f"<div style=\"font:44px/1.25 'VS Light';margin-top:34px\">a quiet, sturdy serif with facets.</div>"
            f"</div>")


def alphabet(t: dict) -> str:
    return "".join(f"<div style=\"font:96px/1.2 '{f}';padding:0 40px\">abcdefghijklm<br>nopqrstuvwxyz<br>"
                   f"AEHILNOTV<br>012 .,:-’</div>" for f in ("VS Regular", "VS Light"))


def main(prefix: str = "") -> None:
    made = []
    for mode, t in (("light", LIGHT), ("dark", DARK)):
        made.append(render(f"{prefix}hero-{mode}", hero(t), t, 1100))
        made.append(render(f"{prefix}note-{mode}", note(t), t, 1300))
        made.append(render(f"{prefix}compare-{mode}", compare(t), t, 1600))
    made.append(render(f"{prefix}control", control(t=LIGHT), LIGHT, 1300))
    made.append(render(f"{prefix}skeleton", skeleton(LIGHT), LIGHT, 1100))
    made.append(render(f"{prefix}signatures", signatures(LIGHT), LIGHT, 1100))
    made.append(render(f"{prefix}alphabet", alphabet(LIGHT), LIGHT, 1300))
    for p in made:
        print(p.relative_to(HERE.parent.parent))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "")
