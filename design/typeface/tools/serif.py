"""Vaultite Serif: the control characters, drawn from the master's numbers.

Spacing is given at the outline's extremes: a stem's side bearing minus the serif's overhang, a round's own.
"""
from __future__ import annotations

import math

from masters import CAP, CUT, DESC, FIG, XH, Master
from pen import N, Shape, poly, rect, ring, stroke, superellipse


# ---- serifs --------------------------------------------------------------------------------------------------

def foot(m: Master, xl: float, xr: float, left: float | None = None, right: float | None = None,
         y: float = 0, flip: bool = False, cap: bool = False):
    """A wedge serif with a two-facet bracket: a steep facet off the stem, then a long flat slope to a sharp tip."""
    sl, st, sh, bh, bw = (m.csl, m.cst, m.csh, m.cbh, m.cbw) if cap else (m.sl, m.st, m.sh, m.sbh, m.sbw)
    L = sl if left is None else left
    R = sl if right is None else right
    s = -1 if flip else 1
    pts = [(xr, y + s * (bh + 40)), (xr, y + s * bh)]
    if R > 0:
        pts += [(xr + bw, y + s * sh), (xr + R, y + s * st), (xr + R, y)]
    else:
        pts += [(xr, y)]
    if L > 0:
        pts += [(xl - L, y), (xl - L, y + s * st), (xl - bw, y + s * sh)]
    else:
        pts += [(xl, y)]
    pts += [(xl, y + s * bh), (xl, y + s * (bh + 40))]
    return poly(pts)


def head(m: Master, xl: float, xr: float, top: float = XH):
    """The lowercase head serif: a wedge flag, its top a straight slope from over the stem down to the tip."""
    tip_y = top - m.hdrop
    under = tip_y - m.ht
    return poly([
        (xr, top + m.hrise), (xl - m.hl, tip_y), (xl - m.hl, under),
        (xl - m.sbw * 0.7, under - m.ht * 0.35), (xl, under - m.sbh * 0.55),
        (xl, top - 220), (xr, top - 220),
    ])


# ---- rounds --------------------------------------------------------------------------------------------------

def bowl(cx: float, cy: float, rx: float, ry: float, side: float, top: float, bot: float, stress: float,
         k_out=0.585, k_in=0.62):
    """A ring whose thin points slide along the stress axis: the top's to the left, the bottom's to the right."""
    outer = superellipse(cx, cy, rx, ry, k_out)
    ri_y = ry - (top + bot) / 2
    inner = superellipse(cx, cy + (bot - top) / 2, rx - side, ri_y, k_in, top_dx=-stress, bot_dx=stress)
    return ring(outer, inner)


# ---- glyphs --------------------------------------------------------------------------------------------------

def arch(m: Master, xl: float, count: float):
    """The n's arch from the stem at xl: thin where it leaves the stem, full at the shoulder."""
    s = m.stem
    rl = xl + s + count
    return stroke([
        N(xl + s * 0.45, XH * 0.6, 62, m.hair * 1.25, k=0.5),
        N((xl + s + rl) / 2 + count * 0.08, XH + m.os - m.hair * 0.55, 0, m.hair * 1.1, k=0.6),
        N(rl + s / 2, XH * 0.46, -90, s),
    ])


def n(m: Master, top: float = XH, arches: int = 1, count: float | None = None):
    s = m.stem
    c = m.ncount if count is None else count
    sh = Shape()
    sh.add(rect(0, 0, s, top - 80))
    sh.add(head(m, 0, s, top))
    sh.add(foot(m, 0, s))
    for k in range(arches):
        xl = k * (s + c)
        rl = xl + s + c
        sh.add(rect(rl, 0, rl + s, XH * 0.5))
        sh.add(arch(m, xl, c))
        sh.add(foot(m, rl, rl + s))
    return sh, m.sb - m.sl, m.sb - m.sl


