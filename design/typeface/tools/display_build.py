"""Vaultite Display: the display cut of Vaultite Text, from the same vendored Source Serif 4.

Darker colour, a taller x-height, shorter and sharper serifs, tighter spacing, and Vaultite Text's
redrawn a, t, g ear and e exit. Each round's settings are kept in ROUNDS so any round rebuilds.
Font drawing code and generated fonts: SIL OFL 1.1; see ../OFL-VaultiteText.txt.
"""
from pathlib import Path
import argparse, hashlib, json
import pathops
import ufoLib2
from ufo2ft import compileOTF
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.recordingPen import DecomposingRecordingPen, RecordingPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.qu2cuPen import Qu2CuPen
from fontTools.pens.transformPen import TransformPen
from astra_build import BASE, CHARS, HERE, kerns, custom_a, custom_t

# serif: how much of a serif's reach past its stem is kept. tip: how much of its tip's height is kept.
# flag: the same for lowercase head flags. xh/cap/asc/desc: final heights. tight: units off each side.
ROUNDS = {
    1: dict(wght=460, opsz=36, sx=0.98, cap=700, xh=525, asc=790, desc=-235, serif=0.72, tip=0.8, flag=0.8, tight=8, kern_keep=0.5),
    2: dict(wght=470, opsz=28, sx=1.02, cap=700, xh=530, asc=790, desc=-235, serif=0.72, tip=0.8, flag=0.8, tight=5, kern_keep=0.5, dot=0.6),
    3: dict(wght=455, opsz=32, sx=1.04, cap=700, xh=530, asc=790, desc=-235, serif=0.62, tip=0.68, flag=0.72, tight=10, kern_keep=0.4, dot=0.4, space=0.88),
    4: dict(wght=455, opsz=32, sx=1.04, cap=700, xh=530, asc=790, desc=-235, serif=0.62, tip=0.68, flag=0.72, tight=10, tight_caps=5, tight_diag=5, tight_figs=6, kern_keep=0.4, dot=0.4, space=0.88),
}
# Round 5: wider set, closer to Anthropic Serif. Units added inside each letter's counters (final units),
# so stems and serifs keep their weight while the round letters broaden.
WIDE = {'n': 55, 'h': 50, 'm': 64, 'u': 45, 'o': 22, 'a': 30, 'e': 14, 'c': 16, 'b': 38, 'd': 38, 'p': 42, 'q': 38, 'g': 34,
        'H': 78, 'N': 82, 'U': 70, 'O': 76, 'Q': 70, 'D': 78, 'C': 56, 'G': 64, 'B': 46, 'R': 60, 'P': 46, 'E': 40, 'F': 36, 'L': 30, 'K': 30, 'M': 60}
ROUNDS[5] = dict(ROUNDS[4], sx=1.07, wide=WIDE, wide_scale=1.0)
# Round 6: letters without a counter to open (diagonals, s, r, t, z) widen by scale, so they keep pace with n and o.
HSCALE = {'v': 1.08, 'w': 1.08, 'y': 1.07, 'x': 1.06, 'k': 1.04, 's': 1.05, 'z': 1.05, 'r': 1.04, 't': 1.03, 'f': 1.02,
          'A': 1.06, 'V': 1.06, 'W': 1.05, 'Y': 1.06, 'X': 1.06, 'T': 1.06, 'S': 1.06, 'Z': 1.06, 'I': 1.02, 'J': 1.03}
ROUNDS[6] = dict(ROUNDS[4], wght=465, sx=1.07, wide=WIDE, wide_scale=1.0, hscale=HSCALE)
# Round 7: word space back to Anthropic-like closeness after the wider set; a rounder O and Q.
ROUNDS[7] = dict(ROUNDS[6], space=0.8, wide=dict(WIDE, O=100, Q=94))
DIAGONALS = set('vwxyAVWXY')
LOWER_FLAGS = set('bdhijklmnpqru')


