"""The shared skeleton and each master's numbers. Units: 1000 per em.

One skeleton for the family (x-height, caps, ascenders, descenders, figures), so Serif, Sans and Mono set
together on a line. A master only changes weight, contrast, serif shape, widths and spacing.
"""
from __future__ import annotations

from dataclasses import dataclass, replace

# The skeleton: shared by every member of the family.
UPM = 1000
XH = 540
CAP = 720
ASC = 770
DESC = -230
FIG = 700
LINE_ASC = 960  # hhea/typo ascender and descender: a 1.25 line by default
LINE_DESC = -290

# The Vaultite cut: every sliced terminal and facet in the family leans at this angle from the stroke's normal.
CUT = 22.0


@dataclass(frozen=True)
class Master:
    name: str
    style: str
    weight: int
    # overshoot of round letters at the x-height and caps
    os: float
    osc: float
    # strokes: lowercase stem and hairline, caps stem and hairline; rounds are a little heavier than stems
    stem: float
    hair: float
    cstem: float
    chair: float
    rnd: float
    # lowercase foot serif: overhang past the stem, tip thickness, height where the facet meets the slope,
    # how high the bracket climbs the stem, and its run along the serif
    sl: float
    st: float
    sh: float
    sbh: float
    sbw: float
    # caps serif, same parts
    csl: float
    cst: float
    csh: float
    cbh: float
    cbw: float
    # lowercase head serif (the wedge flag on n, h, l): overhang, drop of its tip under the x-height,
    # tip thickness, rise of its top over the x-height at the stem
    hl: float
    hdrop: float
    ht: float
    hrise: float
    # widths
    ncount: float  # inside of n, stem to stem
    owide: float  # outside of o
    hcount: float
    Owide: float
    # spacing: side bearings at a stem and at a round
    sb: float
    sbo: float
    csb: float
    csbo: float


REGULAR = Master(
    name="Regular", style="Regular", weight=400,
    os=11, osc=13,
    stem=90, hair=40, cstem=100, chair=43, rnd=1.07,
    sl=46, st=15, sh=28, sbh=56, sbw=20,
    csl=56, cst=17, csh=30, cbh=64, cbw=24,
    hl=58, hdrop=34, ht=16, hrise=8,
    ncount=240, owide=472, hcount=372, Owide=664,
    sb=66, sbo=46, csb=88, csbo=56,
)

LIGHT = Master(
    name="Light", style="Light", weight=300,
    os=10, osc=12,
    stem=52, hair=22, cstem=58, chair=24, rnd=1.06,
    sl=42, st=6, sh=15, sbh=40, sbw=13,
    csl=50, cst=7, csh=16, cbh=46, cbw=15,
    hl=52, hdrop=30, ht=8, hrise=7,
    ncount=282, owide=494, hcount=404, Owide=704,
    sb=58, sbo=40, csb=78, csbo=48,
)

SANS = Master(
    name="Sans Regular", style="Regular", weight=400,
    os=11, osc=13,
    stem=84, hair=70, cstem=90, chair=78, rnd=1.04,
    sl=0, st=0, sh=0, sbh=0, sbw=0,
    csl=0, cst=0, csh=0, cbh=0, cbw=0,
    hl=0, hdrop=0, ht=0, hrise=0,
    ncount=226, owide=528, hcount=384, Owide=716,
    sb=58, sbo=40, csb=70, csbo=44,
)


def tune(m: Master, **kw: float) -> Master:
    return replace(m, **kw)