def o(m: Master):
    w = m.owide
    side = m.stem * m.rnd
    sh = Shape().add(bowl(w / 2, XH / 2, w / 2, XH / 2 + m.os, side, m.hair * 1.06, m.hair * 1.06, w * 0.035))
    return sh, m.sbo, m.sbo


def H(m: Master):
    s = m.cstem
    rl = s + m.hcount
    rr = rl + s
    bar = m.chair * 1.12
    by = CAP * 0.5 + 6
    sh = Shape()
    sh.add(rect(0, 0, s, CAP)).add(rect(rl, 0, rr, CAP))
    sh.add(rect(s - 1, by - bar / 2, rl + 1, by + bar / 2))
    for xl, xr in ((0, s), (rl, rr)):
        sh.add(foot(m, xl, xr, cap=True))
        sh.add(foot(m, xl, xr, y=CAP, flip=True, cap=True))
    return sh, m.csb - m.csl, m.csb - m.csl


def O(m: Master):
    w = m.Owide
    side = m.cstem * m.rnd
    sh = Shape().add(bowl(w / 2, CAP / 2, w / 2, CAP / 2 + m.osc, side, m.chair * 1.06, m.chair * 1.06, w * 0.03))
    return sh, m.csbo, m.csbo


def a_bowl(m: Master, ra: float, bt: float, side: float, top: float, bot: float):
    """The a's bowl: flat on top where it meets the stem, full on the left, its right side hidden in the stem."""
    outer_r = ra + m.stem * 0.5
    outer = superellipse(outer_r / 2 + 2, (bt - m.os) / 2, outer_r / 2 - 2, (bt + m.os) / 2, (0.74, 0.6, 0.58, 0.62))
    in_l, in_r = 2 + side, ra + 6
    inner = superellipse((in_l + in_r) / 2, (bt - top - m.os + bot) / 2, (in_r - in_l) / 2,
                         (bt - top + m.os - bot) / 2, (0.7, 0.62, 0.6, 0.64), top_dx=-10, bot_dx=12)
    return ring(outer, inner)


def a(m: Master):
    s = m.stem
    w = m.owide * 0.91
    ra = w - s
    sh = Shape()
    sh.add(rect(ra, 0, w, XH * 0.6))
    sh.add(stroke([
        N(ra + s / 2, XH * 0.56, 90, s, k=0.62),
        N(w * 0.47, XH + m.os - m.hair * 0.55, 180, m.hair * 1.1, k=0.5),
        N(w * 0.1, XH * 0.69, 252, s * 0.8, cut=252 - 90 + 35),
    ]))
    sh.add(a_bowl(m, ra, XH * 0.6, s * 0.93, m.hair * 0.95, m.hair * 1.25))
    sh.add(foot(m, ra, w, left=0))
    return sh, m.sbo + 4, m.sb - m.sl


def e(m: Master):
    w = m.owide * 0.94
    cx, cy = w / 2, XH / 2
    side = m.stem * m.rnd
    ry = XH / 2 + m.os
    bar = m.hair * 1.1
    sh = Shape()
    outer = superellipse(cx, cy, cx, ry, 0.585, right_dy=XH * 0.09)
    inner = superellipse(cx + side * 0.12, cy, cx - side * 0.88, ry - m.hair * 1.06, 0.62, top_dx=-w * 0.04,
                         right_dy=XH * 0.12)
    sh.add(ring(outer, inner))
    sh.cut(rect(-50, -100, w + 50, cy))
    sh.add(rect(side * 0.5, cy, w - side * 0.7, cy + bar))
    sh.add(stroke([
        N(side / 2, cy, -90, side, k=0.6),
        N(cx + w * 0.04, -m.os + m.hair * 0.68, 0, m.hair * 1.35, k=0.5),
        N(w - side * 0.45, XH * 0.25, 56, side * 0.72, cut=56 + 90 - CUT),
    ]))
    return sh, m.sbo, m.sbo - 4


