// Round 2: A) smooth low-poly faceted gem, toon-shaded per facet, rendered small and upscaled;
// B) the same gem voxelized at 48 voxels wide; C) the round-1 chunky gem seen near eye level (ray-cast, 1 px per voxel).
// Needs model.js (palette, facets F/OUT, round-1 voxels, outline/background/props helpers).
const rd=d=>d*Math.PI/180
const GC=[256,255.5],ZR=34,ZF=72,YB2=GC[1]-413
const RIM=new Set(OUT.map(p=>p+""))
const v3=(p,sgn)=>[p[0]-GC[0],GC[1]-p[1],sgn*(RIM.has(p+"")?ZR:ZF)]
function newell(P){const n=[0,0,0];for(let i=0;i<P.length;i++){const a=P[i],b=P[(i+1)%P.length];n[0]+=(a[1]-b[1])*(a[2]+b[2]);n[1]+=(a[2]-b[2])*(a[0]+b[0]);n[2]+=(a[0]-b[0])*(a[1]+b[1])}const l=Math.hypot(...n);return n.map(x=>x/l)}
function rotN(n,o){let [X,Y,Z]=n;const a=rd(o.yaw||0),ca=Math.cos(a),sa=Math.sin(a);[X,Z]=[X*ca+Z*sa,-X*sa+Z*ca]
 const p=rd(o.pitch||0),cp=Math.cos(p),sp=Math.sin(p);[Y,Z]=[Y*cp-Z*sp,Z*cp+Y*sp];return [X,Y,Z]}
function xf(P,o,yb){let [X,Y,Z]=P;X*=o.sx;Z*=o.sx;Y=yb+(Y-yb)*o.sy;const r=rotN([X,Y,Z],o);r[1]+=o.ty;return r}
const avg=A=>A[0].map((_,i)=>A.reduce((s,a)=>s+a[i],0)/A.length)

// ---- the mesh ----
const FACETS=[]
for(const id of Object.keys(F)){
 for(const sgn of [1,-1]){const poly=F[id],P=poly.map(p=>v3(p,sgn));let n=newell(P);if(n[2]*sgn<0)n=n.map(x=>-x)
  const c=avg(P),cuv=avg(poly),tris=[];for(let i=0;i<P.length;i++){const j=(i+1)%P.length;tris.push([[c,cuv],[P[i],poly[i]],[P[j],poly[j]]])}
  FACETS.push({id,front:sgn>0,base:FACET[id]+(sgn>0?0:1),n,c0n:[n[0],n[1],Math.abs(n[2])],tris})}}
for(let i=0;i<OUT.length;i++){const a=OUT[i],b=OUT[(i+1)%OUT.length],P=[v3(a,1),v3(b,1),v3(b,-1),v3(a,-1)];let n=newell(P);const c=avg(P);if(n[0]*c[0]+n[1]*c[1]<0)n=n.map(x=>-x)
 FACETS.push({id:"girdle",front:false,base:4,n,c0n:[0,0,1],tris:[[[P[0]],[P[1]],[P[2]]],[[P[0]],[P[2]],[P[3]]]]})}

// ---- eyes, in the 2D art's units, so they sit on the front facet and move with it ----
const CELL=1/s,EO=[[11,14],[14,14]].map(([c,r])=>[(c-ox)/s,(r-oy)/s])
const segD=(px,py,ax,ay,bx,by)=>{const dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy)));return Math.hypot(px-ax-t*dx,py-ay-t*dy)}
const MOUTH=[(13-ox)/s,(18-oy)/s]
function eyeAt(face,x,y){if(face=="wide"){const a=(x-MOUTH[0])/CELL,b=(y-MOUTH[1])/CELL;if(a>=0&&a<1&&b>=0&&b<1.6)return EYE}
 for(const [ex,ey] of EO){let a=(x-ex)/CELL,b=(y-ey)/CELL
 let fc=face;if(fc=="up"){a-=1;b+=1;fc="open"}else if(fc=="wide"){b+=1;fc="open"}
 if(fc=="open"){if(a>=0&&a<2&&b>=0&&b<3)return a>=1&&b<1?SHINE:EYE}
 else if(fc=="closed"){if(a>=0&&a<2&&b>=2.1&&b<2.8)return EYE}
 else if(fc=="half"){if(a>=0&&a<2&&b>=1.2&&b<3)return EYE}
 else if(fc=="happy"){if(Math.min(segD(a,b,.05,2.2,1,1.1),segD(a,b,1,1.1,1.95,2.2))<.4)return EYE}}
 return null}

