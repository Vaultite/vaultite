// Vaulty gem: the 28x28 pixel art from faces/final.html, extruded into a small bevelled voxel model.
const F={tl:[[95,150],[150,98],[218,103],[207,140],[108,165]],top:[[218,103],[378,123],[422,180],[330,245],[237,166],[207,140]],
left:[[82,175],[95,150],[108,165],[130,262],[152,352],[97,350]],ctr:[[108,165],[207,140],[237,166],[330,245],[318,328],[152,352],[130,262]],
right:[[422,180],[430,226],[390,327],[318,328],[330,245]],bd:[[152,352],[318,328],[178,413]],bot:[[318,328],[390,327],[349,363],[178,413]],
bl:[[97,350],[152,352],[178,413],[110,382]]}
const OUT=[[82,175],[95,150],[150,98],[218,103],[378,123],[422,180],[430,226],[390,327],[349,363],[178,413],[110,382],[97,350]]
const inP=(x,y,p)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const [xi,yi]=p[i],[xj,yj]=p[j];if(((yi>y)!=(yj>y))&&(x<(xj-xi)*(y-yi)/(yj-yi)+xi))c=!c}return c}
const N=28,s=16/348,ox=(N-348*s)/2-82*s,oy=(N-315*s)/2-98*s+.5
// ramp light -> dark; the 2D art uses indices 1..6
const RAMP=["#e4fbf6","#b5f2e8","#7fe7d8","#3fcfbc","#2fb8a6","#23998b","#1a7d71","#14625a","#0f4b45"]
const FACET={tl:1,left:2,top:3,ctr:3,bl:4,right:5,bot:5,bd:6}
const BG="#10232a",OUTLINE="#061014",EYE="#0b1a1f",SHINE="#ffffff",SHADOW="#0a181d"
const G=[...Array(N)].map(()=>Array(N).fill(null))
for(let j=0;j<N;j++)for(let i=0;i<N;i++){const X=(i+.5-ox)/s,Y=(j+.5-oy)/s;if(inP(X,Y,OUT)){const k=Object.keys(F).find(k=>inP(X,Y,F[k]))||"ctr";G[j][i]=FACET[k]}}
for(let pass=0;pass<2;pass++)for(let j=0;j<N;j++)for(let i=0;i<N;i++){if(G[j][i]!=null&&[[1,0],[-1,0],[0,1],[0,-1]].filter(([a,b])=>G[j+b]?.[i+a]!=null).length<=1)G[j][i]=null}
let xmin=99,xmax=-1,ymin=99,ymax=-1
for(let j=0;j<N;j++)for(let i=0;i<N;i++)if(G[j][i]!=null){xmin=Math.min(xmin,i);xmax=Math.max(xmax,i);ymin=Math.min(ymin,j);ymax=Math.max(ymax,j)}
// distance to the silhouette edge (4-neighbour), 1 on the rim
const DIST=[...Array(N)].map((_,j)=>Array(N).fill(0).map((_,i)=>G[j][i]!=null?99:0))
for(let it=0;it<6;it++)for(let j=0;j<N;j++)for(let i=0;i<N;i++)if(DIST[j][i]){const m=Math.min(...[[1,0],[-1,0],[0,1],[0,-1]].map(([a,b])=>DIST[j+b]?.[i+a]??0));DIST[j][i]=Math.min(DIST[j][i],m+1)}
const D=8 // depth in voxels, k=D-1 is the front
const HALF=(typeof HALFO!="undefined"?HALFO:[0,1.5,2.5,3.5,4])
const VOX=new Set(),key=(i,j,k)=>i+","+j+","+k
const has=(i,j,k)=>VOX.has(key(i,j,k))
for(let j=0;j<N;j++)for(let i=0;i<N;i++){const d=DIST[j][i];if(!d)continue;const h=HALF[Math.min(d,4)];for(let k=0;k<D;k++)if(Math.abs(k+.5-D/2)<=h)VOX.add(key(i,j,k))}
const FRONT=[...Array(N)].map((_,j)=>Array(N).fill(-1).map((_,i)=>{for(let k=D-1;k>=0;k--)if(has(i,j,k))return k;return -1}))
const CX=(xmin+xmax+1)/2,CY=(ymin+ymax+1)/2,CZ=D/2
// smooth-ish normal per voxel from empty neighbours (for the sprite stack)
const NORMAL={}
for(const v of VOX){const [i,j,k]=v.split(",").map(Number);let nx=0,ny=0,nz=0
 for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(let c=-1;c<=1;c++){if(!a&&!b&&!c)continue;if(!has(i+a,j+b,k+c)){nx+=a;ny-=b;nz+=c}}
 const l=Math.hypot(nx,ny,nz);NORMAL[v]=l?[nx/l,ny/l,nz/l]:[0,1,0]}

