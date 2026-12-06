"""Draws every master into a UFO source, then compiles each to a test font (OTF).

    python design/typeface/tools/build.py            (sources in design/typeface/sources, fonts in .../fonts)
"""
from __future__ import annotations

import sys
from pathlib import Path

import ufoLib2
from ufo2ft import compileOTF

import masters as M
import sans
import serif
from serif_more import MORE

HERE = Path(__file__).resolve().parent.parent
FAMILIES = [
    ("Vaultite Serif", M.REGULAR, serif.GLYPHS | MORE),
    ("Vaultite Serif", M.LIGHT, serif.GLYPHS | MORE),
    ("Vaultite Sans", M.SANS, sans.GLYPHS),
]


def draw(family: str, m: M.Master, glyphs: dict) -> ufoLib2.Font:
    f = ufoLib2.Font()
    i = f.info
    i.familyName, i.styleName = family, m.style
    i.unitsPerEm, i.xHeight, i.capHeight, i.ascender, i.descender = M.UPM, M.XH, M.CAP, M.ASC, M.DESC
    i.openTypeOS2WeightClass = m.weight
    i.openTypeHheaAscender, i.openTypeHheaDescender, i.openTypeHheaLineGap = M.LINE_ASC, M.LINE_DESC, 0
    i.openTypeOS2TypoAscender, i.openTypeOS2TypoDescender, i.openTypeOS2TypoLineGap = M.LINE_ASC, M.LINE_DESC, 0
    i.openTypeOS2WinAscent, i.openTypeOS2WinDescent = M.LINE_ASC, -M.LINE_DESC
    i.openTypeOS2Selection = [7]
    i.versionMajor, i.versionMinor = 0, 1
    i.copyright = "Copyright 2026 the Vaultite authors"
    i.openTypeNameDescription = "Stage 1 test font: control characters only."
    i.postscriptUnderlinePosition, i.postscriptUnderlineThickness = -120, 50
    nd = f.newGlyph(".notdef")
    nd.width = 500
    sp = f.newGlyph("space")
    sp.unicodes = [0x20]
    sp.width = 230 if "Light" not in m.name else 210
    order = [".notdef", "space"]
    for name, (fn, uni) in glyphs.items():
        shape, lsb, rsb = fn(m)
        path = shape.path()
        x0, _, x1, _ = path.bounds
        path = path.transform(1, 0, 0, 1, lsb - x0, 0)
        gl = f.newGlyph(name)
        gl.unicodes = [uni]
        path.draw(gl.getPen())
        gl.width = round(lsb + (x1 - x0) + rsb)
        order.append(name)
    f.glyphOrder = order
    return f


def main() -> None:
    src = HERE / "sources"
    out = HERE / "fonts"
    src.mkdir(exist_ok=True)
    out.mkdir(exist_ok=True)
    for family, m, glyphs in FAMILIES:
        ufo = draw(family, m, glyphs)
        stem = f"{family.replace(' ', '')}-{m.style}"
        ufo.save(src / f"{stem}.ufo", overwrite=True)
        otf = compileOTF(ufo, removeOverlaps=False, optimizeCFF=1)
        otf.save(out / f"{stem}.otf")
        print("built", stem, file=sys.stderr)


if __name__ == "__main__":
    main()