def g(m: Master):
    s = m.stem
    w = m.owide * 1.0
    sh = Shape()
    # upper bowl
    bw_ = w * 0.7
    bl = w * 0.1
    bb = XH * 0.24
    bcx, bcy = bl + bw_ / 2, (bb + XH + m.os) / 2
    sh.add(bowl(bcx, bcy, bw_ / 2, (XH + m.os - bb) / 2, s * 0.97, m.hair * 1.05, m.hair * 1.05, 8, 0.6, 0.64))
    # the ear: a small cut stone set on the bowl's shoulder, its top flat on the x-height
    br = bl + bw_
    et = m.hair * 1.25
    sh.add(poly([
        (br - s * 0.85, XH - m.hair * 0.6), (br - s * 0.25, XH + m.os * 0.3), (br + s * 0.5, XH + m.os * 0.3),
        (br + s * 0.82, XH + m.os * 0.3 - et * 0.55), (br + s * 0.45, XH + m.os * 0.3 - et * 1.1),
        (br - s * 0.3, XH - et * 2.6), (br - s * 0.7, XH * 0.7),
    ]))
    # lower loop: a wide ring under the baseline, flat on top where the link runs into it
    lt = 34
    lb = DESC - m.os
    top_t = m.hair * 1.45
    outer = superellipse(w / 2, (lt + lb) / 2, w / 2, (lt - lb) / 2, (0.66, 0.66, 0.58, 0.58))
    inner = superellipse(w / 2 + 6, (lt - top_t + lb + m.hair * 1.15) / 2, w / 2 - s * 0.92,
                         (lt - top_t - lb - m.hair * 1.15) / 2, (0.7, 0.7, 0.6, 0.6), bot_dx=10)
    sh.add(ring(outer, inner))
    # link: from the bowl's foot, a short neck down into the loop's top
    sh.add(stroke([
        N(bl + s * 0.8, bb + m.hair * 0.5, 215, m.hair * 1.25, k=0.55),
        N(bl + s * 0.15, (bb + lt) / 2 - 6, 270, m.hair * 1.5, k=0.55),
        N(bl + s * 2.2, lt - top_t * 0.5, 0, top_t),
    ]))
    return sh, m.sbo - 8, m.sbo - 8


def s_(m: Master):
    s = m.stem
    w = m.owide * 0.8
    sh = Shape()
    sh.add(stroke([
        N(w * 0.88, XH * 0.73, 105, s * 0.8, cut=105 - 90 + CUT, k=0.55),
        N(w * 0.5, XH + m.os - m.hair * 0.55, 180, m.hair * 1.1, k=0.58),
        N(s * 0.5 + w * 0.04, XH * 0.74, 270, s * 0.98, k=0.55),
        N(w * 0.5, XH * 0.49, -16, s * 1.02, k=0.55),
        N(w - s * 0.5 - w * 0.02, XH * 0.235, 270, s * 1.02, k=0.58),
        N(w * 0.47, -m.os + m.hair * 0.6, 180, m.hair * 1.2, k=0.55),
        N(w * 0.08, XH * 0.23, 100, s * 0.82, cut=100 - 90 + CUT),
    ]))
    return sh, m.sbo, m.sbo


