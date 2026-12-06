"""Vaultite Serif beyond the control characters: the rest of the lowercase, a few capitals, punctuation.

A first pass derived from the control characters' parts, so that real words can be set in the proofs.
"""
from __future__ import annotations

import math

from masters import ASC, CAP, CUT, DESC, XH, Master
from pen import N, Shape, poly, rect, ring, stroke, superellipse
from serif import diag_serif, foot, head, n, v


def gem(cx: float, bottom: float, w: float, h: float):
    """The dot: a cut stone's outline, a flat table on top, a short crown, a long pavilion to a point."""
    table = w * 0.42
    girdle = bottom + h * 0.66
    return poly([(cx - table / 2, bottom + h), (cx + table / 2, bottom + h), (cx + w / 2, girdle),
                 (cx, bottom), (cx - w / 2, girdle)])


def dot_size(m: Master) -> tuple[float, float]:
    return m.stem * 1.45, m.stem * 1.5


def side_bowl(m: Master, x0: float, x1: float, stem_right: bool, y0: float = 0, y1: float = XH):
    """The bowl of b d p q: an o whose stem side is flattened where it runs into the stem."""
    s = m.stem
    side = s * m.rnd
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    rx, ry = (x1 - x0) / 2, (y1 - y0) / 2 + m.os
    flat, full = 0.74, 0.585
    k = (flat, full, full, flat) if stem_right else (full, flat, flat, full)
    outer = superellipse(cx, cy, rx, ry, k)
    shift = side * 0.5 if stem_right else -side * 0.5
    ki = (0.76, 0.62, 0.62, 0.76) if stem_right else (0.62, 0.76, 0.76, 0.62)
    inner = superellipse(cx + shift * 0.5, cy, rx - side * 0.75, ry - m.hair * 1.06, ki,
                         top_dx=-12 if stem_right else 12, bot_dx=12 if stem_right else -12)
    return ring(outer, inner)


def h(m: Master):
    return n(m, top=ASC)


def m_(m: Master):
    return n(m, arches=2, count=m.ncount * 0.84)


def u(m: Master):
    s = m.stem
    c = m.ncount
    w = 2 * s + c
    sh = Shape()
    sh.add(rect(0, XH * 0.5, s, XH - 80)).add(head(m, 0, s))
    sh.add(rect(s + c, 0, w, XH - 80)).add(head(m, s + c, w))
    sh.add(stroke([
        N(w - s * 0.45, XH * 0.4, 242, m.hair * 1.25, k=0.5),
        N(w - ((s + s + c) / 2 + c * 0.08), -m.os + m.hair * 0.55, 180, m.hair * 1.1, k=0.6),
        N(s / 2, XH * 0.54, 90, s),
    ]))
    sh.add(foot(m, s + c, w, left=0))
    return sh, m.sb - m.hl, m.sb - m.sl


def r(m: Master):
    s = m.stem
    sh = Shape()
    sh.add(rect(0, 0, s, XH - 80)).add(head(m, 0, s)).add(foot(m, 0, s, right=m.sl * 1.5))
    sh.add(stroke([
        N(s * 0.45, XH * 0.6, 62, m.hair * 1.25, k=0.5),
        N(s + 95, XH + m.os - m.hair * 0.55, 0, m.hair * 1.1, k=0.55),
        N(s + 200, XH - 50, -70, s * 0.78, cut=-70 + 90 + 180 - 30),
    ]))
    return sh, m.sb - m.sl, 8


def i(m: Master, top: float = XH):
    s = m.stem
    dw, dh = dot_size(m)
    sh = Shape().add(rect(0, 0, s, top - 80)).add(head(m, 0, s, top)).add(foot(m, 0, s))
    sh.add(gem(s / 2 - 6, XH + 120, dw, dh))
    return sh, m.sb - m.sl, m.sb - m.sl


