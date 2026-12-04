// Two renderers for the Vaulty gem, both at native pixel-art resolution (upscaled later with nearest neighbour).
const rad=d=>d*Math.PI/180
const H0=ymax+1-ymin, YB=-H0/2

// ---------- voxel: flat-shaded cubes, z-buffered, orthographic with a slight downward pitch ----------
const CUBE=[
 {n:[1,0,0],c:[[1,0,0],[1,1,0],[1,1,1],[1,0,1]],d:[1,0,0]},
 {n:[-1,0,0],c:[[0,0,0],[0,0,1],[0,1,1],[0,1,0]],d:[-1,0,0]},
 {n:[0,1,0],c:[[0,1,0],[0,1,1],[1,1,1],[1,1,0]],d:[0,-1,0]},
 {n:[0,-1,0],c:[[0,0,0],[1,0,0],[1,0,1],[0,0,1]],d:[0,1,0]},
 {n:[0,0,1],c:[[0,0,1],[1,0,1],[1,1,1],[0,1,1]],d:[0,0,1]},
 {n:[0,0,-1],c:[[0,0,0],[0,1,0],[1,1,0],[1,0,0]],d:[0,0,-1]}]
function xform(p,o){let [X,Y,Z]=p;X*=o.sx;Z*=o.sx;Y=YB+(Y-YB)*o.sy
 if(o.roll){const r=rad(o.roll),c=Math.cos(r),s=Math.sin(r);[X,Y]=[X*c-Y*s,X*s+Y*c]}
 const a=rad(o.yaw),ca=Math.cos(a),sa=Math.sin(a);[X,Z]=[X*ca+Z*sa,-X*sa+Z*ca]
 const p2=rad(o.pitch),cp=Math.cos(p2),sp=Math.sin(p2);[Y,Z]=[Y*cp-Z*sp,Z*cp+Y*sp]
 return [X,Y+o.ty,Z]}
function nform(n,o){return xform(n,{...o,sx:1,sy:1,ty:0,_n:1}).map((v,i)=>v-(i==1?YB*0:0))}
function rotN(n,o){let [X,Y,Z]=n;if(o.roll){const r=rad(o.roll),c=Math.cos(r),s=Math.sin(r);[X,Y]=[X*c-Y*s,X*s+Y*c]}
 const a=rad(o.yaw),ca=Math.cos(a),sa=Math.sin(a);[X,Z]=[X*ca+Z*sa,-X*sa+Z*ca]
 const p2=rad(o.pitch),cp=Math.cos(p2),sp=Math.sin(p2);[Y,Z]=[Y*cp-Z*sp,Z*cp+Y*sp];return [X,Y,Z]}
function renderVox(o){
 const {W,u,cy0}=o,img=new ImageData(W,W),zb=new Float32Array(W*W).fill(-1e9)
 const c0=dot(rotN([0,0,1],{yaw:0,pitch:o.pitch}),L)
 const proj=p=>{const [X,Y,Z]=xform(p,o);return [W/2+X*u,cy0-Y*u,Z]}
 const tri=(a,b,c,col)=>{const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(W-1,Math.ceil(Math.max(a[0],b[0],c[0])))
  const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(W-1,Math.ceil(Math.max(a[1],b[1],c[1])))
  const area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);if(Math.abs(area)<1e-9)return
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const px=x+.5,py=y+.5
   let w0=((b[0]-px)*(c[1]-py)-(b[1]-py)*(c[0]-px))/area,w1=((c[0]-px)*(a[1]-py)-(c[1]-py)*(a[0]-px))/area,w2=1-w0-w1
   if(w0<-1e-6||w1<-1e-6||w2<-1e-6)continue
   const z=w0*a[2]+w1*b[2]+w2*c[2],idx=y*W+x;if(z<=zb[idx])continue;zb[idx]=z
   const o4=idx*4;img.data[o4]=col[0];img.data[o4+1]=col[1];img.data[o4+2]=col[2];img.data[o4+3]=255}}
 for(const v of VOX){const [i,j,k]=v.split(",").map(Number);const base=G[j][i]
  const P=[i-CX,CY-j-1,k-CZ]
  for(const f of CUBE){if(has(i+f.d[0],j+f.d[1],k+f.d[2]))continue
   const nn=rotN(f.n,o);if(nn[2]<=0.001)continue
   let col=shade(base,nn,c0,o.K??3)
   if(f.n[2]==1&&k==FRONT[j][i]&&o.face[i+","+j])col=o.face[i+","+j]
   const q=f.c.map(c=>proj([P[0]+c[0],P[1]+c[1],P[2]+c[2]])),rgb=rgbOf(col)
   tri(q[0],q[1],q[2],rgb);tri(q[0],q[2],q[3],rgb)}}
 outline(img,W,W)
 // shadow on the ground under the gem
 const g=cy0-(YB*Math.cos(rad(o.pitch)))*u+u*1.2,f=Math.max(.55,1-o.ty*.12)
 const bg=background(W,W,[W/2,g,8.5*u*f,2.2*u*f]);flatten(img,W,W,bg)
 const front=(X,Y)=>[W/2+X*u,cy0-((Y)*Math.cos(rad(o.pitch))-CZ*Math.sin(rad(o.pitch))+o.ty)*u]
 props(img,W,W,(o.props||[]).map(r=>{const [x,y]=front(r.x,r.y);return {x,y,w:Math.max(1,Math.round(r.w*u)),h:Math.max(1,Math.round(r.h*u)),c:r.c}}))
 return img}

