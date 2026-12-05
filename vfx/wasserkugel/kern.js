// Wasserkugel-Labor (eigener Code des Auftraggebers, MLS-MPM nach Hu et al. 2018 und dem Vorbild matsuoka-601/Splash und WaterBall, MIT, siehe LICENSE).
// ERZEUGT von bauen.mjs aus planet-3d-labor/wasserkugel-labor/index.html – Zeilen unverändert, Änderungen dort als Ersetzungen.
import { W_COMMON, W_PLAN, W_SIM, W_CAST, W_ADV, W_R, W_SHADE, W_DEPTH, W_ABS, W_SPLAT, W_TRC, W_LV, W_FS, W_BIL, W_COMP, W_FINAL, W_EG } from './shader.js';

/** Eine Wasserkugel-Instanz: T = Stufe (Teilchen, Gitter, Auflösung), OUT = {cw,ch} Bildgröße. Rückgabe: Zustand und Schritt-/Zeichenfunktionen. */
export async function baueKern(device, T, OUT) {
const qs = new URLSearchParams(''), TEST = false, toast = () => {}, buildUI = () => {}, FMT = 'rgba16float', canvas = {};
const G=T.G, MAXT=T.nt, MAXP=T.n, PPC=4, SP=Math.pow(PPC,-1/3), PW=24;
let view,proj,iv,ip,eye,push=null;
// ---------------- Puffer, Pipelines ----------------
// ---------------- Puffer ----------------
const pBuf=device.createBuffer({size:MAXP*PW*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});
const gBuf=device.createBuffer({size:G*G*G*8*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
const sBuf=device.createBuffer({size:64,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});
const shBuf=device.createBuffer({size:MAXP*8,usage:GPUBufferUsage.STORAGE});
const uBuf=device.createBuffer({size:17*16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
const rBuf=device.createBuffer({size:64*4+16*16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
const dirX=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
const dirY=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
const dirMX=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
const dirMY=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
const volTex=device.createTexture({size:[G,G,G],dimension:'3d',format:'rgba16float',usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING});
const velTex=device.createTexture({size:[G,G,G],dimension:'3d',format:'rgba16float',usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC});
const tBuf=device.createBuffer({size:MAXT*16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});
const linS=device.createSampler({magFilter:'linear',minFilter:'linear',addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge',addressModeW:'clamp-to-edge'});
const UF=new Float32Array(17*4), RF=new Float32Array(64+16*4);

// ---------------- Pipelines ----------------
async function mod(code,label){const m=device.createShaderModule({code,label});const ci=await m.getCompilationInfo();for(const x of ci.messages)if(x.type==='error'){console.error(label+': '+x.message+' @'+x.lineNum+':'+x.linePos+'  '+code.split('\n')[x.lineNum-1]);}return m;}
const mAdv=await mod(W_ADV,'adv'),mSim=await mod(W_SIM,'sim'), mCast=await mod(W_CAST,'cast'), mShade=await mod(W_SHADE,'shade');
const mLv=await mod(W_LV,'lv'),mTrc=await mod(W_TRC,'trc'),mDepth=await mod(W_DEPTH,'depth'), mAbs=await mod(W_ABS,'abs'), mSplat=await mod(W_SPLAT,'splat'), mBil=await mod(W_BIL,'bil'), mComp=await mod(W_COMP,'comp'), mFin=await mod(W_FINAL,'final');
const cp=(m,e)=>device.createComputePipeline({layout:'auto',compute:{module:m,entryPoint:e}});
const P_adv=cp(mAdv,'adv'),P_vort=cp(mSim,'vort'),P_conf=cp(mSim,'conf'),P_inject=cp(mSim,'inject'),P_reduce=cp(mSim,'reduce'),P_p2g1=cp(mSim,'p2g1'),P_p2g2=cp(mSim,'p2g2'),P_grid=cp(mSim,'grid'),P_g2p=cp(mSim,'g2p'),P_cast=cp(mCast,'castv'),P_shade=cp(mShade,'shade');
const bg=(p,ents)=>device.createBindGroup({layout:p.getBindGroupLayout(0),entries:ents.map((r,i)=>r==null?null:({binding:r[0],resource:r[1]})).filter(Boolean)});
const B=b=>({buffer:b});
const BG_reduce=bg(P_reduce,[[0,B(uBuf)],[1,B(pBuf)],[3,B(sBuf)]]);
const BG_inject=bg(P_inject,[[0,B(uBuf)],[1,B(pBuf)]]);
const vBuf=device.createBuffer({size:G*G*G*16,usage:GPUBufferUsage.STORAGE});
const BG_vort=bg(P_vort,[[0,B(uBuf)],[2,B(gBuf)],[4,B(vBuf)]]);
const BG_conf=bg(P_conf,[[0,B(uBuf)],[2,B(gBuf)],[4,B(vBuf)]]);
const BG_p2g1=bg(P_p2g1,[[0,B(uBuf)],[1,B(pBuf)],[2,B(gBuf)]]);
const BG_p2g2=bg(P_p2g2,[[0,B(uBuf)],[1,B(pBuf)],[2,B(gBuf)]]);
const BG_grid=bg(P_grid,[[0,B(uBuf)],[2,B(gBuf)],[3,B(sBuf)]]);
const BG_g2p=bg(P_g2p,[[0,B(uBuf)],[1,B(pBuf)],[2,B(gBuf)]]);
const BG_adv=bg(P_adv,[[0,B(uBuf)],[1,B(tBuf)],[2,velTex.createView()],[3,linS]]);
const BG_cast=bg(P_cast,[[0,B(uBuf)],[1,B(gBuf)],[2,volTex.createView()],[3,velTex.createView()]]);
const BG_shade=bg(P_shade,[[0,B(rBuf)],[1,B(pBuf)],[2,volTex.createView()],[3,linS],[4,B(shBuf)]]);
const add={color:{srcFactor:'one',dstFactor:'one',operation:'add'},alpha:{srcFactor:'one',dstFactor:'one',operation:'add'}};
const rp=(m,fmt,extra={})=>device.createRenderPipeline({layout:'auto',vertex:{module:m,entryPoint:'vs'},fragment:{module:m,entryPoint:'fs',targets:[{format:fmt,blend:extra.blend}]},primitive:{topology:'triangle-list'},depthStencil:extra.depth});
const P_depth=rp(mDepth,'r32float',{depth:{format:'depth32float',depthWriteEnabled:true,depthCompare:'less'}});
const P_abs=rp(mAbs,'rgba16float',{blend:add});
const P_splat=rp(mSplat,'rgba16float',{blend:add});
const P_bil=rp(mBil,'r32float');
const P_lv=device.createComputePipeline({layout:'auto',compute:{module:mLv,entryPoint:'lv'}});
const ltvTex=device.createTexture({size:[G,G,G],dimension:'3d',format:'rgba16float',usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING});
const BG_lv=bg(P_lv,[[0,B(rBuf)],[1,volTex.createView()],[2,linS],[3,ltvTex.createView()]]);
const EGON=qs.get('eg')==='1';
const t3=f=>device.createTexture({size:[G,G,G],dimension:'3d',format:f,usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST});
const gV0=t3('rgba16float'),gV1=t3('rgba16float'),gW=t3('rgba16float'),gP0=t3('r32float'),gP1=t3('r32float'),gD=t3('r32float'),gS0=t3('rgba16float'),gS1=t3('rgba16float'),gS2=t3('rgba16float'),gS3=t3('rgba16float');
const euF=device.createBuffer({size:64,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),euB=device.createBuffer({size:64,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
const mEG=await mod(W_EG,'eg');const ec=e=>device.createComputePipeline({layout:'auto',compute:{module:mEG,entryPoint:e}});
const pE={mark:ec('egMark'),init:ec('egInit'),adv:ec('egAdv'),curl:ec('egCurl'),conf:ec('egConf'),div:ec('egDiv'),jac:ec('egJac'),proj:ec('egProj'),step:ec('egStep'),corr:ec('egCorr')};
const V=t=>t.createView();
const gE={init:bg(pE.init,[[0,B(euF)],[5,V(gS0)]]),
  adv:bg(pE.adv,[[0,B(euF)],[1,linS],[2,V(volTex)],[3,V(velTex)],[4,V(gV0)],[5,V(gV1)],[8,V(gS0)]]),
  curl:bg(pE.curl,[[0,B(euF)],[4,V(gV1)],[5,V(gW)]]),
  conf:bg(pE.conf,[[0,B(euF)],[2,V(volTex)],[4,V(gV1)],[5,V(gV0)],[6,V(gW)]]),
  div:bg(pE.div,[[0,B(euF)],[2,V(volTex)],[3,V(velTex)],[4,V(gV0)],[7,V(gD)]]),
  j01:bg(pE.jac,[[0,B(euF)],[2,V(volTex)],[6,V(gP0)],[7,V(gP1)],[8,V(gD)]]),j10:bg(pE.jac,[[0,B(euF)],[2,V(volTex)],[6,V(gP1)],[7,V(gP0)],[8,V(gD)]]),
  proj:bg(pE.proj,[[0,B(euF)],[2,V(volTex)],[3,V(velTex)],[4,V(gV0)],[5,V(gV1)],[6,V(gP0)]]),
  fwd:bg(pE.step,[[0,B(euF)],[1,linS],[4,V(gS0)],[5,V(gS1)],[6,V(gV1)]]),back:bg(pE.step,[[0,B(euB)],[1,linS],[4,V(gS1)],[5,V(gS2)],[6,V(gV1)]]),
  corr:bg(pE.corr,[[0,B(euF)],[1,linS],[2,V(volTex)],[4,V(gS0)],[5,V(gS3)],[6,V(gV1)],[8,V(gS2)]])};
const tBufG=device.createBuffer({size:Math.floor(MAXT/2)*16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
gE.mark=bg(pE.mark,[[0,B(euF)],[1,linS],[4,V(gV1)],[9,B(tBufG)]]);
const tfB0=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),tfB1=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
device.queue.writeBuffer(tfB1,0,new Float32Array([1,0,0,0]));
function egReset(){const z=(t,bpp)=>{const bpr=G*bpp;const a=new Uint8Array(bpr*G);for(let k=0;k<G;k++)device.queue.writeTexture({texture:t,origin:[0,0,k]},a,{bytesPerRow:bpr,rowsPerImage:G},[G,G,1]);};
  for(const t of [gV0,gV1,gS0,gS1,gS2,gS3])z(t,8);for(const t of [gP0,gP1,gD])z(t,4);S.egInit=true;}
const P_trc=device.createRenderPipeline({layout:'auto',vertex:{module:mTrc,entryPoint:'vs'},fragment:{module:mTrc,entryPoint:'fs',targets:[{format:'rgba16float',blend:add}]},primitive:{topology:'triangle-list'}});
const P_depthM=device.createRenderPipeline({layout:'auto',vertex:{module:mDepth,entryPoint:'vsM'},fragment:{module:mDepth,entryPoint:'fs',targets:[{format:'r32float'}]},primitive:{topology:'triangle-list'},depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'less'}});
const P_comp=rp(mComp,'rgba16float');
const P_fin=rp(mFin,FMT);
let RT=null;
function makeRT(){
  const cw=OUT.cw, ch=OUT.ch;   // ÄNDERUNG: Größe von der Karte statt Canvas
  const w=Math.max(2,Math.floor(cw*T.rs)), h=Math.max(2,Math.floor(ch*T.rs));
  const hw=Math.max(2,Math.floor(w/2)), hh=Math.max(2,Math.floor(h/2));
  const tx=(W,H,f,u)=>device.createTexture({size:[W,H],format:f,usage:u});
  const RA=GPUTextureUsage.RENDER_ATTACHMENT, TB=GPUTextureUsage.TEXTURE_BINDING;
  RT?.list?.forEach(t=>t.destroy());
  const r={w,h,hw,hh,cw,ch};
  const CS=GPUTextureUsage.COPY_SRC; r.dRaw=tx(w,h,'r32float',RA|TB|CS); r.dTmp=tx(w,h,'r32float',RA|TB); r.dF=tx(w,h,'r32float',RA|TB|CS);
  r.zb=tx(w,h,'depth32float',RA); r.abs=tx(hw,hh,'rgba16float',RA|TB|CS); r.spl=tx(w,h,'rgba16float',RA|TB|CS); r.hdr=tx(w,h,'rgba16float',RA|TB|CS);
  r.dM=tx(w,h,'r32float',RA|TB); r.dMT=tx(w,h,'r32float',RA|TB); r.dMF=tx(w,h,'r32float',RA|TB);
  r.trc=tx(hw,hh,'rgba16float',RA|TB|CS);
  r.out=tx(w,h,'rgba16float',RA|TB);   // ÄNDERUNG: Ausgabe der Karte (transparent)
  r.list=[r.out,r.dRaw,r.dTmp,r.dF,r.zb,r.abs,r.spl,r.hdr,r.dM,r.dMT,r.dMF,r.trc];
  r.bgTrc=bg(P_trc,[[0,B(rBuf)],[1,B(tBuf)],[2,volTex.createView()],[3,linS],[4,r.dF.createView()],[5,ltvTex.createView()],[6,B(tfB0)],[7,gS0.createView()]]);
  r.trc2=tx(hw,hh,'rgba16float',RA|TB);r.bgTrcG=bg(P_trc,[[0,B(rBuf)],[1,B(tBufG)],[2,volTex.createView()],[3,linS],[4,r.dF.createView()],[5,ltvTex.createView()],[6,B(tfB1)],[7,gS0.createView()]]);
  r.bgDepthM=bg(P_depthM,[[0,B(rBuf)],[1,B(pBuf)]]);
  r.bgDepth=bg(P_depth,[[0,B(rBuf)],[1,B(pBuf)]]);
  r.bgAbs=bg(P_abs,[[0,B(rBuf)],[1,B(pBuf)]]);
  r.bgSplat=bg(P_splat,[[0,B(rBuf)],[1,B(pBuf)],[2,B(shBuf)]]);
  r.bgBx=bg(P_bil,[[0,B(rBuf)],[1,r.dRaw.createView()],[2,B(dirX)]]);
  r.bgBy=bg(P_bil,[[0,B(rBuf)],[1,r.dTmp.createView()],[2,B(dirY)]]);
  r.bgMx=bg(P_bil,[[0,B(rBuf)],[1,r.dM.createView()],[2,B(dirMX)]]);
  r.bgMy=bg(P_bil,[[0,B(rBuf)],[1,r.dMT.createView()],[2,B(dirMY)]]);
  r.bgComp=bg(P_comp,[[0,B(rBuf)],[1,r.dF.createView()],[2,r.abs.createView()],[3,r.spl.createView()],[4,linS],[5,r.dMF.createView()],[6,volTex.createView()],[7,r.trc.createView()],[8,ltvTex.createView()],[9,gS0.createView()],[10,r.trc2.createView()]]);
  r.bgFin=bg(P_fin,[[0,B(rBuf)],[1,r.hdr.createView()],[2,linS]]);
  RT=r;
  device.queue.writeBuffer(dirX,0,new Float32Array([1,0,Math.round(24*T.rs+3),0]));
  device.queue.writeBuffer(dirY,0,new Float32Array([0,1,Math.round(24*T.rs+3),0]));
  device.queue.writeBuffer(dirMX,0,new Float32Array([1,0,Math.round(40*T.rs+4),2.6]));device.queue.writeBuffer(dirMY,0,new Float32Array([0,1,Math.round(40*T.rs+4),2.6]));
}
makeRT();
// ---------------- Mathe ----------------
const persp=(fy,a,n,f)=>{const t=1/Math.tan(fy/2);return [t/a,0,0,0, 0,t,0,0, 0,0,f/(n-f),-1, 0,0,n*f/(n-f),0];};
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]], crs=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]], nrm=a=>{const l=Math.hypot(...a)||1;return a.map(x=>x/l);}, dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function lookAt(e,c,u){const z=nrm(sub(e,c)),x=nrm(crs(u,z)),y=crs(z,x);return [x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0, -dot(x,e),-dot(y,e),-dot(z,e),1];}
function inv4(m){const a=m,o=new Array(16);
  const b00=a[0]*a[5]-a[1]*a[4],b01=a[0]*a[6]-a[2]*a[4],b02=a[0]*a[7]-a[3]*a[4],b03=a[1]*a[6]-a[2]*a[5],b04=a[1]*a[7]-a[3]*a[5],b05=a[2]*a[7]-a[3]*a[6],b06=a[8]*a[13]-a[9]*a[12],b07=a[8]*a[14]-a[10]*a[12],b08=a[8]*a[15]-a[11]*a[12],b09=a[9]*a[14]-a[10]*a[13],b10=a[9]*a[15]-a[11]*a[13],b11=a[10]*a[15]-a[11]*a[14];
  const d=1/(b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06);
  o[0]=(a[5]*b11-a[6]*b10+a[7]*b09)*d;o[1]=(a[2]*b10-a[1]*b11-a[3]*b09)*d;o[2]=(a[13]*b05-a[14]*b04+a[15]*b03)*d;o[3]=(a[10]*b04-a[9]*b05-a[11]*b03)*d;
  o[4]=(a[6]*b08-a[4]*b11-a[7]*b07)*d;o[5]=(a[0]*b11-a[2]*b08+a[3]*b07)*d;o[6]=(a[14]*b02-a[12]*b05-a[15]*b01)*d;o[7]=(a[8]*b05-a[10]*b02+a[11]*b01)*d;
  o[8]=(a[4]*b10-a[5]*b08+a[7]*b06)*d;o[9]=(a[1]*b08-a[0]*b10-a[3]*b06)*d;o[10]=(a[12]*b04-a[13]*b02+a[15]*b00)*d;o[11]=(a[9]*b02-a[8]*b04-a[11]*b00)*d;
  o[12]=(a[5]*b07-a[4]*b09-a[6]*b06)*d;o[13]=(a[0]*b09-a[1]*b07+a[2]*b06)*d;o[14]=(a[13]*b01-a[12]*b03-a[14]*b00)*d;o[15]=(a[8]*b03-a[9]*b01+a[10]*b00)*d;return o;}
// ---------------- Zustand ----------------
const C0=[G/2,G/2,G/2];
const S={ambK:1,airK:1,markK:1.2,glowK:1,egEps:.35,egBuoy:.09,egCool:.03,egDust:.4,egHeat:.25,egJac:24,rm:+(qs.get('m')||1),scene:'milchtee',mode:0,N:0,time:0,paused:false,dt:.22,k:60,coh:0,visc:.06,oilVisc:.35,rockVisc:.25,demix:0,diff:.004,grav:0,cen:.003,stir:false,Gg:0,heat:0,cool:0,R0:1,R1:1,
  milkM:1.06, tea:1.0, exposure:1.0, cupR:0,cupY0:0,cupH:0,cupW:1.6, pour:null, queue:[], sunI:1, L:[0,1,0], sunC:[1,1,1], amb:[.1,.1,.1], milkExt:1.6, oilIf:1.2, rockExt:3.0, wab:[.012,.0045,.0022], wabS:1, spoon:0};
const cam={yaw:.6,pitch:.18,dist:110,tgt:[...C0],fov:38*Math.PI/180,auto:true};
const scratch=new ArrayBuffer(Math.ceil(MAXP*0.86)*PW*4);
const sf=new Float32Array(scratch), su=new Uint32Array(scratch);
function put(i,x,y,z,vx,vy,vz,k,milk,tea,T,m,b){const o=i*PW;sf[o]=x;sf[o+1]=y;sf[o+2]=z;su[o+3]=k;sf[o+4]=vx;sf[o+5]=vy;sf[o+6]=vz;su[o+7]=b;sf[o+8]=milk;sf[o+9]=tea;sf[o+10]=T;sf[o+11]=m;for(let j=12;j<24;j++)sf[o+j]=0;}
function flush(c){if(!c)return 0;const room=MAXP-S.N;c=Math.min(c,room);if(c<=0)return 0;device.queue.writeBuffer(pBuf,S.N*PW*4,scratch,0,c*PW*4);S.N+=c;return c;}
let seed=1;const rnd=()=>{seed=(seed*16807)%2147483647;return (seed-1)/2147483646;};
const MAT={water:{k:0,milk:0,tea:0,m:1,col:'#9fd6ff'},tea:{k:0,milk:0,tea:1,m:1,col:'#7a3a12'},milk:{k:0,milk:1,tea:0,m:1.06,col:'#f4efe6'},oil:{k:1,milk:0,tea:0,m:.9,col:'#e8c35a'}};
function matOf(n){const a=MAT[n];return {...a,m:n==='milk'?S.milkM:a.m,tea:n==='tea'?S.tea:a.tea};}
// Kugel aus Gitter-Teilchen (Abstand SP, leicht verrauscht)
function sphere(c,R,v,fn,body=0,maxc=1e9){let i=0;const s=SP,j=.18*s;const cap=Math.min(maxc,scratch.byteLength/(PW*4),MAXP-S.N);
  for(let x=-R;x<=R;x+=s)for(let y=-R;y<=R;y+=s)for(let z=-R;z<=R;z+=s){const r2=x*x+y*y+z*z;if(r2>R*R)continue;if(i>=cap)break;
    const px=c[0]+x+(rnd()-.5)*j,py=c[1]+y+(rnd()-.5)*j,pz=c[2]+z+(rnd()-.5)*j;const a=fn(x,y,z,Math.sqrt(r2)/R);if(!a)continue;
    put(i++,px,py,pz,v[0]+(a.w?a.w[0]:0),v[1]+(a.w?a.w[1]:0),v[2]+(a.w?a.w[2]:0),a.k,a.milk||0,a.tea||0,a.T||0,a.m,body);}
  return flush(i);}
const radiusFor=n=>Math.cbrt(n/PPC*3/(4*Math.PI));
// ---- Marker (passive Farbteilchen): q pro Physikteilchen, Ringpuffer
const TQ=Math.max(4,Math.floor(MAXT/(MAXP*0.4)));
function emitT(n,gen,kind){if(n<=0)return;n=Math.min(n,MAXT);const a=new Float32Array(n*4);for(let i=0;i<n;i++){const p=gen();a[i*4]=p[0];a[i*4+1]=p[1];a[i*4+2]=p[2];a[i*4+3]=p.length>3?p[3]:kind;}
  let w=S.NTw||0,o=0;while(o<n){const c=Math.min(n-o,MAXT-w);device.queue.writeBuffer(tBuf,w*16,a,o*4,c*4);o+=c;w=(w+c)%MAXT;}
  S.NTw=w;S.NT=Math.min(MAXT,(S.NT||0)+n);S.Vt=1/PPC/TQ;}
function emitSphereT(c,R,np,kind){emitT(np*TQ,()=>{let x,y,z;do{x=rnd()*2-1;y=rnd()*2-1;z=rnd()*2-1;}while(x*x+y*y+z*z>1);return [c[0]+x*R,c[1]+y*R,c[2]+z*R];},kind);}
const TKIND={milk:1,oil:2};
function shootBall(name,frac,dir,speed){const a=matOf(name);const n=Math.floor(MAXP*frac);const room=MAXP-S.N;if(room<1500){toast('Teilchen-Budget voll – Szene neu starten');return;}
  const R=radiusFor(Math.min(n,room));const d=nrm(dir);const Rb=S.orbR||0;const off=Rb+R+1.5;
  const c=[C0[0]+d[0]*off,C0[1]+d[1]*off,C0[2]+d[2]*off];
  const np=sphere(c,R,[-d[0]*speed,-d[1]*speed,-d[2]*speed],()=>a);if(TKIND[name])emitSphereT(c,R,np,TKIND[name]);}
function dropBall(name,frac,off){const a=matOf(name);const n=Math.floor(MAXP*frac);const room=MAXP-S.N;if(room<1500){toast('Teilchen-Budget voll – Szene neu starten');return;}
  const R=Math.min(radiusFor(Math.min(n,room)),S.cupR*.8);const top=S.cupY0+S.cupH;
  const c=[C0[0]+(off?off[0]:0)*S.cupR*.35,Math.min(top+R+3+(off?off[2]:0),G-4-R),C0[2]+(off?off[1]:0)*S.cupR*.35];
  const np=sphere(c,R,[0,-1.2,0],()=>a);if(TKIND[name])emitSphereT(c,R,np,TKIND[name]);}
function fillCup(name,frac){const a=matOf(name);const n=Math.floor(MAXP*frac);const R=S.cupR-.4;const h=n/PPC/(Math.PI*R*R);let i=0;const s=SP,j=.15*s;
  for(let y=S.cupY0+.3;y<S.cupY0+.3+h;y+=s)for(let x=-R;x<=R;x+=s)for(let z=-R;z<=R;z+=s){if(x*x+z*z>R*R)continue;if(i>=n)break;put(i++,C0[0]+x+(rnd()-.5)*j,y,C0[2]+z+(rnd()-.5)*j,0,0,0,a.k,a.milk,a.tea,0,a.m,0);}
  S.fillTop=S.cupY0+.3+h;S.surfY=S.cupY0+.3+h*(1-PPC*S.grav*h/S.k/2);flush(i);}
function noise3(x,y,z){return Math.sin(x*1.7+Math.sin(y*2.3)*1.3)*Math.sin(y*1.9+Math.sin(z*1.7)*1.1)*Math.sin(z*2.1+Math.sin(x*1.3)*1.2)+.5*Math.sin(x*3.7+y*2.9)*Math.sin(z*3.3-y*1.1);}

// ---------------- Szenen ----------------
const SCENES={
  milchtee:{mode:0,label:'Milch → Tee',info:'schwerelos'},
  zwei:{mode:0,label:'Tee × Milch',info:'zwei Kugeln'},
  oel:{mode:0,label:'Öl + Wasser',info:'schwerelos'},
  tasse:{mode:1,label:'Milchtee-Tasse',info:'Schwerkraft'},
  alle:{mode:1,label:'Alles gleichzeitig',info:'Tasse'},
  mond:{mode:2,label:'Mond → Planet',info:'Eigengravitation'},
  asteroid:{mode:2,label:'Asteroid → Atmosphäre',info:'Einschlag durch Gashülle'},
};
function baseMode(m){
  S.mode=m;S.NT=0;S.NTw=0;S.subMul=1;S.vort=0;S.turb=0;S.wt=0;S.N=0;S.time=0;S.queue=[];S.pour=null;S.stir=false;S.heat=0;S.cool=0;S.demix=0;seed=7;
  if(m===0){Object.assign(S,{dt:.22,milkM:1.06,k:60,coh:.0,visc:.02,vort:.4,grav:0,cen:.0028,diff:.002,L:nrm([-.55,.65,.52]),sunC:[1,.97,.92],sunI:2.0,amb:[.45,.47,.5],exposure:1.0,wabS:1,milkExt:1.6,rockExt:3});
    cam.tgt=[...C0];cam.dist=G*1.25;cam.pitch=.15;}
  if(m===1){S.cupR=Math.round(G*.2);S.cupY0=5;S.cupH=Math.round(G*.46);S.cupW=1.6;
    Object.assign(S,{dt:.14,subMul:1.5,vort:.3,turb:.02,wt:.1,k:140,coh:0,visc:.0,grav:.25,cen:0,diff:.002,milkM:1.15,L:nrm([.85,.45,-.4]),sunC:[1,.96,.9],sunI:2.0,amb:[.22,.19,.16],exposure:1.0,wabS:1,milkExt:1.6,rockExt:3});
    cam.tgt=[C0[0],S.cupY0+S.cupH*.5,C0[2]];cam.dist=G*1.0;cam.pitch=.1;}
  if(m===2){Object.assign(S,{dt:.2,k:80,coh:0,visc:.05,rockVisc:.3,grav:0,cen:0,diff:0,L:nrm([.85,.25,.45]),sunC:[1,.95,.88],sunI:1.7,amb:[.008,.01,.016],exposure:1.0,wabS:14,milkExt:1.6,rockExt:2.2,heat:.3,cool:.02});
    cam.tgt=[...C0];cam.dist=G*1.3;cam.pitch=.2;}
}
function setScene(name){
  S.scene=name;const sc=SCENES[name];baseMode(sc.mode);
  if(name==='milchtee'){const n=Math.floor(MAXP*.5);S.orbR=radiusFor(n);sphere(C0,S.orbR,[0,0,0],()=>matOf('tea'));
    S.queue.push({t:8,f:()=>shootBall('milk',.11,[-.6,.75,.45],1.25)});S.queue.push({t:150,f:()=>shootBall('milk',.07,[.7,-.3,.6],1.4)});}
  if(name==='zwei'){const n=Math.floor(MAXP*.36);const R=radiusFor(n);const d=nrm([1,.35,.6]);const o=R+1.2;S.orbR=0;
    sphere([C0[0]-d[0]*o,C0[1]-d[1]*o,C0[2]-d[2]*o],R,[d[0]*.7,d[1]*.7+.12,d[2]*.7],()=>matOf('tea'));
    sphere([C0[0]+d[0]*o,C0[1]+d[1]*o,C0[2]+d[2]*o],R,[-d[0]*.7,-d[1]*.7-.12,-d[2]*.7],()=>matOf('milk'));S.orbR=radiusFor(n*2);}
  if(name==='oel'){S.demix=.55;const n=Math.floor(MAXP*.48);S.orbR=radiusFor(n);sphere(C0,S.orbR,[0,0,0],()=>matOf('water'));
    S.queue.push({t:6,f:()=>shootBall('oil',.14,[.5,.7,-.5],1.5)});}
  if(name==='tasse'){fillCup('tea',.62);S.queue.push({t:4,f:()=>{S.pour={name:'milk',left:300};}});}
  if(name==='alle'){S.demix=.4;S.queue.push({t:2,f:()=>{dropBall('tea',.2,[-1,-1,0]);dropBall('milk',.12,[1,-1,4]);dropBall('oil',.1,[1,1,10]);dropBall('water',.15,[-1,1,6]);}});}
  if(name==='mond'||name==='asteroid'){
    // Planet: Eisenkern, Mantel, Kruste/Ozean + Gas-Atmosphäre (Rs..1,12 Rs), Marker je Schicht
    const n=Math.floor(MAXP*(name==='mond'?.78:.86));const Rt=radiusFor(n),Rs=Rt/1.12;S.R0=Rs;let M=0;
    const pc=[C0[0]+4,C0[1],C0[2]-2];S.pcOff=[4,0,-2];const w=.012;
    const layer=(x,y,z,rr)=>{if(rr<.5)return 3;if(rr<.86)return 4;if(rr<=1){const nn=noise3(x/Rs*2.2,y/Rs*2.2,z/Rs*2.2);return (rr>.95&&nn<.15)?6:5;}return 7;};
    const mat={3:{k:3,m:3.0,T:.9},4:{k:2,m:1.8,T:.45},5:{k:4,m:1.4,T:0},6:{k:0,m:1.0,milk:0,tea:0},7:{k:6,m:.12,T:.05}};
    if(EGON){egReset();S.NTG=0;}
    sphere(pc,Rt,[0,0,0],(x,y,z,r)=>{const L=layer(x,y,z,r*1.12);if(EGON&&L===7)return null;const a={...mat[L]};a.w=[-z*w,0,x*w];M+=a.m;return a;},0);
    S.Gg=.1*Rs*Rs/M;
    const big=name==='asteroid';const nm=Math.floor(MAXP*(big?.06:.07));const Rm=radiusFor(nm);S.R1=Rm;
    const dir=nrm([-1,.35,.8]);const side=nrm(crs(dir,[0,1,0]));const vesc=Math.sqrt(2*S.Gg*M/(Rs+Rm));
    const dist=big?Rt+Rm+2.5:Rs+Rm+9;const bimp=big?.55*Rs:0;
    const mc=[pc[0]+dir[0]*dist+side[0]*bimp,pc[1]+dir[1]*dist+side[1]*bimp,pc[2]+dir[2]*dist+side[2]*bimp];
    const vin=big?vesc*1.5:vesc*.55;const sv=big?0:.55;
    const vv=[-dir[0]*vin+side[0]*vin*sv,-dir[1]*vin+side[1]*vin*sv,-dir[2]*vin+side[2]*vin*sv];
    sphere(mc,Rm,vv,(x,y,z,r)=>({k:r<.45?3:5,m:r<.45?2.6:1.5,T:.2}),1);
    // Marker: Planet + Einschlagkörper (Art = Schicht)
    const tp=Math.floor(MAXT*.85),ti=MAXT-tp;
    emitT(tp,()=>{let x,y,z;do{x=rnd()*2-1;y=rnd()*2-1;z=rnd()*2-1;}while(x*x+y*y+z*z>1);const rr=Math.hypot(x,y,z)*1.12;return [pc[0]+x*Rt,pc[1]+y*Rt,pc[2]+z*Rt,layer(x*Rt,y*Rt,z*Rt,rr)];},0);
    emitT(ti,()=>{let x,y,z;do{x=rnd()*2-1;y=rnd()*2-1;z=rnd()*2-1;}while(x*x+y*y+z*z>1);return [mc[0]+x*Rm,mc[1]+y*Rm,mc[2]+z*Rm,Math.hypot(x,y,z)<.45?3:8];},0);
    S.Vt=(4/3*Math.PI*Rt**3)/tp;
    if(EGON){const ng=Math.floor(MAXT/2),H=Rs*.09;const ip=[pc[0]+dir[0]*Rs+side[0]*bimp,pc[1]+dir[1]*Rs+side[1]*bimp,pc[2]+dir[2]*Rs+side[2]*bimp];
      const a=new Float32Array(ng*4);for(let i=0;i<ng;i++){let x,y,z;if(i<ng*.7){do{x=rnd()*2-1;y=rnd()*2-1;z=rnd()*2-1;}while(x*x+y*y+z*z>1||x*x+y*y+z*z<.01);const l=Math.hypot(x,y,z),r=Rs+rnd()*3*H;a.set([pc[0]+x/l*r,pc[1]+y/l*r,pc[2]+z/l*r,1],i*4);}
        else{do{x=rnd()*2-1;y=rnd()*2-1;z=rnd()*2-1;}while(x*x+y*y+z*z>1);const R2=Rs*.6;a.set([ip[0]+x*R2,ip[1]+y*R2,ip[2]+z*R2,1],i*4);}}
      device.queue.writeBuffer(tBufG,0,a);S.NTG=ng;S.VtG=(4*Math.PI*Rs*Rs*3*H)/(ng*.7);}
    // Kamera: auf die Einschlagstelle, Blick quer dazu (Fahne am Rand sichtbar)
    const ni=nrm([dir[0]+side[0]*bimp/Rs,dir[1]+side[1]*bimp/Rs,dir[2]+side[2]*bimp/Rs]);const cd=nrm(crs(ni,[0,1,0]));
    cam.tgt=[pc[0]+ni[0]*Rs*(big?.35:.6),pc[1]+ni[1]*Rs*(big?.35:.6),pc[2]+ni[2]*Rs*(big?.35:.6)];cam.yaw=Math.atan2(cd[0],cd[2]);cam.pitch=.12;S.L=nrm([ni[0]*.7+cd[0]*.6,ni[1]*.7+cd[1]*.6+.3,ni[2]*.7+cd[2]*.6]);cam.dist=big?Rs*5.2:G*1.15;
    S.orbR=Rs;}
  buildUI();
}
S.gmul=1;
function writeU(){
  const u=UF;u.fill(0);
  u.set([G,S.N,S.dt,S.k],0);u.set([PPC,S.coh,S.visc,S.oilVisc],4);u.set([S.demix,S.diff,S.mode,1],8);u.set([S.grav,S.cen,S.rockVisc,S.stir?1:0],12);
  u.set([S.cupR,S.cupY0,S.cupH,S.cupW],16);
  if(push&&(Math.abs(push.vx)+Math.abs(push.vy))>0){const r=canvas.getBoundingClientRect();const nx=(push.x-r.left)/r.width*2-1,ny=1-(push.y-r.top)/r.height*2;
    const dv=[nx/proj[0],ny/proj[5],-1];const rdw=nrm([iv[0]*dv[0]+iv[4]*dv[1]+iv[8]*dv[2],iv[1]*dv[0]+iv[5]*dv[1]+iv[9]*dv[2],iv[2]*dv[0]+iv[6]*dv[1]+iv[10]*dv[2]]);
    const s=cam.dist*.004;const right=[iv[0],iv[1],iv[2]],upv=[iv[4],iv[5],iv[6]];
    const mvw=[ (right[0]*push.vx-upv[0]*push.vy)*s,(right[1]*push.vx-upv[1]*push.vy)*s,(right[2]*push.vx-upv[2]*push.vy)*s];
    u.set([eye[0],eye[1],eye[2],G*.09],20);u.set([...mvw,1],24);u.set([...rdw,0],44);push.vx*=.5;push.vy*=.5;}
  u.set([S.Gg*S.gmul,S.heat,S.cool,0],28);u.set([S.R0,0,0,0],32);u.set([S.R1,0,0,0],36);u.set([...C0,0],40);
  const a=S.time*.05,sr=S.cupR*.55;S.spoon=[C0[0]+Math.cos(a)*sr,C0[2]+Math.sin(a)*sr,-Math.sin(a)*sr*.05/1,Math.cos(a)*sr*.05];
  u.set([S.spoon[0],S.spoon[1],S.spoon[2]*1,S.spoon[3]*1],48);
  const pj=S.pour&&S.pour.left>0&&S.mode===1;const ft=S.fillTop||S.cupY0+10;
  u.set([C0[0]+S.cupR*.12,C0[2]-S.cupR*.05,2.4,0],52);u.set([ft+1.0,ft-4.0,3.5,S.milkM],56);u.set([S.vort||0,S.turb||0,S.wt||0,S.time],60);u.set([S.NT,S.dt*Math.max(1,Math.round(T.sub*(S.subMul||1)))*(S.paused?0:1),S.trcNoise||0,S.mode===1?(S.surfY||0):0],64);
  device.queue.writeBuffer(uBuf,0,u);
  if(EGON){const nsub=Math.max(1,Math.round(T.sub*(S.subMul||1)));const pc=[C0[0]+(S.pcOff||[0,0,0])[0],C0[1]+(S.pcOff||[0,0,0])[1],C0[2]+(S.pcOff||[0,0,0])[2]];
    const e=new Float32Array([G,S.dt*nsub,S.egEps,S.egBuoy, ...pc,S.R0||10, S.egCool,(S.R0||10)*.09,S.egDust,S.egHeat, 1,S.NTG||0,0,0]);device.queue.writeBuffer(euF,0,e);e[12]=-1;device.queue.writeBuffer(euB,0,e);}
}
function writeR(){
  const r=RF;r.fill(0);r.set(view,0);r.set(proj,16);r.set(iv,32);r.set(ip,48);
  let o=64;const v4=a=>{r.set(a,o);o+=4;};
  v4([...eye,G]);v4([...S.L,S.sunI]);v4([...S.sunC,S.mode]);v4([...S.amb.map(x=>x*S.ambK),PPC]);
  const os=96/G;v4([S.milkExt*os,.05*S.tea*os,.02*os,S.rockExt*os]);v4([...S.wab.map(x=>x*os),S.wabS]);v4([RT.w,RT.h,1/RT.w,1/RT.h]);
  v4([.62*SP,S.exposure,S.N,1.3*SP]);v4([S.cupR,S.cupY0,S.cupH,S.cupW]);
  v4([...C0,proj[5]*RT.h*.5]);
  v4([S.spoon?S.spoon[0]:0,S.spoon?S.spoon[1]:0,S.mode===1?(S.teaInCup||0):0,T.ls]);
  v4([S.oilIf,1.0,.75*SP,S.stir?1:0]);
  v4([...(S.pcOff||[0,0,0]),S.R0]);
  {const pj=S.pour&&S.pour.left>0&&S.mode===1;const ft=S.fillTop||S.cupY0+10;if(S.mode===2)v4([S.airK,S.markK,0,0]);else v4([C0[0]+S.cupR*.12,C0[2]-S.cupR*.05,.75,pj?1:0]);v4([(S.surfY||ft)-.3,S.cupY0+S.cupH+G*.25,(S.surfY||ft),S.NT>0?1:0]);}
  v4([S.Vt||0,S.VtG||0,S.rm||1,S.glowK]);
  device.queue.writeBuffer(rBuf,0,r);
}
function frame(dtw,enc){
  // Warteschlange
  for(const q of S.queue)if(!q.done&&S.time>=q.t){q.done=true;q.f();}
  if(S.pour&&!S.paused&&S.mode===1){S.pour.left--;
    // Strahl tritt an der Oberfläche ein: neue Milchteilchen mit Strahlgeschwindigkeit (Volumenstrom = n0·A·v)
    const a=matOf(S.pour.name),Rj=2.4,v=2.5,nsub=Math.max(1,Math.round(T.sub*(S.subMul||1)));
    // Gitterscheiben im Abstand SP (keine Zufallsklumpen → keine Druckspitzen), knapp über der Oberfläche
    S.pour.acc=(S.pour.acc||0)+v*S.dt*nsub;const hx=C0[0]+S.cupR*.12,hz=C0[2]-S.cupR*.05,ft=(S.surfY||S.fillTop||S.cupY0+10)+0.6;let i=0;const sp=SP;
    while(S.pour.acc>=sp){S.pour.acc-=sp;const yl=ft+S.pour.acc;const o=(S.pour.ph=(S.pour.ph||0)+1)%2*sp*.5;
      for(let x=-Rj;x<=Rj;x+=sp)for(let z=-Rj;z<=Rj;z+=sp){const X=x+o,Z=z+o;if(X*X+Z*Z>Rj*Rj)continue;put(i++,hx+X+(rnd()-.5)*.06,yl,hz+Z+(rnd()-.5)*.06,0,-v,0,a.k,a.milk,a.tea,0,a.m,0);}}
    if(i){const k=flush(i);S.surfY+=k/PPC/(Math.PI*S.cupR*S.cupR);
      const yb=ft,yt=ft+v*S.dt*nsub+sp;emitT(k*TQ,()=>{const an=rnd()*6.2832,rr=Rj*Math.sqrt(rnd());return [hx+Math.cos(an)*rr,yb+rnd()*(yt-yb),hz+Math.sin(an)*rr];},TKIND[S.pour.name]||1);}if(S.pour.left<=0||S.N>=MAXP)S.pour=null;}
  S.teaInCup=S.mode===1?Math.min(1,S.N/MAXP*2):0;
  writeU();writeR();   // ÄNDERUNG: Kamera setzt die Karte (setzeKamera), Befehlspuffer kommt von der Karte
  const wg=Math.ceil(S.N/64),wgg=Math.ceil(G*G*G/64);
  if(!S.paused&&S.N>0){const nsub=Math.max(1,Math.round(T.sub*(S.subMul||1)));for(let s=0;s<nsub;s++){
    enc.clearBuffer(gBuf);if(S.mode===2)enc.clearBuffer(sBuf);
    const c=enc.beginComputePass();
    if(S.mode===2){c.setPipeline(P_reduce);c.setBindGroup(0,BG_reduce);c.dispatchWorkgroups(Math.ceil(S.N/256));}
    if(S.pour&&S.mode===1){c.setPipeline(P_inject);c.setBindGroup(0,BG_inject);c.dispatchWorkgroups(wg);}
    c.setPipeline(P_p2g1);c.setBindGroup(0,BG_p2g1);c.dispatchWorkgroups(wg);
    c.setPipeline(P_p2g2);c.setBindGroup(0,BG_p2g2);c.dispatchWorkgroups(wg);
    c.setPipeline(P_grid);c.setBindGroup(0,BG_grid);c.dispatchWorkgroups(wgg);
    if(S.vort>0){c.setPipeline(P_vort);c.setBindGroup(0,BG_vort);c.dispatchWorkgroups(wgg);c.setPipeline(P_conf);c.setBindGroup(0,BG_conf);c.dispatchWorkgroups(wgg);}
    c.setPipeline(P_g2p);c.setBindGroup(0,BG_g2p);c.dispatchWorkgroups(wg);
    c.end();S.time+=S.dt;}}
  if(S.N>0){const c=enc.beginComputePass();
    c.setPipeline(P_cast);c.setBindGroup(0,BG_cast);c.dispatchWorkgroups(Math.ceil(G/4),Math.ceil(G/4),Math.ceil(G/4));
    if(S.NT>0){c.setPipeline(P_adv);c.setBindGroup(0,BG_adv);c.dispatchWorkgroups(Math.ceil(S.NT/64));}
    c.setPipeline(P_shade);c.setBindGroup(0,BG_shade);c.dispatchWorkgroups(wg);
    if(EGON&&S.mode===2&&!S.paused){
      if(S.egInit){c.setPipeline(pE.init);c.setBindGroup(0,gE.init);c.dispatchWorkgroups(Math.ceil(G/4),Math.ceil(G/4),Math.ceil(G/4));S.egInit=false;}
      const w4=Math.ceil(G/4);const D3=(pp,g)=>{c.setPipeline(pp);c.setBindGroup(0,g);c.dispatchWorkgroups(w4,w4,w4);};
      D3(pE.adv,gE.adv);D3(pE.curl,gE.curl);D3(pE.conf,gE.conf);D3(pE.div,gE.div);
      for(let k=0;k<S.egJac;k++)D3(pE.jac,k%2?gE.j10:gE.j01);
      D3(pE.proj,gE.proj);D3(pE.step,gE.fwd);D3(pE.step,gE.back);D3(pE.corr,gE.corr);
      if(S.NTG>0){c.setPipeline(pE.mark);c.setBindGroup(0,gE.mark);c.dispatchWorkgroups(Math.ceil(S.NTG/64));}
      S.egCopy=true;}
    if(S.mode===2&&(S.rm||1)>1){c.setPipeline(P_lv);c.setBindGroup(0,BG_lv);c.dispatchWorkgroups(Math.ceil(G/4),Math.ceil(G/4),Math.ceil(G/4));}c.end();}
  if(S.egCopy){enc.copyTextureToTexture({texture:gV1},{texture:gV0},[G,G,G]);enc.copyTextureToTexture({texture:gS3},{texture:gS0},[G,G,G]);S.egCopy=false;}
  const n=S.N;
  let p=enc.beginRenderPass({colorAttachments:[{view:RT.dRaw.createView(),clearValue:[1e6,0,0,1],loadOp:'clear',storeOp:'store'}],depthStencilAttachment:{view:RT.zb.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}});
  if(n){p.setPipeline(P_depth);p.setBindGroup(0,RT.bgDepth);p.draw(6,n);}p.end();
  p=enc.beginRenderPass({colorAttachments:[{view:RT.abs.createView(),clearValue:[0,0,0,0],loadOp:'clear',storeOp:'store'}]});
  if(n){p.setPipeline(P_abs);p.setBindGroup(0,RT.bgAbs);p.draw(6,n);}p.end();
  p=enc.beginRenderPass({colorAttachments:[{view:RT.spl.createView(),clearValue:[0,0,0,0],loadOp:'clear',storeOp:'store'}]});
  if(n){p.setPipeline(P_splat);p.setBindGroup(0,RT.bgSplat);p.draw(6,n);}p.end();
  p=enc.beginRenderPass({colorAttachments:[{view:RT.dTmp.createView(),loadOp:'clear',clearValue:[1e6,0,0,1],storeOp:'store'}]});p.setPipeline(P_bil);p.setBindGroup(0,RT.bgBx);p.draw(3);p.end();
  p=enc.beginRenderPass({colorAttachments:[{view:RT.dF.createView(),loadOp:'clear',clearValue:[1e6,0,0,1],storeOp:'store'}]});p.setPipeline(P_bil);p.setBindGroup(0,RT.bgBy);p.draw(3);p.end();
  p=enc.beginRenderPass({colorAttachments:[{view:RT.dM.createView(),clearValue:[1e6,0,0,1],loadOp:'clear',storeOp:'store'}],depthStencilAttachment:{view:RT.zb.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}});
  if(n){p.setPipeline(P_depthM);p.setBindGroup(0,RT.bgDepthM);p.draw(6,n);}p.end();
  p=enc.beginRenderPass({colorAttachments:[{view:RT.dMT.createView(),loadOp:'clear',clearValue:[1e6,0,0,1],storeOp:'store'}]});p.setPipeline(P_bil);p.setBindGroup(0,RT.bgMx);p.draw(3);p.end();
  p=enc.beginRenderPass({colorAttachments:[{view:RT.dMF.createView(),loadOp:'clear',clearValue:[1e6,0,0,1],storeOp:'store'}]});p.setPipeline(P_bil);p.setBindGroup(0,RT.bgMy);p.draw(3);p.end();
  p=enc.beginRenderPass({colorAttachments:[{view:RT.trc.createView(),clearValue:[0,0,0,0],loadOp:'clear',storeOp:'store'}]});
  if(S.NT>0){p.setPipeline(P_trc);p.setBindGroup(0,RT.bgTrc);p.draw(6,S.NT);}p.end();
  p=enc.beginRenderPass({colorAttachments:[{view:RT.trc2.createView(),clearValue:[0,0,0,0],loadOp:'clear',storeOp:'store'}]});
  if(S.NTG>0&&S.rm===6){p.setPipeline(P_trc);p.setBindGroup(0,RT.bgTrcG);p.draw(6,S.NTG);}p.end();
  p=enc.beginRenderPass({colorAttachments:[{view:RT.hdr.createView(),loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'}]});p.setPipeline(P_comp);p.setBindGroup(0,RT.bgComp);p.draw(3);p.end();
  p=enc.beginRenderPass({colorAttachments:[{view:RT.out.createView(),loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'}]});p.setPipeline(P_fin);p.setBindGroup(0,RT.bgFin);p.draw(3);p.end();
}
/** Kamera der Karte: Auge, Blickpunkt, Oben in Gitterkoordinaten; near/far in Gitterzellen */
function setzeKamera(auge, ziel, oben, fov, far) {
  eye = auge; view = lookAt(eye, ziel, oben); proj = persp(fov, RT.w / RT.h, .5, far); iv = inv4(view); ip = inv4(proj);
}
function neuGroesse(cw, ch, vergiss) { OUT.cw = cw; OUT.ch = ch; vergiss(RT.out); makeRT(); }
return { S, T, G, C0, SCENES, setScene, frame, setzeKamera, neuGroesse, get RT() { return RT; } };
}