def v(m: Master, top: float = XH, w: float | None = None, cap: bool = False):
    stem = m.cstem if cap else m.stem
    hair = m.chair if cap else m.hair
    wl = stem * 1.14
    wr = hair * 1.6
    w = m.owide * 0.98 if w is None else w
    vx = w / 2 + wl * 0.12
    dip = 6 if not cap else 8
    sh = Shape()
    sh.add(poly([(0, top), (wl, top), (vx + wl * 0.5, -dip), (vx - wl * 0.5, -dip)]))
    sh.add(poly([(w - wr, top), (w, top), (vx + wr, -dip), (vx - wr, -dip)]))
    sh.cut(poly([(0, top), (vx, -dip), (vx - 600, -dip - 300)]))
    sh.cut(poly([(w, top), (w + 600, -dip - 300), (vx, -dip)]))
    sh.cut(rect(-100, -100, w + 100, -dip + 0.01))
    sl = m.csl if cap else m.sl
    sh.add(diag_serif(m, 0, wl, top, sl * 1.05, sl * 0.55, cap))
    sh.add(diag_serif(m, w - wr, w, top, sl * 0.55, sl * 0.95, cap))
    return sh, m.sb - sl * 1.05, m.sb - sl * 0.95


def diag_serif(m: Master, xl: float, xr: float, top: float, left: float, right: float, cap: bool = False,
               bottom: bool = False):
    """A serif for a diagonal: the plain wedge, its bracket short so it sits on the slanted stroke."""
    st, sh_, bw = (m.cst, m.csh, m.cbw) if cap else (m.st, m.sh, m.sbw)
    g = 1 if bottom else -1
    return poly([
        (xl - left, top), (xr + right, top), (xr + right, top + g * st), (xr + bw * 0.6, top + g * sh_ * 0.9),
        (xr, top + g * sh_ * 1.5), (xl, top + g * sh_ * 1.5), (xl - bw * 0.6, top + g * sh_ * 0.9),
        (xl - left, top + g * st),
    ])


def zero(m: Master):
    w = 520
    side = m.stem * 1.08
    sh = Shape().add(bowl(w / 2, FIG / 2, w / 2 - 30, FIG / 2 + m.osc * 0.8, side, m.hair * 1.15, m.hair * 1.15,
                          12, 0.6, 0.64))
    return sh, 45, 45


def one(m: Master):
    s = m.stem * 1.06
    x0 = 0
    sh = Shape()
    sh.add(rect(x0, 0, x0 + s, FIG + 4))
    flag = m.stem * 0.95
    sh.add(stroke([
        N(x0 + s * 0.5, FIG - 6, 210, flag * 0.85, cut=180 + 90 - CUT * 0.6, line=True),
        N(x0 - 150, FIG - 118, 205, flag * 0.55, cut=210 + 90 - CUT),
    ]))
    sh.add(rect(x0, FIG - 40, x0 + s, FIG + 2))
    sh.add(foot(m, x0, x0 + s, left=m.sl * 2.2, right=m.sl * 2.2, cap=False))
    return sh, 100, 120


def two(m: Master):
    s = m.stem * 1.04
    w = 470
    base = m.hair * 1.5
    sh = Shape()
    sh.add(stroke([
        N(w * 0.1, FIG * 0.71, 78, s * 0.84, cut=78 - 90 + 180 + CUT, k=0.55),
        N(w * 0.5, FIG + m.osc * 0.8 - m.hair * 0.6, 0, m.hair * 1.15, k=0.6),
        N(w - s * 0.52, FIG * 0.69, -90, s * 1.02, k=0.5),
        N(w * 0.06 + s * 0.45, base * 0.5, -128, s * 0.9),
    ]))
    sh.add(rect(w * 0.04, 0, w, base))
    sh.add(poly([(w - 6, 0), (w, 0), (w + 6, base + 70), (w - m.stem * 0.35, base + 10), (w - m.stem * 0.6, base)]))
    sh.cut(rect(-200, -200, w + 200, 0))
    return sh, 50, 40


GLYPHS = {
    "n": (n, 0x6E), "o": (o, 0x6F), "H": (H, 0x48), "O": (O, 0x4F), "a": (a, 0x61), "e": (e, 0x65),
    "g": (g, 0x67), "s": (s_, 0x73), "v": (v, 0x76), "zero": (zero, 0x30), "one": (one, 0x31), "two": (two, 0x32),
}

__all__ = ["GLYPHS", "foot", "head", "bowl", "math"]
