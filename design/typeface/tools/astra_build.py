"""Vaultite Text: explicitly OFL-derived from the vendored Source Serif 4.

Round 0: proportion/spacing study. Round 1: contour redraws. Round 2: optical correction.
Builds editable UFOs and OTFs; original Stage 1 work is preserved alongside them.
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
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.qu2cuPen import Qu2CuPen

HERE=Path(__file__).resolve().parent.parent
BASE=HERE/'upstream/source-serif-4/SourceSerif4-variable.ttf'
CHARS=set(range(0x20,0x7f))|{0xa0,0xa3,0xa9,0xb0,0xb7}|set(range(0x2010,0x2027))|{0x20ac,0x2122,0x2212}

def kerns(f):
 """Flatten upstream horizontal pair positioning into editable UFO pairs."""
 pairs={}; names=f.getGlyphOrder()
 if 'GPOS' not in f:return pairs
 for lookup in f['GPOS'].table.LookupList.Lookup:
  for sub in lookup.SubTable:
   if lookup.LookupType==9:sub=sub.ExtSubTable
   if not hasattr(sub,'PairSet') and not hasattr(sub,'Class1Record'):continue
   if sub.Format==1:
    for left,ps in zip(sub.Coverage.glyphs,sub.PairSet):
     for r in ps.PairValueRecord:
      v=getattr(r.Value1,'XAdvance',0)
      if v:pairs[left,r.SecondGlyph]=pairs.get((left,r.SecondGlyph),0)+v
   elif sub.Format==2:
    for left in sub.Coverage.glyphs:
     c1=sub.ClassDef1.classDefs.get(left,0)
     row=sub.Class1Record[c1].Class2Record
     for right in names:
      c2=sub.ClassDef2.classDefs.get(right,0)
      v=getattr(row[c2].Value1,'XAdvance',0)
      if v:pairs[left,right]=pairs.get((left,right),0)+v
 return pairs

def custom_a(s,h,revision):
 """Two-storey a: full upper curve, oblique open end, quieter exit. Original contours."""
 p=pathops.Path(); L=338;R=L+s; top=499
 # Upper hook + stem. The terminal remains a stroke, rather than a detached ball.
 p.moveTo(72,371);p.cubicTo(89,459,171,top,260,top)
 p.cubicTo(368,top,R,450,R,330);p.lineTo(R,111)
 p.cubicTo(R,65,R+11,45,R+32,45)
 p.cubicTo(R+44,45,R+53,49,R+66,59)
 p.lineTo(R+81,30);p.cubicTo(R+59,2,R+39,-10,R+12,-10)
 p.cubicTo(L+16,-10,L,27,L,91);p.lineTo(L,330)
 p.cubicTo(L,412,319,top-h,252,top-h)
 p.cubicTo(199,top-h,157,426,145,389)
 p.lineTo(133,349);p.lineTo(79,349);p.close()
 # Lower bowl, warm asymmetric curve, gradual entry to the stem.
 q=pathops.Path();q.moveTo(L+8,306)
 q.cubicTo(283,286,198,268,129,239)
 q.cubicTo(71,214,46,173,46,122)
 q.cubicTo(46,35,105,-13,181,-13)
 q.cubicTo(248,-13,298,23,L+12,78)
 q.lineTo(L+4,132)
 q.cubicTo(290,89,253,52,213,52)
 q.cubicTo(165,52,137,80,137,127)
 q.cubicTo(137,180,169,205,228,225)
 q.cubicTo(272,240,307,251,L+8,263);q.close()
 # Optical thinning of the Light bowl, with the same contour grammar.
 if s<80:
  # Redraw the thin bowl instead of applying a blunt offset to the whole outline.
  q=pathops.Path();q.moveTo(L+8,306);q.cubicTo(280,286,194,266,127,237)
  q.cubicTo(69,211,46,173,46,122);q.cubicTo(46,35,105,-13,181,-13)
  q.cubicTo(246,-13,299,24,L+12,78);q.lineTo(L+4,115)
  q.cubicTo(290,69,246,31,199,31);q.cubicTo(143,31,105,65,105,125)
  q.cubicTo(105,184,144,214,211,237);q.cubicTo(262,254,305,266,L+8,279);q.close()
 return pathops.op(p,q,pathops.PathOp.UNION)

def custom_t(s,h,revision):
 p=pathops.Path();l=105;r=l+s
 p.moveTo(l,480);p.lineTo(l,605);p.lineTo(r,630 if revision==1 else 620)
 p.lineTo(r,480);p.lineTo(327,480);p.lineTo(327,480-h);p.lineTo(r,480-h)
 p.lineTo(r,125);p.cubicTo(r,75,r+18,45,249,45)
 p.cubicTo(277,45,296,57,315,72);p.lineTo(335,40)
 p.cubicTo(309,8,269,-12,225,-12)
 p.cubicTo(147,-12,l,27,l,110);p.lineTo(l,480-h)
 p.lineTo(17,480-h);p.lineTo(17,470);p.lineTo(l,480);p.close()
 return p

def replace_contour(record,index,path):
 contours=[];part=[]
 for op,args in record.value:
  part.append((op,args))
  if op in ('closePath','endPath'):contours.append(part);part=[]
 out=RecordingPen()
 for i,c in enumerate(contours):
  if i==(index % len(contours)):path.draw(out)
  else:
   for op,args in c:getattr(out,op)(*args)
 return out

def build(style,revision,out):
 light=style=='Light'
 weight=(300 if revision==0 else 315 if revision==1 else 325) if light else (400 if revision<2 else 410)
 opsz=(28 if revision==0 else 22 if revision==1 else 18) if light else 16
 f=TTFont(BASE)
 opt=subset.Options();opt.layout_features=['kern','liga'];opt.name_IDs=['*'];opt.name_legacy=True
 sub=subset.Subsetter(options=opt);sub.populate(unicodes=CHARS);sub.subset(f)
 instantiateVariableFont(f,{'wght':weight,'opsz':opsz},inplace=True)
 gs=f.getGlyphSet(); cmap=f.getBestCmap(); reverse={n:chr(u) for u,n in cmap.items()}
 upstream_pairs=kerns(f)
 uf=ufoLib2.Font();info=uf.info
 info.familyName='Vaultite Text';info.styleName=style;info.unitsPerEm=1000
 info.versionMajor=0;info.versionMinor=200+revision
 info.ascender=780;info.descender=-260;info.xHeight=520;info.capHeight=701
 info.openTypeOS2WeightClass=300 if light else 400
 info.openTypeOS2Selection=[7]
 for attr,value in [('openTypeHheaAscender',1000),('openTypeHheaDescender',-300),('openTypeHheaLineGap',0),('openTypeOS2TypoAscender',1000),('openTypeOS2TypoDescender',-300),('openTypeOS2TypoLineGap',0),('openTypeOS2WinAscent',1050),('openTypeOS2WinDescent',320)]:setattr(info,attr,value)
 info.postscriptFontName=f'VaultiteText-{style}'
 info.postscriptUnderlinePosition=-110;info.postscriptUnderlineThickness=45
 info.copyright=f['name'].getDebugName(0)+' Modifications copyright 2026 Vaultite authors.'
 info.openTypeNameLicense=f['name'].getDebugName(13);info.openTypeNameLicenseURL='https://openfontlicense.org'
 info.openTypeNameDescription='Vaultite Text, an OFL derivative of Source Serif 4. Astra design study; unhinted Latin proof cuts.'
 sx=.965;sy=1.045
 edits={};moves={}
 # Calm optical widths: narrower arches, supported rounds; avoid indiscriminate condensation.
 width_factors={'m':.96,'n':.975,'h':.975,'u':.975,'o':1.015,'O':1.01,'e':1.01,'g':1.015,'a':1.015,'t':1.0,'r':.98}
 # Values are additional left/right breathing room after outline scaling, in font units.
 space={'n':(-3,-3),'h':(-3,-3),'m':(-2,-2),'o':(-1,-1),'H':(-2,-2),'O':(-1,-1),'r':(-2,-7),'t':(-2,-6),'f':(0,-3),'i':(-3,-3),'l':(-3,-3),'j':(0,-4),'a':(0,-3),'g':(-1,-2),'e':(-1,-2)}
 if revision>=2:space.update({'r':(-2,-3),'t':(-1,-2),'f':(0,0),'a':(1,1),'g':(0,1),'e':(0,0)})
 for name in f.getGlyphOrder():
  char=reverse.get(name,'');rec=DecomposingRecordingPen(gs);gs[name].draw(rec)
  if revision and char=='a':
   rec=RecordingPen();custom_a((88 if revision>=2 else 85) if not light else (65 if revision>=2 else 61),49 if not light else 35,revision).draw(rec);edits[name]='redrawn hook, bowl, counter and exit'
  elif revision and char=='t':
   rec=RecordingPen();custom_t((88 if revision>=2 else 85) if not light else (65 if revision>=2 else 61),51 if not light else 36,revision).draw(rec);edits[name]='redrawn crown, bar, stem and foot'
  elif revision and char=='g':
   ear=pathops.Path();ear.moveTo(358,447);ear.cubicTo(398,481,448,494,487,485)
   ear.lineTo(489,449 if not light else 459);ear.cubicTo(451,458,413,447,383,423);ear.close()
   rec=replace_contour(rec,-1,ear);edits[name]='redrawn small curved ear; inherited bowls and link'
  elif revision and char=='e':
   new=RecordingPen()
   # Open the aperture by lifting the lower exit; move its handles with it.
   for op,args in rec.value:
    pts=[]
    for v in args:
     if v is None:pts.append(v);continue
     x,y=v
     if x>365 and 25<y<140:y+=10 if revision==1 else 17
     pts.append((x,y))
    getattr(new,op)(*pts)
   rec=new;edits[name]='lower exit and handles raised for a clearer aperture'
  # Scale base glyphs and all custom contours into the same family proportions.
  factor=sx*width_factors.get(char,1)
  left,right=space.get(char,(0,0));left+=(-2 if light else 0);right+=(-2 if light else 0)
  gl=uf.newGlyph(name);gl.unicodes=[u for u,n in cmap.items() if n==name]
  rec.replay(Qu2CuPen(TransformPen(gl.getPen(),(factor,0,0,sy,left,0)),max_err=0.5,all_cubic=True))
  gl.width=max(0,round(gs[name].width*factor+left+right))
  # Custom a has a different outer exit: place and space it by its actual bounds.
  if revision and char=='a':
   bp=BoundsPen(None);gl.draw(bp);x0,_,x1,_=bp.bounds
   rsb=(29 if light else 32) if revision>=2 else (25 if light else 28)
   gl.width=round(x1+rsb)
  if char==' ':gl.width=235 if not light else 225
  moves[name]=(factor,left,right)
 # Use actual flat-letter heights in metadata; optical cuts need not share a fictitious x-height.
 for letter,attr in [('x','xHeight'),('H','capHeight')]:
  bp=BoundsPen(None);uf[cmap[ord(letter)]].draw(bp)
  setattr(info,attr,round(bp.bounds[3]))
 uf.glyphOrder=f.getGlyphOrder()
 # Start from real upstream pairs, compensated for the new sidebearings, then revise optically.
 for (a,b),v in upstream_pairs.items():
  if a in uf and b in uf:
   fa,la,ra=moves[a];fb,lb,rb=moves[b]
   uf.kerning[a,b]=round(v*sx-ra-lb)
 manual={'To':-58,'Ta':-52,'Te':-50,'Ty':-30,'Tr':-35,'Tu':-25,'Tw':-28,'Av':-48,'AV':-65,'AW':-55,'AT':-54,'Va':-50,'Vo':-48,'Wa':-38,'Wo':-35,'Yo':-56,'Ya':-54,'LT':-36,'FA':-48,'Pa':-32,'ry':-8,'rt':0,'ft':-8,'ff':-12,'Th':-20}
 if revision>=2:manual.update({'To':-52,'Ta':-46,'Te':-44,'ry':-4,'ft':-4,'Ty':-24,'Va':-46})
 for pair,v in manual.items():
  a,b=(cmap.get(ord(c)) for c in pair)
  if a in uf and b in uf:uf.kerning[a,b]=v-(3 if light else 0)
 # ufo2ft generates the kern feature from the editable UFO pair dictionary.
 # No ligatures: explicit fi/fl use the same revised letters as surrounding text.
 uf.features.text='languagesystem DFLT dflt;\nlanguagesystem latn dflt;\n'
 uf.lib['com.vaultite.astra']={'revision':revision,'baseSHA256':hashlib.sha256(BASE.read_bytes()).hexdigest(),'baseAxes':{'wght':weight,'opsz':opsz},'outlineScale':[sx,sy],'signatureEdits':edits,'ancestry':'Source Serif 4 by Adobe and its contributors; SIL OFL 1.1'}
 src=HERE/'sources/astra'/f'VaultiteText-{style}.ufo';src.parent.mkdir(parents=True,exist_ok=True);uf.save(src,overwrite=True)
 out.mkdir(parents=True,exist_ok=True)
 otf=compileOTF(uf,removeOverlaps=True,optimizeCFF=1);otf.save(out/f'VaultiteText-{style}.otf')
 report={'style':style,'revision':revision,'glyphs':len(uf),'encoded':len(cmap),'kernPairs':len(uf.kerning),'baseAxes':{'wght':weight,'opsz':opsz},'signatureEdits':edits}
 print(json.dumps(report));return report

def ensure_reference_base():
 # An unmodified optical instance for the before/after specimen, never a proprietary input.
 target=HERE/'.refs/astra-base-light.ttf'
 if not target.exists():
  target.parent.mkdir(parents=True,exist_ok=True)
  ref=instantiateVariableFont(TTFont(BASE),{'wght':300,'opsz':20},inplace=True)
  ref.save(target)


def main():
 ap=argparse.ArgumentParser();ap.add_argument('--round',type=int,choices=[0,1,2],default=2);args=ap.parse_args()
 out=HERE/'fonts/astra'; reports=[build(s,args.round,out) for s in ['Regular','Light']]
 (out/'build.json').write_text(json.dumps(reports,indent=2)+'\n')
 ensure_reference_base()
if __name__=='__main__':main()