def j(m: Master):
    s = m.stem
    dw, dh = dot_size(m)
    sh = Shape().add(rect(0, DESC * 0.4, s, XH - 80)).add(head(m, 0, s))
    sh.add(stroke([
        N(s / 2, DESC * 0.35, -90, s, k=0.55),
        N(s / 2 - 105, DESC - m.os + m.hair * 0.6, 180, m.hair * 1.2, k=0.55),
        N(s / 2 - 200, DESC + 55, 115, s * 0.72, cut=115 + 90 - 35),
    ]))
    sh.add(gem(s / 2 - 6, XH + 120, dw, dh))
    return sh, -36, m.sb - m.sl


def l(m: Master):
    s = m.stem
    sh = Shape().add(rect(0, 0, s, ASC - 80)).add(head(m, 0, s, ASC)).add(foot(m, 0, s))
    return sh, m.sb - m.sl, m.sb - m.sl


def t(m: Master):
    s = m.stem
    bar = m.hair * 1.15
    sh = Shape()
    sh.add(poly([(0, XH * 0.3), (s, XH * 0.3), (s, XH + 150), (0, XH + 92)]))
    sh.add(poly([(-s * 0.95, XH - bar), (s + s * 1.7, XH - bar), (s + s * 1.7, XH), (-s * 0.95 + 24, XH)]))
    sh.add(stroke([
        N(s / 2, XH * 0.32, -90, s, k=0.55),
        N(s + 70, -m.os + m.hair * 0.6, 0, m.hair * 1.2, k=0.52),
        N(s + 175, XH * 0.17, 58, s * 0.62, cut=58 + 90 - CUT),
    ]))
    return sh, 12, m.sbo * 0.6


def f(m: Master):
    s = m.stem
    bar = m.hair * 1.15
    sh = Shape()
    sh.add(rect(0, 0, s, ASC - 150)).add(foot(m, 0, s, right=m.sl * 1.6))
    sh.add(stroke([
        N(s / 2, ASC - 160, 90, s, k=0.55),
        N(s + 95, ASC + m.os - m.hair * 0.6, 0, m.hair * 1.1, k=0.52),
        N(s + 215, ASC - 70, -68, s * 0.74, cut=-68 + 90 + 180 - 30),
    ]))
    sh.add(rect(-s * 0.9, XH - bar, s + s * 1.5, XH))
    return sh, m.sb - m.sl, -28


def d(m: Master):
    s = m.stem
    w = m.owide * 0.93
    ra = w - s
    sh = Shape().add(side_bowl(m, 0, ra + s * 0.5, True))
    sh.add(rect(ra, 0, w, ASC - 80)).add(head(m, ra, w, ASC)).add(foot(m, ra, w, left=0))
    return sh, m.sbo, m.sb - m.sl


def b(m: Master):
    s = m.stem
    w = m.owide * 0.93
    sh = Shape().add(side_bowl(m, s * 0.5, w, False))
    sh.add(rect(0, 0, s, ASC - 80)).add(head(m, 0, s, ASC))
    return sh, m.sb - m.hl, m.sbo


def p(m: Master):
    s = m.stem
    w = m.owide * 0.93
    sh = Shape().add(side_bowl(m, s * 0.5, w, False))
    sh.add(rect(0, DESC, s, XH - 80)).add(head(m, 0, s)).add(foot(m, 0, s, y=DESC))
    return sh, m.sb - m.sl, m.sbo


def q(m: Master):
    s = m.stem
    w = m.owide * 0.93
    ra = w - s
    sh = Shape().add(side_bowl(m, 0, ra + s * 0.5, True))
    sh.add(rect(ra, DESC, w, XH + m.os * 0.3)).add(foot(m, ra, w, y=DESC))
    return sh, m.sbo, m.sb - m.sl


def c(m: Master):
    s = m.stem
    w = m.owide * 0.9
    side = s * m.rnd
    sh = Shape().add(stroke([
        N(w - s * 0.42, XH * 0.73, 98, s * 0.82, cut=-24, k=0.5),
        N(w * 0.53, XH + m.os - m.hair * 0.55, 180, m.hair * 1.08, k=0.585),
        N(side / 2, XH / 2, 270, side, k=0.585),
        N(w * 0.55, -m.os + m.hair * 0.68, 0, m.hair * 1.35, k=0.5),
        N(w - side * 0.4, XH * 0.25, 56, side * 0.72, cut=56 + 90 - CUT),
    ]))
    return sh, m.sbo, m.sbo - 6