// ---- faces: what's drawn on the front of the gem, in 28-grid cells -> colour ----
function eyesOpen(dx=0,dy=0,o={}){const m={};for(const ex of [11,14]){for(let a=0;a<2;a++)for(let b=0;b<3;b++)m[(ex+a+dx)+","+(14+b+dy)]=EYE;m[(ex+1+dx)+","+(14+dy)]=SHINE}return m}
function eyesHalf(){const m={};for(const ex of [11,14])for(let a=0;a<2;a++){m[(ex+a)+",15"]=EYE;m[(ex+a)+",16"]=EYE}return m}
function eyesClosed(){const m={};for(const ex of [11,14])for(let a=0;a<2;a++)m[(ex+a)+",16"]=EYE;return m}
function eyesHappy(){const m={};for(const ex of [10,14]){m[(ex)+",16"]=EYE;m[(ex+1)+",15"]=EYE;m[(ex+2)+",16"]=EYE;}return m}
function eyesWide(){const m=eyesOpen(0,-1);m["13,18"]=EYE;m["13,19"]=EYE;return m}
const FACES={open:()=>eyesOpen(),half:eyesHalf,closed:eyesClosed,happy:eyesHappy,up:()=>eyesOpen(1,-1),wide:eyesWide}

const hex=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)]
const RGB=Object.fromEntries([...RAMP,BG,OUTLINE,EYE,SHINE,SHADOW,"#ffd76a","#fff4c2"].map(h=>[h,hex(h)]))
const rgbOf=h=>RGB[h]||(RGB[h]=hex(h))
// light from the top-left front, like the 2D art
const L=(()=>{const v=[-0.45,0.7,0.55],l=Math.hypot(...v);return v.map(x=>x/l)})()
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
function shade(base,n,c0,K=3){const sh=Math.round((c0-dot(n,L))*K);return RAMP[Math.max(0,Math.min(RAMP.length-1,base+sh))]}

// native-resolution helpers
function outline(img,W,H,bg){const d=img.data,isBg=(x,y)=>{const o=(y*W+x)*4;return d[o+3]===0};const out=[]
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){if(!isBg(x,y))continue;if([[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>x+a>=0&&y+b>=0&&x+a<W&&y+b<H&&!isBg(x+a,y+b)))out.push([x,y])}
 for(const [x,y] of out){const o=(y*W+x)*4,c=rgbOf(OUTLINE);d[o]=c[0];d[o+1]=c[1];d[o+2]=c[2];d[o+3]=255}}
function flatten(img,W,H,under){const d=img.data,u=under.data;for(let p=0;p<W*H*4;p+=4){if(!d[p+3]){d[p]=u[p];d[p+1]=u[p+1];d[p+2]=u[p+2];d[p+3]=255}}}
function setPx(img,W,x,y,h){x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=W||y>=img.height)return;const o=(y*W+x)*4,c=rgbOf(h);img.data[o]=c[0];img.data[o+1]=c[1];img.data[o+2]=c[2];img.data[o+3]=255}
function background(W,H,shadow){const img=new ImageData(W,H);const c=rgbOf(BG);for(let p=0;p<W*H*4;p+=4){img.data[p]=c[0];img.data[p+1]=c[1];img.data[p+2]=c[2];img.data[p+3]=255}
 if(shadow){const [sx,sy,rx,ry]=shadow;for(let y=0;y<H;y++)for(let x=0;x<W;x++){const q=((x+.5-sx)/rx)**2+((y+.5-sy)/ry)**2;if(q<=1)setPx(img,W,x,y,SHADOW)}}
 return img}
// little pixel props drawn in screen space: list of {x,y,w,h,c}; get an outline of their own
function props(img,W,H,list){if(!list.length)return;const p=new ImageData(W,H);for(const r of list)for(let a=0;a<r.w;a++)for(let b=0;b<r.h;b++)setPx(p,W,r.x+a,r.y+b,r.c);outline(p,W,H);
 for(let q=0;q<W*H*4;q+=4)if(p.data[q+3]){img.data[q]=p.data[q];img.data[q+1]=p.data[q+1];img.data[q+2]=p.data[q+2];img.data[q+3]=255}}
