// Round 3: the companion cursor over a Vaultite note, three ways. Draws a transparent 1280x800 overlay per frame.
// Real cursor (plugins/core/companion/Cursor.tsx): 20px arrow path, tint fill + white 1.6 stroke, drop shadow; name flag
// left 13px / top 18px from the box, rounded-full, px 8, 11.5px semibold white, gap 4, dots mark (3px, 1s pulse, .15s
// stagger); thinking bobs (1.1s: translate(1,-3) rotate(-6deg)). Screenshot is 1440x900 logical, video 1280x800: K scales.
const K=1280/1440,FPS=30
const SKINS={vaulty:null,holo:["#fff3fc","#ffd3f1","#e9b8ff","#bfa8ff","#93b9ff","#72d5f2","#4f9fdc","#3c6fb3","#2d4c84"],
 term:["#6a7898","#525f7d","#414b65","#353d53","#2b3245","#232939","#1c212e","#161a24","#11141c"]}
const EYEMAP={term:{[EYE]:"#7dffb4",[SHINE]:"#d9ffe9"}}
const P={start:[1180,700],head:[366,294],selA:[410,317],selB:[494,317],crumb:[157,23]}
// what the agent targets, when
function target(t){if(t<.2)return P.start;if(t<2.5)return P.head;if(t<3.0)return P.selA;if(t<3.9){const q=(t-3)/.9;return [P.selA[0]+(P.selB[0]-P.selA[0])*q,P.selA[1]]}
 if(t<4.6)return P.selB;return P.crumb}
function state(t){if(t<1.3)return "reading";if(t<2.3)return "thinking";if(t<4.6)return "writing";if(t<5.95)return "reading";if(t<6.9)return "error";if(t<7.05)return "reading";return "done"}
function face(t,st){if(st=="thinking")return "up";if(st=="error")return "wide";if(st=="done")return t<9.3?"happy":"open"
 for(const b of [1.0,4.9])if(t>b&&t<b+.12)return "closed";if(t>3.4&&t<3.48)return "closed";return "open"}
const CLICKS=[2.3,3.0,5.95,7.05]
// critically damped spring toward the target (the app's CURSOR_SPRING is stiffness 380)
function path(T){const out=[];let x=P.start[0],y=P.start[1],vx=0,vy=0;const w=Math.sqrt(380)*.9,dt=1/240
 for(let i=0;i<=T*240;i++){const t=i*dt,[tx,ty]=target(t),ww=state(t)=="writing"?w*1.6:w
  const ax=ww*ww*(tx-x)-2*ww*vx,ay=ww*ww*(ty-y)-2*ww*vy;vx+=ax*dt;vy+=ay*dt;x+=vx*dt;y+=vy*dt
  if(i%(240/FPS)==0)out.push([x,y])}return out}

function sprite(pose,size,skin){const sk=SKINS[skin];const save=RAMP.slice();if(sk)RAMP.splice(0,RAMP.length,...sk)
 const tiny=size=="tiny",q={yaw:0,tyFrac:0,sx:1,sy:1,face:"open",clear:true,eyeMap:EYEMAP[skin],...pose,
  ...(tiny?{W:22,u:s,cy0:11.5,pitch:0}:{W:72,u:2*s,cy0:38,pitch:12})}
 const img=renderA(q);if(sk)RAMP.splice(0,RAMP.length,...save)
 const c=document.createElement("canvas");c.width=c.height=q.W;c.getContext("2d").putImageData(img,0,0);return c}

function rr(x,c,X,Y,W,H,r){x.beginPath();x.roundRect(X,Y,W,H,r);x.fillStyle=c;x.fill()}
function arrow(x,px,py,tint,bob){x.save();x.translate(px-3*K,py-2*K);x.scale(K,K)
 if(bob){const b=(1-Math.cos(2*Math.PI*bob))/2;x.translate(10,10);x.translate(1*b,-3*b);x.rotate(-6*b*Math.PI/180);x.translate(-10,-10)}
 x.shadowColor="rgba(0,0,0,.35)";x.shadowBlur=2;x.shadowOffsetY=1
 const p=new Path2D("M3 2.5 L16.5 9.2 L10.3 10.9 L7.6 16.8 Z");x.fillStyle=tint;x.fill(p);x.shadowColor="transparent";x.lineJoin="round";x.lineWidth=1.6;x.strokeStyle="#fff";x.stroke(p);x.restore()}
// the name flag: [face] name words mark
function flag(x,X,Y,{tint,name,words,mark,t,faceC}){x.save();x.translate(X,Y);x.scale(K,K)
 x.font="600 11.5px system-ui";const nw=x.measureText(name).width;x.font="500 11.5px system-ui";const ww=words?x.measureText(words).width:0
 const fw=faceC?18:0,mw=mark=="dots"?13:mark=="tick"?12:0,gaps=[fw,nw,ww,mw].filter(Boolean).length-1
 const W=8+(faceC?-4:0)+fw+nw+ww+mw+4*gaps+8,H=20
 x.shadowColor="rgba(0,0,0,.18)";x.shadowBlur=3;x.shadowOffsetY=1;rr(x,tint,0,0,W,H,H/2);x.shadowColor="transparent"
 let cx=faceC?4:8
 if(faceC){x.restore();x.save();x.imageSmoothingEnabled=false;x.drawImage(faceC,Math.round(X+(cx-3)*K),Math.round(Y+(H/2)*K-11));x.restore();x.save();x.translate(X,Y);x.scale(K,K);cx+=fw+4}
 x.fillStyle="#fff";x.textBaseline="middle";x.font="600 11.5px system-ui";x.fillText(name,cx,H/2+.5);cx+=nw+4
 if(words){x.globalAlpha=.85;x.font="500 11.5px system-ui";x.fillText(words,cx,H/2+.5);x.globalAlpha=1;cx+=ww+4}
 if(mark=="dots")for(let i=0;i<3;i++){const ph=((t-i*.15)%1+1)%1,a=ph<.4?.35+.65*(ph/.4):ph<.8?1-.65*((ph-.4)/.4):.35;x.globalAlpha=a;x.beginPath();x.arc(cx+1.5+i*5,H/2+.5,1.5,0,7);x.fill()}
 if(mark=="tick"){x.globalAlpha=1;x.strokeStyle="#fff";x.lineWidth=3*12/24;x.lineCap="round";x.lineJoin="round";x.beginPath();x.moveTo(cx+12*4/24,H/2-6+12*12/24);x.lineTo(cx+12*9/24,H/2-6+12*17/24);x.lineTo(cx+12*20/24,H/2-6+12*6/24);x.stroke()}
 x.restore();return W*K}