def _diag(x0: float, y0: float, x1: float, y1: float, wh: float):
    """A straight stroke whose horizontal width is wh."""
    return poly([(x0, y0), (x0 + wh, y0), (x1 + wh, y1), (x1, y1)])


def k(m: Master):
    s = m.stem
    sh = Shape().add(rect(0, 0, s, ASC - 80)).add(head(m, 0, s, ASC)).add(foot(m, 0, s))
    arm_top = s + 250
    hw = m.hair * 1.35
    ye = XH * 0.3
    run = (arm_top - hw - s) / (XH - ye)

    def on_arm(yy: float, right: bool) -> tuple[float, float]:
        return s + (yy - ye) * run + (hw if right else 0), yy

    sh.add(poly([on_arm(ye - s / run, False), on_arm(ye - s / run, True), on_arm(XH, True), on_arm(XH, False)]))
    lw = s * 0.9
    xb = s + 300 - lw
    sh.add(poly([on_arm(XH * 0.42, False), on_arm(XH * 0.5, True), (xb + lw, 0), (xb, 0)]))
    sh.cut(rect(-200, XH, 1000, XH + 300)).cut(rect(-200, -200, 1000, 0))
    sh.add(rect(0, 0, s, ASC - 80))
    sh.add(diag_serif(m, arm_top - m.hair * 1.6, arm_top, XH, m.sl * 0.7, m.sl * 0.85))
    sh.add(diag_serif(m, xb, xb + lw, 0, m.sl * 0.4, m.sl * 0.9, bottom=True))
    return sh, m.sb - m.sl, m.sb - m.sl * 0.9


def w(m: Master):
    wid = m.owide * 1.42
    left, _, _ = v(m, w=wid * 0.58)
    sh = Shape().add(left.path())
    right, _, _ = v(m, w=wid * 0.58)
    sh.add(right.path().transform(1, 0, 0, 1, wid * 0.42, 0))
    return sh, m.sb - m.sl * 1.05, m.sb - m.sl * 0.95


def y(m: Master):
    """The v, its thin arm running on past the vertex into a tail that ends on a sliced terminal."""
    s = m.stem
    wid = m.owide * 0.98
    vv, lsb, rsb = v(m, w=wid)
    vx = wid / 2 + s * 1.14 * 0.12
    dip = 6
    slope = (wid - vx) / (XH + dip)
    wr = m.hair * 1.6

    def right(yy: float) -> float:
        return vx + slope * (yy + dip)

    ty = DESC * 0.42
    sh = Shape().add(vv.path())
    ang = 180 + math.degrees(math.atan2(1, slope))
    perp = wr * math.sin(math.atan2(1, slope))
    sh.add(stroke([
        N(right(XH * 0.5) - wr / 2, XH * 0.5, ang, perp, line=True),
        N(right(ty) - wr / 2, ty, ang, perp, k=0.55),
        N(right(ty) - wr / 2 - 110, DESC - m.os + m.hair * 0.6, 180, m.hair * 1.2, k=0.55),
        N(right(ty) - wr / 2 - 200, DESC + 46, 125, s * 0.64, cut=125 + 90 - 35),
    ]))
    return sh, lsb, rsb


def x(m: Master):
    s = m.stem
    wid = m.owide * 0.92
    thick, thin = s * 1.12, m.hair * 1.55
    sh = Shape()
    sh.add(_diag(0, XH, wid - thick, 0, thick))
    sh.add(_diag(wid - thin, XH, 0, 0, thin))
    sh.cut(rect(-300, XH, wid + 300, XH + 300)).cut(rect(-300, -300, wid + 300, 0))
    sh.add(diag_serif(m, 0, thick, XH, m.sl, m.sl * 0.5))
    sh.add(diag_serif(m, wid - thin, wid, XH, m.sl * 0.5, m.sl * 0.9))
    sh.add(diag_serif(m, 0, thin, 0, m.sl * 0.9, m.sl * 0.5, bottom=True))
    sh.add(diag_serif(m, wid - thick, wid, 0, m.sl * 0.5, m.sl, bottom=True))
    return sh, m.sb - m.sl, m.sb - m.sl


