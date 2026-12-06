"""Drawing primitives for Vaultite's type: skeleton strokes with widths, rings, serifs.

Every glyph is built from a few parts, then unioned into clean outlines with skia-pathops:
- stroke(): a centreline through nodes placed at extremes (as a type designer places them), each with a width;
  the two rails are drawn as curves with the same tension, so contrast comes from the widths at the nodes.
- ring(): an outer and an inner superellipse (bowls: o, O, 0, the a's and g's bowls).
- polygons for serifs, bars and stems.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

import pathops


def _dir(deg: float) -> tuple[float, float]:
    r = math.radians(deg)
    return math.cos(r), math.sin(r)


@dataclass
class N:
    """A skeleton node: position, tangent direction (degrees), width; k sets the curve tension at it."""

    x: float
    y: float
    a: float
    w: float
    k: float = 0.56
    cut: float | None = None  # terminal: the direction (degrees) of the cutting line, instead of square
    off: float = 0.0  # moves the centreline sideways (towards the left rail) at this node
    line: bool = False  # the segment leaving this node is straight


@dataclass
class Shape:
    """A glyph under construction: filled paths added, holes cut, then flattened to one clean path."""

    ops: list[tuple[pathops.PathOp, pathops.Path]] = field(default_factory=list)

    def add(self, p: pathops.Path) -> "Shape":
        self.ops.append((pathops.PathOp.UNION, p))
        return self

    def cut(self, p: pathops.Path) -> "Shape":
        """Cuts what was added so far; parts added later are untouched."""
        self.ops.append((pathops.PathOp.DIFFERENCE, p))
        return self

    def path(self) -> pathops.Path:
        out = pathops.Path()
        for op, p in self.ops:
            out = pathops.op(out, p, op)
        out.simplify(fix_winding=True, keep_starting_points=False)
        return out


def poly(pts: list[tuple[float, float]]) -> pathops.Path:
    p = pathops.Path()
    p.moveTo(*pts[0])
    for q in pts[1:]:
        p.lineTo(*q)
    p.close()
    p.simplify(fix_winding=True)
    return p


def rect(x0: float, y0: float, x1: float, y1: float) -> pathops.Path:
    return poly([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])


def _quarter(p: pathops.Path, a, ta, b, tb, k: float) -> None:
    """A cubic from a (tangent ta) to b (tangent tb), handles k times the chord projected on each tangent."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    ha = k * abs(dx * ta[0] + dy * ta[1])
    hb = k * abs(dx * tb[0] + dy * tb[1])
    p.cubicTo(a[0] + ta[0] * ha, a[1] + ta[1] * ha, b[0] - tb[0] * hb, b[1] - tb[1] * hb, b[0], b[1])


def _rail(nodes: list[N], side: float) -> list[tuple[tuple[float, float], tuple[float, float], N]]:
    out = []
    for n in nodes:
        t = _dir(n.a)
        nx, ny = -t[1], t[0]
        cx, cy = n.x + nx * n.off, n.y + ny * n.off
        h = n.w / 2
        if n.cut is None:
            q = (cx + side * nx * h, cy + side * ny * h)
        else:
            # where the rail (parallel to the tangent, h from the centre) meets the cutting line through the node
            c = _dir(n.cut)
            ox, oy = cx + side * nx * h, cy + side * ny * h
            det = t[0] * (-c[1]) - t[1] * (-c[0])
            s = ((n.x - ox) * (-c[1]) - (n.y - oy) * (-c[0])) / det if abs(det) > 1e-9 else 0.0
            q = (ox + t[0] * s, oy + t[1] * s)
        out.append((q, t, n))
    return out


def stroke(nodes: list[N]) -> pathops.Path:
    """An open stroke: left rail forward, end cap, right rail back, start cap."""
    left = _rail(nodes, 1)
    right = _rail(nodes, -1)
    p = pathops.Path()
    p.moveTo(*left[0][0])
    for (a, ta, na), (b, tb, _) in zip(left, left[1:]):
        if na.line:
            p.lineTo(*b)
        else:
            _quarter(p, a, ta, b, tb, na.k)
    p.lineTo(*right[-1][0])
    rr = list(reversed(right))
    for (a, ta, _), (b, tb, nb) in zip(rr, rr[1:]):
        if nb.line:
            p.lineTo(*b)
        else:
            _quarter(p, a, (-ta[0], -ta[1]), b, (-tb[0], -tb[1]), nb.k)
    p.close()
    p.simplify(fix_winding=True)
    return p


def superellipse(cx: float, cy: float, rx: float, ry: float, k: float | tuple[float, float, float, float] = 0.58,
                 top_dx: float = 0, bot_dx: float = 0, right_dy: float = 0, left_dy: float = 0) -> pathops.Path:
    """An oval with nodes at its four extremes. k is one tension or four (top-right, top-left, bottom-left,
    bottom-right); top_dx/bot_dx slide the top and bottom extremes, right_dy/left_dy the side ones (stress axis)."""
    kq = k if isinstance(k, tuple) else (k, k, k, k)
    r = (cx + rx, cy + right_dy)
    t = (cx + top_dx, cy + ry)
    l = (cx - rx, cy + left_dy)
    b = (cx + bot_dx, cy - ry)
    p = pathops.Path()
    p.moveTo(*r)
    _quarter(p, r, (0, 1), t, (-1, 0), kq[0])
    _quarter(p, t, (-1, 0), l, (0, -1), kq[1])
    _quarter(p, l, (0, -1), b, (1, 0), kq[2])
    _quarter(p, b, (1, 0), r, (0, 1), kq[3])
    p.close()
    p.simplify(fix_winding=True)
    return p


def ring(outer: pathops.Path, inner: pathops.Path) -> pathops.Path:
    return pathops.op(outer, inner, pathops.PathOp.DIFFERENCE)


def transform(p: pathops.Path, sx: float = 1, sy: float = 1, dx: float = 0, dy: float = 0) -> pathops.Path:
    return p.transform(sx, 0, 0, sy, dx, dy)


def bounds(p: pathops.Path) -> tuple[float, float, float, float]:
    return p.bounds