def instance(wght, opsz):
    f = TTFont(BASE)
    opt = subset.Options(); opt.layout_features = ['kern']; opt.name_IDs = ['*']; opt.name_legacy = True
    sub = subset.Subsetter(options=opt); sub.populate(unicodes=CHARS); sub.subset(f)
    return instantiateVariableFont(f, {'wght': wght, 'opsz': opsz}, inplace=True)


def contours(rec):
    out, cur = [], []
    for op, args in rec.value:
        cur.append([op, [tuple(p) if p is not None else None for p in args]])
        if op in ('closePath', 'endPath'):
            out.append(cur); cur = []
    return out


def bbox(c):
    pts = [p for _, a in c for p in a if p]
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


def to_path(cs):
    p = pathops.Path(); pen = p.getPen()
    for c in cs:
        for op, a in c:
            getattr(pen, op)(*a)
    return p


def glyph_bounds(gs, name):
    bp = BoundsPen(gs); gs[name].draw(bp); return bp.bounds


def map_points(cs, fn, only=None):
    for i, c in enumerate(cs):
        if only is not None and i not in only:
            continue
        for seg in c:
            seg[1] = [fn(*p) if p is not None else None for p in seg[1]]


def stem_span(others, x0, x1, y0, y1):
    """Ink of the rest of the glyph inside a thin probe band: the stem a serif hangs from."""
    if not others:
        return None
    band = pathops.Path(); band.moveTo(x0, y0); band.lineTo(x1, y0); band.lineTo(x1, y1); band.lineTo(x0, y1); band.close()
    hit = pathops.op(to_path(others), band, pathops.PathOp.INTERSECTION)
    b = hit.bounds
    return None if b == (0, 0, 0, 0) or b[2] - b[0] < 8 else (b[0], b[2])


def shorten_serifs(char, cs, zones, r, log):
    tops = [zones['xh'], zones['cap'], zones['asc']]
    for i, c in enumerate(cs):
        x0, y0, x1, y1 = bbox(c)
        if y1 - y0 > 62 or x1 - x0 < 90:
            continue
        foot = abs(y0) < 2 or abs(y0 - zones['desc']) < 3
        head = any(abs(y1 - t) < 3 for t in tops) and not (char in 'tf' and y0 > 300)
        if not (foot or head):
            continue
        others = [o for j, o in enumerate(cs) if j != i]
        span = stem_span(others, x0 - 4, x1 + 4, y1 + 18, y1 + 30) if foot else stem_span(others, x0 - 4, x1 + 4, y0 - 30, y0 - 18)
        if not span:
            continue
        L, R = span; base = y0 if foot else y1
        def fn(x, y, L=L, R=R, base=base):
            if x < L:
                x = L - (L - x) * r['serif']; y = base + (y - base) * r['tip']
            elif x > R:
                x = R + (x - R) * r['serif']; y = base + (y - base) * r['tip']
            return x, y
        map_points(cs, fn, {i})
        log.append(f"{char}:{'foot' if foot else 'head'}")


def ink_intervals(cs, y):
    band = pathops.Path(); band.moveTo(-500, y); band.lineTo(2000, y); band.lineTo(2000, y + 2); band.lineTo(-500, y + 2); band.close()
    hit = pathops.op(to_path(cs), band, pathops.PathOp.INTERSECTION)
    spans = sorted((c.bounds[0], c.bounds[2]) for c in hit.contours)
    merged = []
    for a, b in spans:
        if merged and a <= merged[-1][1] + 1:
            merged[-1] = (merged[-1][0], max(merged[-1][1], b))
        else:
            merged.append((a, b))
    return merged