// ---- z-buffered triangle raster with one interpolated 2D attribute ----
function raster(W){const img=new ImageData(W,W),zb=new Float32Array(W*W).fill(-1e9)
 return {img,tri(a,b,c,colFn){const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(W-1,Math.ceil(Math.max(a[0],b[0],c[0])))
  const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(W-1,Math.ceil(Math.max(a[1],b[1],c[1])))
  const area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);if(Math.abs(area)<1e-9)return
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const px=x+.5,py=y+.5
   const w0=((b[0]-px)*(c[1]-py)-(b[1]-py)*(c[0]-px))/area,w1=((c[0]-px)*(a[1]-py)-(c[1]-py)*(a[0]-px))/area,w2=1-w0-w1
   if(w0<-1e-6||w1<-1e-6||w2<-1e-6)continue
   const z=w0*a[2]+w1*b[2]+w2*c[2],idx=y*W+x;if(z<=zb[idx])continue;zb[idx]=z
   const h=typeof colFn=="string"?colFn:colFn(w0*a[3]+w1*b[3]+w2*c[3],w0*a[4]+w1*b[4]+w2*c[4]),col=rgbOf(h)
   const o4=idx*4;img.data[o4]=col[0];img.data[o4+1]=col[1];img.data[o4+2]=col[2];img.data[o4+3]=255}}}}

function finish(img,W,o,{gx,gy,rx,ry,hw,hh,thick=1}){for(let t=0;t<thick;t++)outline(img,W,W)
 const f=Math.max(.6,1-o.tyFrac*2.2);if(!o.clear)flatten(img,W,W,background(W,W,[gx,gy,rx*f,Math.max(1.05,ry*f)]))
 const t=Math.max(1,Math.round(hw/20)),list=[]
 for(const [x,y] of o.spark||[]){const cx=Math.round(W/2+x*hw-t/2),cy=Math.round(o.cyNow-y*hh-t/2)
  list.push({x:cx-2*t,y:cy,w:5*t,h:t,c:"#b5f2e8"},{x:cx,y:cy-2*t,w:t,h:5*t,c:"#b5f2e8"},{x:cx,y:cy,w:t,h:t,c:SHINE})}
 props(img,W,W,list.filter(p=>p.c!="#00000000"));return img}

// ---- A: smooth faceted gem ----
function renderA(o){const {W,u,cy0}=o,R=raster(W),ty=o.tyFrac*315
 const proj=(P,uv)=>{const [X,Y,Z]=xf(P,{...o,ty},YB2);return [W/2+X*u,cy0-Y*u,Z,uv?uv[0]:0,uv?uv[1]:0]}
 for(const f of FACETS){const n=rotN(f.n,o);if(n[2]<=1e-4)continue
  const c0=dot(rotN(f.c0n,{pitch:o.pitch}),L),col=shade(f.base,n,c0,o.K??3)
  const fn=f.front?(x,y)=>{const e=eyeAt(o.face,x,y);return e?(o.eyeMap?.[e]||e):col}:col
  for(const t of f.tris)R.tri(proj(...t[0]),proj(...t[1]),proj(...t[2]),fn)}
 const gy=cy0-YB2*Math.cos(rd(o.pitch))*u+5
 return finish(R.img,W,{...o,cyNow:cy0-ty*u},{gx:W/2,gy,rx:150*u,ry:30*u,hw:174*u,hh:157*u})}