const WORDS={reading:"reading",thinking:"thinking",writing:"writing",error:"couldn't open it",done:"opened Vaultite"}
const MARK={reading:"dots",thinking:"dots",writing:null,error:null,done:"tick"}

function frameAt(mode,skin,t,pos,label){const c=document.createElement("canvas");c.width=1280;c.height=800;const x=c.getContext("2d")
 const st=state(t),fc=face(t,st),[px,py]=pos,teal=skin=="holo"?"#7b6fd6":skin=="term"?"#2b3245":"#23998b",tint=mode==1?"#fe8019":teal,name=mode==1?"Claude":"Vaulty"
 const fadeIn=Math.min(1,t/.3)
 // selection while it writes, then fades
 if(t>3.0&&t<5.0){const q=Math.min(1,(t-3)/.9),a=t<4.6?1:1-(t-4.6)/.4;x.fillStyle=`rgba(131,165,152,${.38*a})`;x.fillRect(P.selA[0],P.selA[1]-11,(P.selB[0]-P.selA[0])*q,22)}
 // hover on the breadcrumb
 if(t>5.5&&t<8.2){const a=Math.min(1,(t-5.5)/.2)*(t>7.9?1-(t-7.9)/.3:1);rr(x,`rgba(235,219,178,${.10*a})`,134,12,50,22,6)}
 // clicks: a ring at the real click point
 for(const ct of CLICKS)if(t>=ct&&t<ct+.4){const q=(t-ct)/.4;x.beginPath();x.arc(...target(ct),4+12*q,0,7);x.strokeStyle=ct==5.95?`rgba(251,73,52,${.8*(1-q)})`:`rgba(235,219,178,${.7*(1-q)})`;x.lineWidth=1.5;x.stroke()}
 x.globalAlpha=fadeIn
 const bob=st=="thinking"?((t-1.3)/1.1)%1:0
 if(mode==1||mode==3){
  const big=mode==3&&t>7.3&&t<9.25
  arrow(x,px,py,tint,bob)
  if(big){// the flag's face grows into the full sprite, plays happy, shrinks back
   const lt=t-7.3,grow=Math.min(1,lt/.25),shrink=t>9.0?Math.max(0,1-(t-9.0)/.25):1,e=v=>1-Math.pow(1-v,3),k=e(grow)*shrink
   const fr=Math.floor(Math.max(0,lt-.2)*20)%40,spr=sprite({...ANIM2.happy.pose(fr,"A"),face:"happy"},"big",skin)
   const fx=px+(10+4+9)*K,fy=py+(16+10)*K,tx=px+84,ty=py<220?py+125:py-60,S=3*(16/32+(1-16/32)*k)
   const cx=fx+(tx-fx)*k,cy=fy+(ty-fy)*k;x.imageSmoothingEnabled=false;x.drawImage(spr,Math.round(cx-36*S),Math.round(cy-38*S),Math.round(72*S),Math.round(72*S))
   if(k<.35)flag(x,px+10*K,py+16*K,{tint,name,words:WORDS[st],mark:MARK[st],t,faceC:mode==3?sprite({face:fc},"tiny",skin):null})
  }else flag(x,px+10*K,py+16*K,{tint,name,words:WORDS[st],mark:MARK[st],t,faceC:mode==3?sprite({face:fc},"tiny",skin):null})
 }else{// sprite only: the gem is the pointer (centre on the point, as a sprite cursor would be)
  let ty=0,sy=1,sx=1;for(const ct of CLICKS)if(t>=ct&&t<ct+.15){sy=.8;sx=1.15}
  if(st=="error"){const q=(t-5.95)/.5;if(q<1)ty=4*q*(1-q)*.25}
  let pose={face:fc,tyFrac:ty,sy,sx};if(st=="done"&&t<9.3)pose={...ANIM2.happy.pose(Math.floor((t-7.05)*20)%40,"A"),face:"happy",spark:[]}
  const bobY=st=="thinking"?Math.round(Math.sin(2*Math.PI*bob)*1):0
  const spr=sprite(pose,"tiny",skin);x.imageSmoothingEnabled=false;x.drawImage(spr,Math.round(px-33),Math.round(py-35+bobY*3),66,66)
  flag(x,px+30,py+22,{tint,name,words:WORDS[st],mark:MARK[st],t})}
 x.globalAlpha=1
 if(label){x.font="600 15px system-ui";const w=x.measureText(label).width+28;rr(x,"rgba(20,22,23,.92)",640-w/2,752,w,30,15);x.fillStyle="#ebdbb2";x.textBaseline="middle";x.textAlign="center";x.fillText(label,640,767.5)}
 return c}
