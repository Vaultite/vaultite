"""Vaultite Sans: the same skeleton as the Serif, near-monolinear, wide rounds beside narrow straights.

Its terminals take the family's Vaultite cut instead of the serif's wedges.
"""
from __future__ import annotations

from masters import CAP, CUT, DESC, XH, Master
from pen import N, Shape, rect, stroke
from serif import a_bowl, bowl


def n(m: Master):
    s = m.stem
    rl = s + m.ncount
    rr = rl + s
    sh = Shape()
    sh.add(rect(0, 0, s, XH))
    sh.add(rect(rl, 0, rr, XH * 0.52))
    sh.add(stroke([
        N(s * 0.5, XH * 0.66, 64, m.hair * 0.8, k=0.5),
        N((s + rl) / 2 + m.ncount * 0.06, XH + m.os - m.hair * 0.5, 0, m.hair, k=0.62),
        N(rl + s / 2, XH * 0.5, -90, s),
    ]))
    return sh, m.sb, m.sb


def o(m: Master):
    w = m.owide
    sh = Shape().add(bowl(w / 2, XH / 2, w / 2, XH / 2 + m.os, m.stem * m.rnd, m.hair, m.hair, 0, 0.57, 0.6))
    return sh, m.sbo, m.sbo


def H(m: Master):
    s = m.cstem
    rl = s + m.hcount
    sh = Shape().add(rect(0, 0, s, CAP)).add(rect(rl, 0, rl + s, CAP))
    sh.add(rect(s - 1, CAP * 0.5 - m.chair / 2 + 6, rl + 1, CAP * 0.5 + m.chair / 2 + 6))
    return sh, m.csb, m.csb


def O(m: Master):
    w = m.Owide
    sh = Shape().add(bowl(w / 2, CAP / 2, w / 2, CAP / 2 + m.osc, m.cstem * m.rnd, m.chair, m.chair, 0, 0.57, 0.6))
    return sh, m.csbo, m.csbo


def a(m: Master):
    s = m.stem
    w = m.owide * 0.84
    ra = w - s
    sh = Shape()
    sh.add(rect(ra, 0, w, XH * 0.6))
    sh.add(stroke([
        N(ra + s / 2, XH * 0.6, 90, s, k=0.6),
        N(w * 0.48, XH + m.os - m.hair * 0.5, 180, m.hair, k=0.56),
        N(w * 0.08, XH * 0.78, 235, m.hair * 1.02, cut=235 - 90 - CUT),
    ]))
    sh.add(a_bowl(m, ra, XH * 0.6, s * 0.98, m.hair * 0.92, m.hair))
    return sh, m.sbo + 4, m.sb


def g(m: Master):
    s = m.stem
    w = m.owide * 0.92
    rs = w - s
    sh = Shape()
    sh.add(bowl((rs + s * 0.4) / 2, XH / 2 + 6, (rs + s * 0.4) / 2, XH / 2 + m.os - 6, s * m.rnd, m.hair, m.hair,
                0, 0.57, 0.6))
    sh.add(rect(rs, XH * 0.1, w, XH + m.os * 0.2))
    sh.add(stroke([
        N(rs + s / 2, XH * 0.12, -90, s, k=0.6),
        N(w * 0.5, DESC - m.os + m.hair * 0.5, 180, m.hair, k=0.56),
        N(w * 0.1, DESC * 0.62, 120, m.hair * 1.05, cut=120 + 90 - CUT),
    ]))
    return sh, m.sbo, m.sb


GLYPHS = {"n": (n, 0x6E), "o": (o, 0x6F), "H": (H, 0x48), "O": (O, 0x4F), "a": (a, 0x61), "g": (g, 0x67)}