// ---- B: the same gem as 48-wide voxels ----
const VS=348/48,NX=48,NY=Math.ceil(315/VS),NZ=Math.ceil(2*ZF/VS)
const FRONTTRI=FACETS.filter(f=>f.front).flatMap(f=>f.tris.map(t=>({t,f})))
function frontZ(x,y){for(const {t} of FRONTTRI){const [[A,a],[B,b],[C,c]]=t;const area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
 const w0=((b[0]-x)*(c[1]-y)-(b[1]-y)*(c[0]-x))/area,w1=((c[0]-x)*(a[1]-y)-(c[1]-y)*(a[0]-x))/area,w2=1-w0-w1
 if(w0>=-1e-6&&w1>=-1e-6&&w2>=-1e-6)return w0*A[2]+w1*B[2]+w2*C[2]}return ZR}
const BOCC=new Uint8Array(NX*NY*NZ),bidx=(i,j,k)=>(k*NY+j)*NX+i
const bhas=(i,j,k)=>i>=0&&j>=0&&k>=0&&i<NX&&j<NY&&k<NZ&&BOCC[bidx(i,j,k)]
const BCOL=[],BFRONT=[]
for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){const x=82+(i+.5)*VS,y=98+(j+.5)*VS;if(!inP(x,y,OUT))continue
 const id=Object.keys(F).find(k=>inP(x,y,F[k]))||"ctr",zf=frontZ(x,y);BCOL[j*NX+i]={id,x,y}
 for(let k=0;k<NZ;k++)if(Math.abs((k+.5-NZ/2)*VS)<=zf){BOCC[bidx(i,j,k)]=1;BFRONT[j*NX+i]=k}}
const AX=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]
const QUAD={"1,0,0":[[1,0,0],[1,1,0],[1,1,1],[1,0,1]],"-1,0,0":[[0,0,0],[0,0,1],[0,1,1],[0,1,0]],"0,1,0":[[0,1,0],[0,1,1],[1,1,1],[1,1,0]],
 "0,-1,0":[[0,0,0],[1,0,0],[1,0,1],[0,0,1]],"0,0,1":[[0,0,1],[1,0,1],[1,1,1],[0,1,1]],"0,0,-1":[[0,0,0],[0,1,0],[1,1,0],[1,0,0]]}
const FN=Object.fromEntries(FACETS.filter(f=>f.id!="girdle").map(f=>[f.id+(f.front?"+":"-"),f]))
const BFACES=[]
for(let k=0;k<NZ;k++)for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){if(!BOCC[bidx(i,j,k)])continue
 const col=BCOL[j*NX+i],front=(k+.5-NZ/2)>=0,f=FN[col.id+(front?"+":"-")],P=[(i*VS+82)-GC[0],GC[1]-(98+(j+1)*VS),(k-NZ/2)*VS]
 for(const a of AX){if(bhas(i+a[0],j-a[1],k+a[2]))continue
  BFACES.push({a,f,P,eye:a[2]==1&&k==BFRONT[j*NX+i]?col:null})}}
function renderB(o){const {W,u,cy0}=o,R=raster(W),ty=o.tyFrac*315
 const cA0=dot(rotN([0,0,1],{pitch:o.pitch}),L)
 const proj=P=>{const [X,Y,Z]=xf(P,{...o,ty},YB2);return [W/2+X*u,cy0-Y*u,Z,0,0]}
 for(const fc of BFACES){const na=rotN(fc.a,o);if(na[2]<=1e-4)continue
  const f=fc.f,nf=rotN(f.n,o),c0=dot(rotN(f.c0n,{pitch:o.pitch}),L)
  const ax=Math.max(-1,Math.min(1,Math.round(1.6*(cA0-dot(na,L)))))
  const idx=Math.max(0,Math.min(RAMP.length-1,f.base+Math.round((o.K??3)*(c0-dot(nf,L)))+(fc.a[2]?0:ax)))
  let col=RAMP[idx];if(fc.eye&&o.face){const e=eyeAt(o.face,fc.eye.x,fc.eye.y);if(e)col=e}
  const q=QUAD[fc.a+""].map(c=>proj([fc.P[0]+c[0]*VS,fc.P[1]+c[1]*VS,fc.P[2]+c[2]*VS]))
  R.tri(q[0],q[1],q[2],col);R.tri(q[0],q[2],q[3],col)}
 const gy=cy0-YB2*Math.cos(rd(o.pitch))*u+8
 return finish(R.img,W,{...o,cyNow:cy0-ty*u},{gx:W/2,gy,rx:150*u,ry:30*u,hw:174*u,hh:157*u,thick:2})}