def z(m: Master):
    s = m.stem
    wid = m.owide * 0.84
    bt, bb = m.hair * 1.3, m.hair * 1.45
    sh = Shape()
    sh.add(rect(0, XH - bt, wid, XH)).add(rect(0, 0, wid, bb))
    sh.add(_diag(wid - s * 1.25, XH - bt, 0, bb, s * 1.25))
    sh.add(poly([(0, XH), (14, XH), (14, XH - bt), (0, XH - bt - 90)]))
    sh.add(poly([(wid, 0), (wid - 14, 0), (wid - 14, bb), (wid, bb + 100)]))
    sh.cut(rect(-100, -300, wid + 100, 0)).cut(rect(-100, XH, wid + 100, XH + 300))
    return sh, m.sbo * 0.8, m.sbo * 0.8


# ---- capitals ------------------------------------------------------------------------------------------------

def I(m: Master):
    s = m.cstem
    sh = Shape().add(rect(0, 0, s, CAP)).add(foot(m, 0, s, cap=True)).add(foot(m, 0, s, y=CAP, flip=True, cap=True))
    return sh, m.csb - m.csl, m.csb - m.csl


def vserif(x0: float, y: float, length: float, thick: float, up: bool, sw: float):
    """A wedge serif standing on an arm's end: vertical, pointing up or down."""
    sgn = 1 if up else -1
    return poly([(x0, y), (x0, y + sgn * length), (x0 - sw * 0.25, y + sgn * length),
                 (x0 - sw, y + sgn * thick * 0.4), (x0 - sw, y)])


def L(m: Master):
    s = m.cstem
    wid = m.Owide * 0.72
    arm = m.chair * 1.25
    sh = Shape().add(rect(0, 0, s, CAP)).add(foot(m, 0, s, cap=True, right=0))
    sh.add(foot(m, 0, s, y=CAP, flip=True, cap=True)).add(rect(0, 0, wid, arm))
    sh.add(vserif(wid, 0, 175, arm, True, m.cstem * 0.4))
    return sh, m.csb - m.csl, 30


def E(m: Master):
    s = m.cstem
    wid = m.Owide * 0.74
    arm = m.chair * 1.22
    sh = Shape().add(rect(0, 0, s, CAP))
    sh.add(foot(m, 0, s, cap=True, right=0)).add(foot(m, 0, s, y=CAP, flip=True, cap=True, right=0))
    sh.add(rect(0, CAP - arm, wid - 8, CAP)).add(rect(0, 0, wid, arm))
    mid = CAP * 0.5 + 6
    sh.add(rect(0, mid - arm / 2, wid * 0.82, mid + arm / 2))
    sh.add(vserif(wid - 8, CAP, 160, arm, False, m.cstem * 0.38))
    sh.add(vserif(wid, 0, 175, arm, True, m.cstem * 0.4))
    sh.add(poly([(wid * 0.82, mid - 60), (wid * 0.82, mid + 60), (wid * 0.82 - 26, mid + arm / 2),
                 (wid * 0.82 - 26, mid - arm / 2)]))
    return sh, m.csb - m.csl, 34


def T(m: Master):
    s = m.cstem
    wid = m.Owide * 0.88
    arm = m.chair * 1.22
    sx = (wid - s) / 2
    sh = Shape().add(rect(0, CAP - arm, wid, CAP)).add(rect(sx, 0, sx + s, CAP)).add(foot(m, sx, sx + s, cap=True))
    sh.add(vserif(wid, CAP, 165, arm, False, m.cstem * 0.38))
    sh.add(vserif(0, CAP, 165, arm, False, -m.cstem * 0.38))
    return sh, 40, 40


