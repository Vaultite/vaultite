"""Same Stage 1 compositions, proofed with the Astra cuts; one headless browser, no UI."""
import argparse, json, shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
import specimens as S
from shoot import FACES,HERE

def faces():
 entries=[x for x in FACES if not x[0].startswith('VS')]
 entries += [('VS Regular',HERE/'fonts/astra/VaultiteText-Regular.otf',400),('VS Light',HERE/'fonts/astra/VaultiteText-Light.otf',400),('Stage 1',HERE/'fonts/VaultiteSerif-Light.otf',400),('Stage 1 Text',HERE/'fonts/VaultiteSerif-Regular.otf',400),('Base',HERE/'.refs/astra-base-light.ttf',400)]
 for _,p,_ in entries:assert p.exists(),p
 return '\n'.join(f"@font-face{{font-family:'{n}';src:url('{p.as_uri()}');font-weight:{w};font-display:block}}" for n,p,w in entries)

def signatures(t):
 labels=[('g','A small curved ear; inherited two-storey bowls.'),('a','Redrawn open hook and asymmetric lower bowl.'),('n','Mature shoulder and softly joined feet.'),('i.','Ordinary round dots. No emblems in the text.'),('t','Redrawn crown, crossbar and returning foot.'),('e','Raised exit; a more open aperture.')]
 cells=''.join(f'<div><div style="font:180px/1.35 \'VS Regular\';text-align:center">{c}</div><div class=cap style="text-align:center">{label}</div></div>' for c,label in labels)
 return f'<div style="padding:28px 40px 40px"><div class=cap>Vaultite Text · Regular signature details · 180 px</div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:28px 12px;margin-top:18px">{cells}</div><div style="font:44px/1.25 \'VS Light\';margin-top:38px">a quiet, sturdy serif for notes.</div><div style="font:16px/1.6 \'VS Regular\';margin-top:20px">a quiet, sturdy serif for notes. A little space to think. Keeping a notebook, gathering the day.</div></div>'

def alphabet(t):
 blocks=[]
 for fam,label in [('VS Regular','Regular · text'),('VS Light','Light · display')]:
  blocks.append(f'<div class=cap style="margin:20px 0 8px">{label}</div><div style="font:64px/1.22 \'{fam}\'">abcdefghijklm<br>nopqrstuvwxyz<br>ABCDEFGHIJKLM<br>NOPQRSTUVWXYZ<br>0123456789<br>.,:;!? “notes” ‘words’<br>(a+b) / 50% — $24 &amp; €8</div>')
 return '<div style="padding:20px 40px 40px">'+''.join(blocks)+'</div>'

def control(t):
 blocks=[]
 for fam,label in [('VS Regular','Regular'),('VS Light','Light')]:
  blocks.append(f'<div class=cap style="margin:24px 0 8px">{label} · 52 px · kerning on</div>')
  for text in ['nnonnonoo noon onon','HHOHOOH HOHO OOO','nnan nen ngn ntn nrn','To Ta Te Ty AV VA WA Yo','minimum rhythm, 0123456789']:
   blocks.append(f'<div style="font:52px/1.3 \'{fam}\';white-space:nowrap">{text}</div>')
  for size in [13,16,21]:blocks.append(f'<div class=cap style="margin-top:12px">{size} px</div><div style="font:{size}px/1.6 \'{fam}\'">{S.P1}</div>')
 return '<div style="padding:8px 40px 40px">'+''.join(blocks)+'</div>'

def before_after(t):
 out=[]
 for fam,label in [('Stage 1','Before · Stage 1 Light'),('Base','Foundation · unmodified Source Serif 4, 300 / opsz 20'),('VS Light','After · Vaultite Text Light')]:
  out.append(f'<div class=cap style="margin:22px 0 4px">{label}</div><div style="font:68px/1.15 \'{fam}\'">Own your notes.</div>')
 for fam,label in [('Stage 1 Text','Before · Stage 1 Regular'),('VS Regular','After · Vaultite Text Regular')]:
  out.append(f'<div class=cap style="margin:24px 0 4px">{label} · 16 px</div><div style="font:16px/1.6 \'{fam}\'">{S.P1}</div><div style="font:54px/1.3 \'{fam}\'">agate gathering i. n o t e</div>')
 return '<div style="padding:16px 40px 40px">'+''.join(out)+'</div>'