// ---- C: round-1 chunky voxels, camera near eye level, ray-cast 1 px per voxel ----
const YB1=-(ymax+1-ymin)/2,OCC1=new Uint8Array(N*N*D)
for(const v of VOX){const [i,j,k]=v.split(',').map(Number);OCC1[(k*N+j)*N+i]=1}
const has1=(i,j,k)=>i>=0&&j>=0&&k>=0&&i<N&&j<N&&k<D&&OCC1[(k*N+j)*N+i]
function renderC(o){const {W,R:Rp,cy0}=o,img=new ImageData(W,W),p=rd(o.pitch),cp=Math.cos(p),sp=Math.sin(p),a=rd(o.yaw),ca=Math.cos(a),sa=Math.sin(a)
 const c0=dot(rotN([0,0,1],{pitch:o.pitch}),L),tyPx=Math.round(o.tyFrac*15*Rp)
 const off=((CY-cy0-CZ*Math.tan(p))%1+1)%1,offx=-(((CX%1)+1)%1)
 for(let py=0;py<W;py++)for(let px=0;px<W;px++){const x=(px+.5-W/2+offx)/Rp,y=(cy0+off-tyPx-py-.5)*cp/Rp
  for(let t=30;t>-30;t-=.08){let Y=y*cp+t*sp,Z=t*cp-y*sp,X=x*ca-Z*sa;Z=x*sa+Z*ca
   X/=o.sx;Z/=o.sx;Y=YB1+(Y-YB1)/o.sy
   const i=Math.floor(X+CX),j=Math.floor(CY-Y),k=Math.floor(Z+CZ);if(!has1(i,j,k))continue
   let col=shade(G[j][i],rotN(NORMAL[key(i,j,k)],o),c0,o.K??2.5)
   if(k==FRONT[j][i]&&o.cface&&o.cface[i+","+j])col=o.cface[i+","+j]
   setPx(img,W,px,py,col);break}}
 const gy=cy0+(-YB1)*Rp+CZ*sp*Rp+1
 return finish(img,W,{...o,cyNow:cy0-tyPx},{gx:W/2,gy,rx:7.5*Rp,ry:1.1*Rp,hw:8*Rp,hh:7.5*Rp})}

// ---- animations ----
const easeIO=x=>.5-.5*Math.cos(Math.PI*x)
const CF={open:()=>FACES.open(),happy:()=>FACES.happy()}
const ANIM2={
 spin:{F:80,pose:f=>({yaw:f<10?0:360*easeIO((f-10)/70),face:"open"})},
 happy:{F:40,pose:(f,style)=>{const p=(f/20)%1,land=p<.06||p>.95,sy=land?.88:(p>.2&&p<.8?1.05:1)
  return {tyFrac:4*p*(1-p)*.17,sy,sx:1+(1-sy)*.7,yaw:style=="C"?0:8*Math.sin(2*Math.PI*f/40),face:"happy",
   spark:p>.3&&p<.7?[[-1.35,.75],[1.3,1.0]]:[]}}}}
function frame2(style,anim,f,P){const q={yaw:0,tyFrac:0,sx:1,sy:1,...ANIM2[anim].pose(f,style),...P}
 if(style=="A")return renderA(q);if(style=="B")return renderB(q)
 q.cface=CF[q.face]();return renderC(q)}