def N_(m: Master):
    s = m.cstem
    thin = m.chair * 1.45
    wid = m.Owide * 0.98
    sh = Shape()
    sh.add(rect(0, 0, thin, CAP - 30)).add(rect(wid - thin, 0, wid, CAP))
    sh.add(_diag(0, CAP, wid - s * 1.2, -8, s * 1.2))
    sh.cut(rect(wid, -300, wid + 400, CAP)).cut(rect(-300, CAP, wid + 300, CAP + 300))
    sh.add(foot(m, 0, thin, cap=True)).add(foot(m, wid - thin, wid, y=CAP, flip=True, cap=True))
    sh.add(poly([(-m.csl, CAP), (s * 0.5, CAP), (s * 0.3, CAP - m.csh * 1.3), (0, CAP - m.csh * 1.3),
                 (-m.cbw * 0.6, CAP - m.csh * 0.9), (-m.csl, CAP - m.cst)]))
    return sh, m.csb - m.csl, m.csb - m.csl


def V(m: Master):
    return v(m, top=CAP, w=m.Owide * 0.98, cap=True)


def A(m: Master):
    s = m.cstem
    wid = m.Owide * 0.98
    thick, thin = s * 1.16, m.chair * 1.5
    ax = wid / 2 - thick * 0.1
    top = CAP + 12
    sh = Shape()
    sh.add(poly([(0, 0), (thin, 0), (ax + thin * 0.5, top), (ax - thin * 0.5, top)]))
    sh.add(poly([(wid - thick, 0), (wid, 0), (ax + thick * 0.5, top), (ax - thick * 0.5, top)]))
    sh.cut(poly([(0, 0), (ax, top), (ax - 600, top + 300)]))
    sh.cut(poly([(wid, 0), (wid + 600, top + 300), (ax, top)]))
    sh.cut(rect(-100, top - 0.01, wid + 100, top + 300))
    bar = m.chair * 1.1
    sh.add(rect(wid * 0.2, CAP * 0.28, wid * 0.8, CAP * 0.28 + bar))
    sh.cut(rect(-300, -300, wid + 300, 0))
    sh.add(diag_serif(m, 0, thin, 0, m.csl * 0.9, m.csl * 0.6, cap=True, bottom=True))
    sh.add(diag_serif(m, wid - thick, wid, 0, m.csl * 0.6, m.csl, cap=True, bottom=True))
    return sh, m.csb - m.csl, m.csb - m.csl


# ---- punctuation ---------------------------------------------------------------------------------------------

def period(m: Master):
    dw, dh = dot_size(m)
    return Shape().add(gem(dw / 2, -m.os, dw, dh)), 60, 60


def comma(m: Master):
    dw, dh = dot_size(m)
    sh = Shape().add(gem(dw / 2, -m.os, dw, dh))
    sh.add(poly([(dw * 0.2, dh * 0.3), (dw * 0.86, dh * 0.5), (dw * 0.18, -165), (dw * 0.02, -158)]))
    return sh, 60, 60


def colon(m: Master):
    dw, dh = dot_size(m)
    return Shape().add(gem(dw / 2, -m.os, dw, dh)).add(gem(dw / 2, XH - dh, dw, dh)), 70, 70


def hyphen(m: Master):
    return Shape().add(rect(0, XH * 0.45, 230, XH * 0.45 + m.hair * 1.5)), 40, 40


def quoteright(m: Master):
    sh, a_, b_ = comma(m)
    return Shape().add(sh.path().transform(1, 0, 0, 1, 0, CAP - 120)), a_, b_


MORE = {
    "h": (h, 0x68), "m": (m_, 0x6D), "u": (u, 0x75), "r": (r, 0x72), "i": (i, 0x69), "j": (j, 0x6A),
    "l": (l, 0x6C), "t": (t, 0x74), "f": (f, 0x66), "d": (d, 0x64), "b": (b, 0x62), "p": (p, 0x70),
    "q": (q, 0x71), "c": (c, 0x63), "k": (k, 0x6B), "w": (w, 0x77), "y": (y, 0x79), "x": (x, 0x78),
    "z": (z, 0x7A), "I": (I, 0x49), "L": (L, 0x4C), "E": (E, 0x45), "T": (T, 0x54), "N": (N_, 0x4E),
    "V": (V, 0x56), "A": (A, 0x41), "period": (period, 0x2E), "comma": (comma, 0x2C), "colon": (colon, 0x3A),
    "hyphen": (hyphen, 0x2D), "quoteright": (quoteright, 0x2019),
}
