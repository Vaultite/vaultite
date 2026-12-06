"""Vaultite Display beside Vaultite Text Light and the two live references, row by row.

Renders the shared specimen (display_spec.py) in our fonts in one headless browser, then stacks each
size's rows with the committed reference captures (display_reference.py) into one PNG per size.
Also measures each row's ink: its colour (mean darkness inside the ink's box) and width.
"""
from pathlib import Path
import argparse, json, shutil
from PIL import Image, ImageDraw, ImageFont, ImageOps
from playwright.sync_api import sync_playwright
from display_spec import ROWS, row_html, CSS, BG
from display_reference import MEASURE

HERE = Path(__file__).resolve().parent.parent
REF = HERE / 'specimens/display/reference'
OURS = [
    ('display', 'Vaultite Display', HERE / 'fonts/display/VaultiteDisplay-Regular.otf', 'Vaultite Display (this round)'),
    ('text-light', 'Vaultite Text Light', HERE / 'fonts/astra/VaultiteText-Light.otf', 'Vaultite Text Light (before)'),
    ('text-regular', 'Vaultite Text Regular', HERE / 'fonts/astra/VaultiteText-Regular.otf', 'Vaultite Text Regular'),
]
REFS = [('anthropic', 'Anthropic Serif (live, anthropic.com)'), ('tiempos', 'Tiempos Headline 300 (live, appliedcompute.com)')]
SIZES = ['76', '44', '22', '16']


def ink(path):
    im = Image.open(path).convert('L'); bg = im.getpixel((2, 2))
    inv = ImageOps.invert(im).point(lambda v: max(0, v - (255 - bg)))
    box = inv.point(lambda v: 255 if v > 40 else 0).getbbox()
    crop = inv.crop(box); hist = crop.histogram()
    mean = sum(i * n for i, n in enumerate(hist)) / max(1, sum(hist)) / max(1, 255 - (255 - bg))
    return {'colour': round(mean, 4), 'inkWidth': box[2] - box[0], 'inkHeight': box[3] - box[1]}


def label_font(size):
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def stack(paths_labels, out):
    font = label_font(22); ims = [(Image.open(p).convert('RGB'), l) for p, l in paths_labels]
    W = max(i.width for i, _ in ims); H = sum(i.height + 40 for i, _ in ims)
    canvas = Image.new('RGB', (W, H), BG); d = ImageDraw.Draw(canvas); y = 0
    for im, label in ims:
        d.text((48, y + 12), label, fill='#72767e', font=font); y += 40
        canvas.paste(im, (0, y)); y += im.height
    canvas.save(out, optimize=True)


def final(out):
    """The side-by-side for review: ours, Anthropic Serif, Tiempos Headline, grouped by size, at most 1600 px wide."""
    rows = out / 'rows'; font = label_font(24); parts = []
    for i, size in enumerate(['76', '44', '22']):
        group = [(rows / f'display-{i}.png', f'Vaultite Display · {size} px'), (REF / f'anthropic-{i}.png', f'Anthropic Serif · {size} px'), (REF / f'tiempos-{i}.png', f'Tiempos Headline 300 · {size} px')]
        parts += ([(None, None)] if parts else []) + [(Image.open(p).convert('RGB'), l) for p, l in group]
    W = max(im.width for im, _ in parts if im); H = sum(im.height + 44 if im else 36 for im, _ in parts)
    canvas = Image.new('RGB', (W, H), BG); d = ImageDraw.Draw(canvas); y = 0
    for im, label in parts:
        if im is None:
            d.line((48, y + 18, W - 48, y + 18), fill='#dedbd3', width=2); y += 36; continue
        d.text((48, y + 14), label, fill='#72767e', font=font); y += 44
        canvas.paste(im, (0, y)); y += im.height
    if W > 1600:
        canvas = canvas.resize((1600, round(H * 1600 / W)), Image.LANCZOS)
    canvas.save(out / 'final.png', optimize=True)


