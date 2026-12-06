"""Raster-only captures of the two display references, rendered by their own live sites.

Anthropic Serif (anthropic.com) and Tiempos Headline 300 (appliedcompute.com) are proprietary: this
script only injects the specimen text into each live page and screenshots it. It never saves, reads,
parses or traces a font file. One headless browser, muted, no profile.
"""
from pathlib import Path
import json
from playwright.sync_api import sync_playwright
from display_spec import ROWS, row_html, CSS, BG

HERE = Path(__file__).resolve().parent.parent
OUT = HERE / 'specimens/display/reference'
SITES = [
    ('anthropic', 'https://www.anthropic.com', 'anthropicSerif', 400, 'Anthropic Serif'),
    ('tiempos', 'https://appliedcompute.com', 'tiemposHeadline', 300, 'Tiempos Headline 300'),
]
MEASURE = '''([fam,w])=>{const c=document.createElement('canvas').getContext('2d');c.font=`${w} 1000px ${fam}`;
const m=s=>c.measureText(s);return {xHeight:m('x').actualBoundingBoxAscent/1000,capHeight:m('H').actualBoundingBoxAscent/1000,
ascender:m('d').actualBoundingBoxAscent/1000,descender:m('p').actualBoundingBoxDescent/1000,
widthOwn:m('Own your notes.').width/1000,widthAgate:m('agate gathering').width/1000,widthN:m('n').width/1000,widthO:m('o').width/1000,
letters:Object.fromEntries([...'nohaemucdpgsHODNRE'].map(ch=>[ch,Math.round(m(ch).width)]))}}'''


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    report = []
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, channel='chrome', args=['--disable-gpu', '--mute-audio'])
        for key, url, fam, weight, label in SITES:
            page = b.new_page(viewport={'width': 1000, 'height': 900}, device_scale_factor=2)
            page.goto(url, wait_until='domcontentloaded', timeout=60000)
            page.wait_for_timeout(3000)
            page.evaluate(f"async()=>{{await document.fonts.load('{weight} 76px {fam}');await document.fonts.ready}}")
            html = ''.join(row_html(i, fam, weight) for i in range(len(ROWS)))
            page.evaluate('''([css,html])=>{const s=document.createElement('style');s.textContent=css;document.head.append(s);
document.body.innerHTML='';const d=document.createElement('div');d.id='vd';d.innerHTML=html;document.body.append(d);window.scrollTo(0,0)}''', [CSS, html])
            page.evaluate('document.fonts.ready')
            status = page.evaluate(f"Array.from(document.fonts).filter(f=>f.family==='{fam}').map(f=>[f.weight,f.status])")
            assert any(s == 'loaded' for _, s in status), (key, status)
            used = page.evaluate("getComputedStyle(document.querySelector('#vd .row')).fontFamily")
            for i in range(len(ROWS)):
                page.locator(f'#row{i}').screenshot(path=str(OUT / f'{key}-{i}.png'))
            report.append({'key': key, 'label': label, 'url': page.url, 'family': fam, 'weight': weight,
                           'fontStatus': status, 'computedFamily': used,
                           'metrics': page.evaluate(MEASURE, [fam, weight])})
            page.close()
        b.close()
    (OUT / 'observation.json').write_text(json.dumps({
        'date': '2026-12-06 (round 5 recapture)', 'background': BG,
        'method': 'Live browser render only: specimen text injected into each site, screenshotted. No proprietary font file saved, parsed, traced or used as a build input. Metrics come from the browser canvas (measureText), not the font files.',
        'references': report}, indent=2) + '\n')
    print(json.dumps(report, indent=1))


if __name__ == '__main__':
    main()