def widen(char, cs, zones, r):
    """Open a letter's counters: a piecewise x map, linear inside each counter, so stems are only moved."""
    extra = r.get('wide', {}).get(char, 0) * r.get('wide_scale', 1) / r['sx']
    if not extra:
        return
    y = 0.42 * (zones['xh'] if char.islower() else zones['cap'])
    spans = ink_intervals(cs, y)
    gaps = [(a[1] + 6, b[0] - 6) for a, b in zip(spans, spans[1:]) if b[0] - a[1] > 40]
    if not gaps and spans:
        x1 = max(bbox(c)[2] for c in cs); a = spans[0][1] + 6
        gaps = [(a, a + 0.6 * (x1 - a))]
    total = sum(b - a for a, b in gaps)
    if total <= 0:
        return
    marks = [(a, b, extra * (b - a) / total) for a, b in gaps]
    def fn(x, y):
        dx = 0
        for a, b, e in marks:
            if x >= b:
                dx += e
            elif x > a:
                dx += e * (x - a) / (b - a)
        return x + dx, y
    map_points(cs, fn)


def shorten_flags(char, cs, r):
    if char not in LOWER_FLAGS:
        return
    for c in cs:
        _, _, _, T = bbox(c)
        band = [p[0] for op, a in c if op in ('lineTo', 'moveTo', 'qCurveTo', 'curveTo') for p in a[-1:] if p and T - 250 < p[1] < T - 130]
        if T < 440 or not band:
            continue
        L = min(band)
        for seg in c:
            if seg[0] in ('lineTo', 'moveTo'):
                x, y = seg[1][-1]
                if y > T - 110 and 12 < L - x < 110:
                    seg[1][-1] = (L - (L - x) * r['flag'], y)


def affine(rec, src, dst):
    """Map a contour drawn on Vaultite Text's base instance onto this instance's proportions."""
    kx = (dst[2] - dst[0]) / (src[2] - src[0]); ky = (dst[3] - dst[1]) / (src[3] - src[1])
    out = RecordingPen(); rec.replay(TransformPen(out, (kx, 0, 0, ky, dst[0] - src[0] * kx, dst[1] - src[1] * ky)))
    return out, kx, ky


def vaultite_letters(char, rec, text_gs, text_cmap, gs, cmap, stem, hair, edits):
    """Vaultite Text's signature letters, carried over at this cut's stem and hairline."""
    tb = glyph_bounds(text_gs, text_cmap[ord(char)]); ib = glyph_bounds(gs, cmap[ord(char)])
    if char in 'at':
        kx = (ib[2] - ib[0]) / (tb[2] - tb[0]); ky = (ib[3] - ib[1]) / (tb[3] - tb[1])
        draw = custom_a if char == 'a' else custom_t
        p = draw(stem / kx, hair / ky, 2)
        raw = RecordingPen(); p.draw(raw)
        pb = BoundsPen(None); raw.replay(pb)
        out, _, _ = affine(raw, pb.bounds, (ib[0], ib[1], ib[0] + (pb.bounds[2] - pb.bounds[0]) * kx, ib[1] + (pb.bounds[3] - pb.bounds[1]) * ky))
        edits[char] = 'Vaultite Text contour at the display stem'
        return out
    if char == 'g':
        cs = contours(rec)
        tcs = contours(_rec(text_gs, text_cmap[ord('g')]))
        ear = pathops.Path(); ear.moveTo(358, 447); ear.cubicTo(398, 481, 448, 494, 487, 485)
        ear.lineTo(489, 449); ear.cubicTo(451, 458, 413, 447, 383, 423); ear.close()
        raw = RecordingPen(); ear.draw(raw)
        new, _, _ = affine(raw, bbox(tcs[-1]), bbox(cs[-1]))
        out = RecordingPen()
        for c in cs[:-1]:
            for op, a in c:
                getattr(out, op)(*a)
        new.replay(out); edits['g'] = 'Vaultite Text ear'
        return out
    if char == 'e':
        x0, _, x1, _ = ib; cut = x0 + 0.73 * (x1 - x0); lift = 17 * (ib[3] - ib[1]) / (tb[3] - tb[1])
        def lifted(p):
            return (p[0], p[1] + lift) if p is not None and p[0] > cut and 25 < p[1] < 140 else p
        out = RecordingPen()
        for op, args in rec.value:
            getattr(out, op)(*[lifted(p) for p in args])
        edits['e'] = 'Vaultite Text raised exit'
        return out
    return rec


