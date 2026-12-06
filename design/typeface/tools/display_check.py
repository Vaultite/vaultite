"""Practical checks on Vaultite Display; looking at the specimens remains the real review."""
from pathlib import Path
import hashlib, json, string
from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen

HERE = Path(__file__).resolve().parent.parent
RESERVED = ('Source', 'Anthropic', 'Tiempos', 'Klim')


def main():
    path = HERE / 'fonts/display/VaultiteDisplay-Regular.otf'
    f = TTFont(path, checkChecksums=2); f.ensureDecompiled()
    cmap = f.getBestCmap(); gs = f.getGlyphSet(); name = f['name']
    required = string.ascii_letters + string.digits + string.punctuation + '’‘“”–—…€·'
    missing = [c for c in required if ord(c) not in cmap]
    assert not missing, missing
    for c in required:
        pen = BoundsPen(gs); gs[cmap[ord(c)]].draw(pen)
        assert pen.bounds is not None, c
    family, ps = name.getDebugName(1), name.getDebugName(6)
    assert family == 'Vaultite Display' and ps == 'VaultiteDisplay-Regular', (family, ps)
    assert not any(r in family or r in ps for r in RESERVED)
    assert 'Reserved Font Name' in name.getDebugName(0) and name.getDebugName(13)
    assert 'GPOS' in f and all(w >= 0 for w, _ in f['hmtx'].metrics.values())
    def top(c):
        pen = BoundsPen(gs); gs[cmap[ord(c)]].draw(pen); return round(pen.bounds[3])
    report = {'font': path.name, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'glyphs': len(gs), 'encoded': len(cmap),
              'xHeight': top('x'), 'capHeight': top('H'), 'ascender': top('l'), 'os2xHeight': f['OS/2'].sxHeight}
    (HERE / 'fonts/display/validation.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report, indent=1))


if __name__ == '__main__':
    main()
