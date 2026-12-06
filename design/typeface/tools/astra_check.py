"""Practical font artifact checks; visual review remains required."""
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen
from PIL import Image
import hashlib
import json
import string

HERE=Path(__file__).resolve().parent.parent

def main():
 reports=[]
 required=string.ascii_letters+string.digits+string.punctuation+'’‘“”–—…€'
 for path in sorted((HERE/'fonts/astra').glob('*.otf')):
  f=TTFont(path,checkChecksums=2);f.ensureDecompiled()
  cmap=f.getBestCmap();gs=f.getGlyphSet()
  assert all(ord(c) in cmap for c in required),path
  bounds={}
  for c in required:
   pen=BoundsPen(gs);gs[cmap[ord(c)]].draw(pen)
   assert pen.bounds is not None,(path,c)
   bounds[c]=[round(x,2) for x in pen.bounds]
  family=f['name'].getDebugName(16) or f['name'].getDebugName(1)
  assert family=='Vaultite Text',family
  assert f['name'].getDebugName(6).startswith('VaultiteText-')
  assert f['name'].getDebugName(13)
  assert 'Reserved Font Name' in f['name'].getDebugName(0)
  assert 'GPOS' in f
  assert all(v[0]>=0 for v in f['hmtx'].metrics.values())
  for tag in f.keys():
   if tag!='GlyphOrder':f.getTableData(tag)
  reports.append({'font':path.name,'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'glyphs':len(gs),'encoded':len(cmap),'requiredCharacterCoverage':True,'allTablesDecompiledAndSerialized':True,'familyName':family,'postscriptName':f['name'].getDebugName(6),'hasGPOS':True,'figureAdvances':[f['hmtx'][cmap[ord(c)]][0] for c in string.digits],'controlBounds':{c:bounds[c] for c in 'Hnxg'}})
 images=[]
 for path in sorted((HERE/'specimens/astra').rglob('*.png')):
  with Image.open(path) as im:
   assert im.width<=1600,(path,im.size)
   images.append({'path':str(path.relative_to(HERE)),'width':im.width,'height':im.height})
 (HERE/'fonts/astra/validation.json').write_text(json.dumps({'fonts':reports,'images':images},indent=2)+'\n')
 print(json.dumps({'fonts':reports,'checkedPNGs':len(images)},indent=2))

if __name__=='__main__':main()