def _rec(gs, name):
    r = DecomposingRecordingPen(gs); gs[name].draw(r); return r


def measure(gs, cmap):
    def cs(ch):
        return contours(_rec(gs, cmap[ord(ch)]))
    o = sorted(cs('o'), key=lambda c: bbox(c)[3])
    l_stem = [c for c in cs('l') if bbox(c)[3] - bbox(c)[1] > 300][0]
    xb = glyph_bounds(gs, cmap[ord('x')]); hb = glyph_bounds(gs, cmap[ord('H')])
    lb = glyph_bounds(gs, cmap[ord('l')]); pb = glyph_bounds(gs, cmap[ord('p')])
    stem = stem_span(l_stem and [l_stem], lb[0] - 5, lb[2] + 5, 300, 310)
    return {'xh': xb[3], 'cap': hb[3], 'asc': lb[3], 'desc': pb[1], 'stem': stem[1] - stem[0], 'hair': bbox(o[1])[3] - bbox(o[0])[3]}


def build(rnd, out):
    r = ROUNDS[rnd]
    f = instance(r['wght'], r['opsz']); gs = f.getGlyphSet(); cmap = f.getBestCmap()
    text = instance(410, 16); text_gs = text.getGlyphSet(); text_cmap = text.getBestCmap()
    reverse = {n: chr(u) for u, n in cmap.items()}
    z = measure(gs, cmap)
    sy = r['cap'] / z['cap']; xh1 = z['xh'] * sy; asc1 = z['asc'] * sy; desc1 = z['desc'] * sy
    kx = r['xh'] / xh1; ka = (r['asc'] - r['xh']) / (asc1 - xh1); kd = r['desc'] / desc1

    def ymap(y, lower):
        y *= sy
        if not lower:
            return y
        if y < 0:
            return y * kd
        if y <= xh1:
            return y * kx
        return r['xh'] + (y - xh1) * ka

    uf = ufoLib2.Font(); info = uf.info
    info.familyName = 'Vaultite Display'; info.styleName = 'Regular'; info.unitsPerEm = 1000
    info.versionMajor = 0; info.versionMinor = 300 + rnd
    info.ascender = r['asc']; info.descender = r['desc']; info.xHeight = r['xh']; info.capHeight = r['cap']
    info.openTypeOS2WeightClass = 400; info.openTypeOS2Selection = [7]
    for attr, value in [('openTypeHheaAscender', 1000), ('openTypeHheaDescender', -300), ('openTypeHheaLineGap', 0), ('openTypeOS2TypoAscender', 1000), ('openTypeOS2TypoDescender', -300), ('openTypeOS2TypoLineGap', 0), ('openTypeOS2WinAscent', 1050), ('openTypeOS2WinDescent', 320)]:
        setattr(info, attr, value)
    info.postscriptFontName = 'VaultiteDisplay-Regular'
    info.postscriptUnderlinePosition = -110; info.postscriptUnderlineThickness = 50
    info.copyright = f['name'].getDebugName(0) + ' Modifications copyright 2026 Vaultite authors.'
    info.openTypeNameLicense = f['name'].getDebugName(13); info.openTypeNameLicenseURL = 'https://openfontlicense.org'
    info.openTypeNameDescription = 'Vaultite Display, the display cut of Vaultite Text; an OFL derivative of Source Serif 4. Unhinted Latin proof cut.'
    edits, serif_log, shift = {}, [], {}
    for name in f.getGlyphOrder():
        char = reverse.get(name, '')
        rec = _rec(gs, name)
        if char in 'agte' and char:
            rec = vaultite_letters(char, rec, text_gs, text_cmap, gs, cmap, z['stem'], z['hair'], edits)
        cs = contours(rec)
        shorten_serifs(char, cs, z, r, serif_log)
        shorten_flags(char, cs, r)
        widen(char, cs, z, r)
        k = r.get('hscale', {}).get(char)
        if k:
            gx0 = min(bbox(c)[0] for c in cs)
            map_points(cs, lambda x, y: (gx0 + (x - gx0) * k, y))
        lower = char.islower()
        map_points(cs, lambda x, y: (x * r['sx'], ymap(y, lower)))
        pen_rec = RecordingPen()
        for c in cs:
            for op, a in c:
                getattr(pen_rec, op)(*a)
        old = glyph_bounds(gs, name); adv = gs[name].width
        gl = uf.newGlyph(name); gl.unicodes = [u for u, n in cmap.items() if n == name]
        if old is None:
            gl.width = round(adv * r['sx'] * (r.get('space', 0.94) if char == ' ' else 1)); shift[name] = (0, 0); continue
        nb = BoundsPen(None); pen_rec.replay(nb); nx0, _, nx1, _ = nb.bounds
        t = r.get('tight_diag', r['tight']) if char in DIAGONALS else r.get('tight_caps', r['tight']) if char.isupper() else r.get('tight_figs', r['tight']) if char.isdigit() else r['tight']
        lsb = old[0] * r['sx'] - t; rsb = (adv - old[2]) * r['sx'] - t
        if char == 'f' and 'tight_caps' in r:
            rsb += 6
        if char in 'at':
            lsb, rsb = lsb + 2, rsb + 4
        if char == '\u00b7' and 'dot' in r:
            lsb, rsb = lsb * r['dot'], rsb * r['dot']
        dx = lsb - nx0
        pen_rec.replay(Qu2CuPen(TransformPen(gl.getPen(), (1, 0, 0, 1, dx, 0)), max_err=0.5, all_cubic=True))
        gl.width = max(0, round(lsb + (nx1 - nx0) + rsb))
        shift[name] = (old[0] * r['sx'] - lsb, (adv - old[2]) * r['sx'] - rsb)
    uf.glyphOrder = f.getGlyphOrder()
    for (a, b), v in kerns(f).items():
        if a in uf and b in uf:
            uf.kerning[a, b] = round(v * r['sx'] + (shift[a][1] + shift[b][0]) * r['kern_keep'])
    uf.features.text = 'languagesystem DFLT dflt;\nlanguagesystem latn dflt;\n'
    uf.lib['com.vaultite.display'] = {'round': rnd, 'settings': r, 'measuredBase': z, 'baseSHA256': hashlib.sha256(BASE.read_bytes()).hexdigest(),
                                      'signatureEdits': edits, 'serifsShortened': len(serif_log),
                                      'ancestry': 'Source Serif 4 by Adobe and its contributors; SIL OFL 1.1'}
    src = HERE / 'sources/display/VaultiteDisplay-Regular.ufo'; src.parent.mkdir(parents=True, exist_ok=True); uf.save(src, overwrite=True)
    out.mkdir(parents=True, exist_ok=True)
    otf = compileOTF(uf, removeOverlaps=True, optimizeCFF=1); otf.save(out / 'VaultiteDisplay-Regular.otf')
    report = {'round': rnd, 'glyphs': len(uf), 'encoded': len(cmap), 'kernPairs': len(uf.kerning), 'settings': r, 'measuredBase': {k: round(v, 1) for k, v in z.items()}, 'serifsShortened': len(serif_log), 'signatureEdits': edits}
    (out / 'build.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--round', type=int, choices=sorted(ROUNDS), default=max(ROUNDS)); a = ap.parse_args()
    build(a.round, HERE / 'fonts/display')


if __name__ == '__main__':
    main()
