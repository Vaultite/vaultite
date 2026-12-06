"""Raster-only observation of Anthropic's live typography. Never reads font bytes/outlines."""
from pathlib import Path
import json
from playwright.sync_api import sync_playwright
HERE=Path(__file__).resolve().parent.parent
OUT=HERE/'specimens/astra/reference'
P='A notebook is only as good as the trust you have in it. In Vaultite every note is a plain file in a folder you own, so the words outlive the app that wrote them.'
def main():
 OUT.mkdir(parents=True,exist_ok=True)
 with sync_playwright() as p:
  b=p.chromium.launch(headless=True,channel='chrome',args=['--disable-gpu'])
  page=b.new_page(viewport={'width':800,'height':950},device_scale_factor=2)
  page.goto('https://www.anthropic.com',wait_until='domcontentloaded')
  page.evaluate('document.fonts.ready')
  page.wait_for_timeout(2500) # Let the site's entrance transition finish before the reference capture.
  page.screenshot(path=str(OUT/'anthropic-live.png'))
  families=page.locator('h1,button').evaluate_all('(es)=>es.slice(0,8).map(e=>({text:e.innerText.slice(0,80),family:getComputedStyle(e).fontFamily}))')
  page.evaluate('''(p)=>{const d=document.createElement('div');d.id='astra-reference';d.style='position:absolute;z-index:2147483647;left:0;top:0;width:720px;background:#f7f5f0;color:#1c1d20;padding:0;';d.innerHTML=`<div style="font:11px/1.3 anthropicSans,sans-serif;color:#72767e;margin:16px 0 0">Anthropic Serif · live site rendering · 58 px / 16 px</div><div style="font:400 58px/1.12 anthropicSerif,serif;letter-spacing:-.01em">Own your notes.</div><div style="font:400 16px/1.55 anthropicSerif,serif;margin-top:12px">${p}</div><div style="font:11px/1.3 anthropicSans,sans-serif;color:#72767e;margin:16px 0 3px">Anthropic Sans · live site rendering · 16 px</div><div style="font:400 16px/1.55 anthropicSans,sans-serif">${p}</div>`;document.body.append(d)}''',P)
  page.evaluate("async()=>{await document.fonts.load('400 58px anthropicSerif');await document.fonts.load('400 16px anthropicSans');await document.fonts.ready}")
  fonts=page.evaluate("Array.from(document.fonts).filter(f=>/anthropic/i.test(f.family)).map(f=>({family:f.family,status:f.status,weight:f.weight}))")
  assert any(f['status']=='loaded' and f['family']=='anthropicSerif' for f in fonts),fonts
  page.locator('#astra-reference').screenshot(path=str(OUT/'anthropic-type.png'))
  (OUT/'observation.json').write_text(json.dumps({'url':page.url,'date':'2026-12-05','method':'Live browser render only. No proprietary font files saved, parsed, traced, or used as inputs.','observed':families,'font_status':fonts,'claude_ai':'Verification screen in isolated headless session; no reply-font claim.'},indent=2)+'\n')
  b.close()
if __name__=='__main__':main()