def native16(out, faces):
    """16 px at 1x, no resampling: does the display cut still read at text size, beside Vaultite Text?"""
    p = ROWS[3][2]
    body = ''.join(f'<div class=cap>{label} · 16 px · 1x</div><div style="font:400 16px/1.55 \'{fam}\'">{p}</div>' for key, fam, _, label in OURS)
    body += '<div class=cap>Vaultite Display · 18 px · 1x</div><div style="font:400 18px/1.5 \'Vaultite Display\'">' + p + '</div>'
    html = out / 'native.html'
    html.write_text(f'<!doctype html><meta charset=utf-8><style>{faces}body{{margin:20px 28px;background:{BG};color:#1c1d20}}.cap{{font:12px/1.3 sans-serif;color:#72767e;margin:18px 0 4px}}</style>{body}')
    with sync_playwright() as pw:
        b = pw.chromium.launch(headless=True, channel='chrome', args=['--disable-gpu', '--mute-audio'])
        page = b.new_page(viewport={'width': 640, 'height': 300}, device_scale_factor=1)
        page.goto(html.as_uri()); page.evaluate('document.fonts.ready')
        page.screenshot(path=str(out / 'native-16.png'), full_page=True); b.close()
    html.unlink()


def render(out):
    rows = out / 'rows'; rows.mkdir(parents=True, exist_ok=True)
    faces = ''.join(f"@font-face{{font-family:'{fam}';src:url('{p.as_uri()}');font-display:block}}" for _, fam, p, _ in OURS)
    report = {}
    with sync_playwright() as pw:
        b = pw.chromium.launch(headless=True, channel='chrome', args=['--disable-gpu', '--mute-audio'])
        page = b.new_page(viewport={'width': 1000, 'height': 900}, device_scale_factor=2)
        for key, fam, _, _ in OURS:
            html = out / 'specimen.html'
            body = ''.join(row_html(i, f"'{fam}'", 400) for i in range(len(ROWS)))
            html.write_text(f'<!doctype html><meta charset=utf-8><style>{faces}body{{margin:0;background:{BG}}}{CSS}</style><div id=vd>{body}</div>')
            page.goto(html.as_uri()); page.evaluate('document.fonts.ready')
            assert page.evaluate(f"document.fonts.check(\"400 76px '{fam}'\")"), fam
            for i in range(len(ROWS)):
                page.locator(f'#row{i}').screenshot(path=str(rows / f'{key}-{i}.png'))
            report[key] = {'metrics': page.evaluate(MEASURE, [f"'{fam}'", 400])}
            html.unlink()
        b.close()
    return report


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--round', required=True); ap.add_argument('--final', action='store_true'); a = ap.parse_args()
    out = HERE / 'specimens/display' / a.round; out.mkdir(parents=True, exist_ok=True)
    report = render(out)
    refs = json.loads((REF / 'observation.json').read_text())['references']
    for r in refs:
        report[r['key']] = {'metrics': r['metrics']}
    rows = out / 'rows'
    for i, size in enumerate(SIZES):
        entries = [(rows / f'{k}-{i}.png', l) for k, _, _, l in OURS if k != 'text-regular' or size in ('22', '16')]
        entries += [(REF / f'{k}-{i}.png', l) for k, l in REFS]
        stack(entries, out / f'compare-{size}.png')
        for p, _ in entries:
            key = p.stem.rsplit('-', 1)[0]
            report[key].setdefault('ink', {})[size] = ink(p)
    (out / 'metrics.json').write_text(json.dumps(report, indent=2) + '\n')
    shutil.copy2(HERE / 'fonts/display/VaultiteDisplay-Regular.otf', out / 'VaultiteDisplay-Regular.otf')
    if a.final:
        final(out)
        native16(out, ''.join(f"@font-face{{font-family:'{fam}';src:url('{p.as_uri()}');font-display:block}}" for _, fam, p, _ in OURS))
    shutil.rmtree(rows)
    for k, v in report.items():
        print(k, {s: (v['ink'][s]['colour'], v['ink'][s]['inkWidth']) for s in v.get('ink', {})}, {m: round(x, 3) for m, x in v['metrics'].items() if m != 'letters'})


if __name__ == '__main__':
    main()