def compare(t):
 ref=HERE/'specimens/astra/reference/anthropic-type.png'
 assert ref.exists(),'Run astra_reference.py first'
 rows=f'<img src="{ref.as_uri()}" style="display:block;width:720px;height:auto" alt="Live Anthropic Serif and Sans reference">'
 # Preserve the Stage 1 comparison's reference choices and exact sample text.
 rows += S.compare(t).replace("padding:24px 40px 40px","padding:0").replace('Vaultite Serif','Vaultite Text').replace('what to stay away from','contrast reference').replace('a Tiempos Headline stand-in','a Tiempos stand-in; not Tiempos')
 return '<div style="padding:24px 40px 40px">'+rows+'</div>'

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--round',default='round2',choices=['round0','round1','round2']);a=ap.parse_args()
 out=HERE/'specimens/astra' if a.round=='round2' else HERE/'specimens/astra'/a.round
 out.mkdir(parents=True,exist_ok=True)
 css=faces()
 S.font_css=lambda:css
 # The Stage 1 layout remains unchanged: image sizes are 2× actual CSS sizes.
 items=[('hero-dark',S.hero,S.DARK),('hero-light',S.hero,S.LIGHT),('note-light',S.note,S.LIGHT),('signatures',signatures,S.LIGHT),('compare-light',compare,S.LIGHT),('alphabet',alphabet,S.LIGHT),('control',control,S.LIGHT),('before-after',before_after,S.LIGHT)]
 reports=[]
 with sync_playwright() as p:
  b=p.chromium.launch(headless=True,channel='chrome',args=['--disable-gpu'])
  page=b.new_page(viewport={'width':800,'height':720},device_scale_factor=2)
  for name,fn,t in items:
   body=fn(t)
   if a.round=='round0' and name=='signatures':
    body=body.replace('Redrawn open hook and asymmetric lower bowl.','Foundation a · before the signature redraw.').replace('A small curved ear; inherited two-storey bowls.','Foundation g · before the ear redraw.').replace('Redrawn crown, crossbar and returning foot.','Foundation t · before the redraw.').replace('Raised exit; a more open aperture.','Foundation e · before opening the exit.')
   body=body.replace('Vaultite Serif','Vaultite Text').replace('Stage 1 test font.','Astra · OFL-derived study.')
   html=f'<!doctype html><meta charset=utf-8><style>{S.css(t)}</style>{body}'
   path=out/f'{name}.html';path.write_text(html)
   page.goto(path.as_uri());page.evaluate('document.fonts.ready')
   loaded=page.evaluate("Array.from(document.fonts).filter(f=>f.status==='loaded').map(f=>f.family)")
   assert {'VS Light','VS Regular'} <= set(loaded),(name,loaded)
   if name=='compare-light':assert {'PT Serif','Literata','Literata Light','Newsreader','Instrument Serif','Geist','Inter'} <= set(loaded),loaded
   overflow=page.evaluate('document.documentElement.scrollWidth>800')
   assert not overflow,(name,'horizontal overflow')
   page.screenshot(path=str(out/f'{name}.png'),full_page=True)
   S.trim(out/f'{name}.png',t['bg'])
   reports.append({'name':name,'loaded':loaded,'width':1600,'cssWidth':800,'deviceScaleFactor':2,'overflow':overflow})
   path.unlink() # local font URLs are machine-specific; renderer is the portable source.
  if a.round=='round2':
   # Native 1× rendering: the 16 px rows really occupy 16 image pixels per em.
   native=b.new_page(viewport={'width':800,'height':660},device_scale_factor=1)
   body='<div style="padding:26px 40px"><div class=cap>Native 1× proof · view at 100% · no image downsampling</div><div style="font:76px/1.15 \'VS Light\';margin:26px 0">Own your notes.</div>'
   for size in [13,16,21]:
    body+=f'<div class=cap style="margin-top:20px">Regular · {size} px</div><div style="font:{size}px/1.6 \'VS Regular\'">{S.P1}</div>'
   body+='<div style="font:16px/1.6 \'VS Regular\';margin-top:20px">nnonnonoo HHOHOOH · To Ta Te AV VA · agate, gathering, rhythm. 0123456789</div></div>'
   path=out/'native-1x.html';path.write_text(f'<!doctype html><meta charset=utf-8><style>{S.css(S.LIGHT)}</style>{body}')
   native.goto(path.as_uri());native.evaluate('document.fonts.ready')
   native.screenshot(path=str(out/'native-1x.png'),full_page=True);path.unlink()
   pairs=native.evaluate('''()=>{const c=document.createElement('canvas').getContext('2d');let out=[];for(const f of ['VS Regular','VS Light']){c.font=`100px "${f}"`;for(const p of ['To','Ta','AV','Va']){c.fontKerning='none';const plain=c.measureText(p).width;c.fontKerning='normal';out.push({family:f,pair:p,unkerned:plain,kerned:c.measureText(p).width})}}return out}''')
   assert all(p['kerned']<p['unkerned'] for p in pairs),pairs
   (out/'browser-kerning.json').write_text(json.dumps(pairs,indent=2)+'\n')
  b.close()
 (out/'render.json').write_text(json.dumps(reports,indent=2)+'\n')
 for font in (HERE/'fonts/astra').glob('*.otf'):shutil.copy2(font,out/font.name)
 print(out)
if __name__=='__main__':main()