// ---------- sprite stack: horizontal slices (one per pixel row of the art), stacked with a 1px offset ----------
function renderStack(o){
 const {W,R,cy0}=o,img=new ImageData(W,W),th=-rad(o.yaw),ct=Math.cos(th),st=Math.sin(th),ds=o.depthScale??1
 const c0=dot([0,0,1],L),ty=Math.round(o.ty*R)
 for(let j=ymax;j>=ymin;j--){const Lr=ymax-j
  // squash: thin slices out of the stack (sy<1) or repeat some (sy>1)
  const subs=Math.max(1,Math.round(R*o.sy)),base0=Math.round(Lr*R*o.sy)
  for(let sb=0;sb<subs;sb++){const off=base0+sb+ty
   for(let y=0;y<W;y++)for(let x=0;x<W;x++){
    const dx=(x+.5-W/2)/(R*o.sx),dy=(y+.5-(cy0-off))/(R*ds*o.sx)
    const uu=dx*ct+dy*st,vv=-dx*st+dy*ct,i=Math.floor(uu+CX),k=Math.floor(vv+CZ)
    if(!has(i,j,k))continue
    const v=key(i,j,k),n=NORMAL[v],a=rad(o.yaw),nn=[n[0]*Math.cos(a)+n[2]*Math.sin(a),n[1],-n[0]*Math.sin(a)+n[2]*Math.cos(a)]
    let col=shade(G[j][i],nn,c0,o.K??2.5)
    if(k==FRONT[j][i]&&o.face[i+","+j])col=o.face[i+","+j]
    setPx(img,W,x,y,col)}}}
 outline(img,W,W)
 const g=cy0+CZ*R*ds+R*1,f=Math.max(.55,1-o.ty*.12)
 const bg=background(W,W,[W/2,g,8*R*f,1.8*R*f]);flatten(img,W,W,bg)
 const front=(X,Y)=>[W/2+X*R,cy0-(Y-YB)*R*o.sy+CZ*R*ds-ty-R]
 props(img,W,W,(o.props||[]).map(r=>{const [x,y]=front(r.x,r.y);return {x,y,w:Math.max(1,Math.round(r.w*R)),h:Math.max(1,Math.round(r.h*R)),c:r.c}}))
 return img}

// ---------- animations: per-frame pose, style-agnostic ----------
const ease=x=>.5-.5*Math.cos(Math.PI*x)
const ANIMS={
 spin:{F:80,pose:f=>({yaw:f<10?0:360*ease((f-10)/70),face:FACES.open()})},
 spinlin:{F:72,pose:f=>({yaw:360*f/72,face:FACES.open()})},
 idle:{F:48,pose:f=>{const t=f/48;return {ty:.6*Math.sin(2*Math.PI*t),yaw:10*Math.sin(2*Math.PI*t),
  face:f==30||f==33?FACES.half():f==31||f==32?FACES.closed():FACES.open()}}},
 happy:{F:40,pose:f=>{const p=(f/20)%1,h=4*p*(1-p)*2.4,land=p<.06||p>.95
  const sy=land?.86:(p>.2&&p<.8?1.07:1),sx=1+(1-sy)*.7,pr=[]
  if(p>.3&&p<.7){for(const [x,y] of [[-11,6],[10,8]]){pr.push({x,y,w:1,h:1,c:SHINE});for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]])pr.push({x:x+a,y:y+b,w:1,h:1,c:"#b5f2e8"})}}
  return {ty:h,sy,sx,yaw:0,face:FACES.happy(),props:pr}}},
 think:{F:60,pose:f=>{const n=f<10?0:f<22?1:f<34?2:f<54?3:0,pr=[]
  for(let d=0;d<n;d++)pr.push({x:5+d*2.5,y:11+d*.8,w:1.2,h:1.2,c:SHINE})
  return {ty:.35*Math.sin(2*Math.PI*f/60),yaw:16+4*Math.sin(2*Math.PI*f/60),face:f>=40&&f<43?FACES.closed():FACES.up(),props:pr}}},
 oops:{F:48,pose:f=>{let ty=0,sy=1,face=FACES.open(),yaw=0,pr=[]
  if(f>=8&&f<20){const p=(f-8)/12;ty=4*p*(1-p)*2.6;sy=p<.5?1.12:1.04;face=FACES.wide()}
  else if(f>=20&&f<23){sy=.85;face=FACES.wide()}
  else if(f>=23&&f<38){face=FACES.wide();yaw=(f%4<2?1:-1)*7}
  else if(f>=38&&f<41)face=FACES.closed()
  else if(f>=41&&f<43)face=FACES.half()
  if(f>=9&&f<38){pr.push({x:7.5,y:12,w:1.2,h:3.2,c:"#ffd76a"},{x:7.5,y:7.8,w:1.2,h:1.2,c:"#ffd76a"})}
  return {ty,sy,sx:1+(1-sy)*.7,yaw,face,props:pr}}},
}
function frame(style,anim,f,P){const p={yaw:0,ty:0,sx:1,sy:1,roll:0,props:[],...ANIMS[anim].pose(f)}
 return style=="vox"?renderVox({W:P.W,u:P.u,cy0:P.cy0,pitch:P.pitch,K:P.K,...p}):renderStack({W:P.W,R:P.R,cy0:P.cy0,depthScale:P.ds,K:P.K,...p})}
