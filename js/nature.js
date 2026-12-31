/* ============================================================
   МИР ТААЛАЯ. Природа: земля, дальние хребты, лес, сакура, трава, камни.
   У природы свои маленькие шейдеры: солнце с одной тенью и небо (js/render.js: LIT). Лампы мастерской до неё не достают.
   Карты в tex/ сделаны программами из tools/bake/, чужих моделей и текстур здесь нет.
   ============================================================ */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

let R, V3=THREE.Vector3;      /* R: js/render.js, the same copy that world.js uses */
export const init=r=>{ R=r; };

/* a picture from tex/, decoded away from the main thread */
export async function loadTex(url,o={}){
  const t=o.into||new THREE.Texture(); t.colorSpace=o.srgb?THREE.SRGBColorSpace:THREE.NoColorSpace; if(o.repeat!==false) t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=o.aniso||4; t.generateMipmaps=o.mips!==false; t.minFilter=o.mips===false?THREE.LinearFilter:THREE.LinearMipmapLinearFilter;
  const b=await (await fetch(url)).blob();
  try{ t.image=await createImageBitmap(b,{premultiplyAlpha:'none',colorSpaceConversion:'none',imageOrientation:'flipY'}); t.flipY=false; }
  catch(e){ const i=new Image(), u=URL.createObjectURL(b); i.src=u; await i.decode(); t.image=i; t.flipY=true; }
  t.needsUpdate=true; return t;
}

const VARY='varying vec3 vP,vN;';

/* ============================================================ the snowy ranges
   A mesh in polar coordinates with light, snow and rock already in its picture; only the air is added here */
export function rangesMaterial(y0,uNoise){
  return new THREE.ShaderMaterial({uniforms:{t:{value:null},uNoise},side:THREE.DoubleSide,
    vertexShader:'varying vec2 vUv; varying vec3 vP; void main(){ vUv=uv; vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }',
    fragmentShader:`varying vec2 vUv; varying vec3 vP; uniform sampler2D t,uNoise; ${R.airGLSL(y0)}\n float nz(vec2 q){ return texture2D(uNoise,q).r*.5+texture2D(uNoise,q*2.7+.3).g*.32+texture2D(uNoise,q*7.3+.6).g*.18; }\n void main(){ vec3 c=texture2D(t,vUv).rgb; c=c*c*1.8;\n  /* small relief that the baked picture is too coarse for: the same noise a step towards the sun, so ledges have a lit and a dark side */\n  float r=length(vP.xz); vec2 q=vec2(atan(vP.x,-vP.z)*r,vP.y*1.7+r*.45)/2600.0; float e=nz(q)-nz(q+vec2(-.0030,.0022)); c*=clamp(1.0+e*3.4,.45,1.7); gl_FragColor=vec4(airOn(c,vP-cameraPosition),1.0); }`});
}
export async function makeRanges(url,mapP,m){
  const d=await (await fetch(url)).json(), {NC,NR,R0,R1,FR,HALF,MID}=d, raw=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)), hi=raw(d.hi), lo=raw(d.lo), rr=raw(d.r), keep=raw(d.keep);
  const angle=u=>u<FR?MID-HALF+2*HALF*u/FR:MID+HALF+(2*Math.PI-2*HALF)*(u-FR)/(1-FR), W=NC+1, pos=new Float32Array(W*NR*3), uv=new Float32Array(W*NR*2), idx=[];
  for(let k=0;k<NR;k++){ let h=0, r=0; for(let i=0;i<NC;i++){ const q=k*NC+i, z=hi[q]*256+lo[q]; h+=z&1?-(z+1)/2:z/2; r=(r+rr[q])&255; const v=r/255, R_=R0*Math.pow(R1/R0,v), a=angle(i/NC), o=k*W+i; pos[o*3]=Math.sin(a)*R_; pos[o*3+1]=h/4; pos[o*3+2]=-Math.cos(a)*R_; uv[o*2]=i/NC; uv[o*2+1]=k/(NR-1); }
    const a=k*W, b=k*W+NC; pos.copyWithin(b*3,a*3,a*3+3); uv[b*2]=1; uv[b*2+1]=uv[a*2+1]; }
  for(let i=0;i<NC;i++) for(let k=0;k<NR-1;k++){ const q=i*(NR-1)+k; if(!(keep[q>>3]>>(q&7)&1)) continue; const a=k*W+i, b=a+1, c=a+W, e=c+1; idx.push(a,b,c,b,e,c); }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(pos,3)); g.setAttribute('uv',new THREE.BufferAttribute(uv,2)); g.setIndex(idx);
  m.uniforms.t.value=await mapP;
  const o=new THREE.Mesh(g,m); o.frustumCulled=false; o.name='ranges'; return o;
}

/* ============================================================ the ground, both seasons in one shader
   aMix comes with the grid: spring, rock, wood. uData is not a picture but data: red is where people walk, green is fallen petals, blue is shade */
export function groundMaterial(U,y0,taps){
  return new THREE.ShaderMaterial({uniforms:Object.assign(U,R.LIT),
    vertexShader:`attribute vec3 aMix; varying vec3 vMix; varying vec2 vUv; ${VARY} void main(){ vMix=aMix; vUv=uv; vP=position; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }`,
    fragmentShader:`varying vec3 vMix; varying vec2 vUv; ${VARY}
     uniform sampler2D uData,uPool,uNoise,uGrass,uGrassN,uSoil,uSnowN;
     ${R.airGLSL(y0)} ${R.litGLSL(taps)}
     vec3 bump(vec3 n, float h){ vec3 dx=dFdx(vP), dy=dFdy(vP), r1=cross(dy,n), r2=cross(n,dx); float det=dot(dx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*n-g); }
     void main(){
      vec3 ray=vP-cameraPosition; float far=length(ray); vec3 vd=ray/far, n=normalize(vN); vec2 p=vP.xz;
      vec4 data=texture2D(uData,vUv); float inMap=step(abs(p.x),79.0)*step(abs(p.y),79.0); data*=inMap;
      vec4 na=texture2D(uNoise,p*.11), nb=texture2D(uNoise,p*.0131+.37), nc=texture2D(uNoise,p*.00171+.61); na=mix(na,texture2D(uNoise,p*.0271+.13),smoothstep(35.0,130.0,far)); float fine=texture2D(uNoise,p*.83).g, mid=texture2D(uNoise,p*.31+.2).g;
      /* the thaw: the edge of the snow is broken by what the ground is like under it */
      float rough=(na.r-.5)*.40+(mid-.5)*.34+(fine-.5)*.16*smoothstep(40.0,8.0,far), th=.5-(vMix.x+rough)+data.r*-.10;
      float snow=smoothstep(-.015,.035+far*.0006,th), rim=smoothstep(.0,.20,th);
      float wet=1.0-smoothstep(.0,.30,-th);
      vec2 gx=dFdx(p), gy=dFdy(p); vec3 col=vec3(0.0), gr=vec3(0.0), nn=n; float k=smoothstep(9.0,60.0,far), bare=0.0; mat2 q2=mat2(.8,-.6,.6,.8);
      /* each season is worked out only where it is seen; the slopes of the coordinates are taken before the branches */
      #define TG(s,m) textureGrad(s,p*m,gx*m,gy*m)
      if(snow<.999){
       vec3 g1=TG(uGrass,.36).rgb, g2=textureGrad(uGrass,q2*p*.123+.31,q2*gx*.123,q2*gy*.123).rgb;
       gr=mix(g1,g2,.30+.30*k); vec3 avg=vec3(.066,.099,.026); gr=mix(gr,avg*(.55+.9*na.r*mix(1.0,.6,k)),k*.72);
       gr*=mix(vec3(.88,.90,.74),vec3(1.50,1.13,.88),clamp(nb.r*.75+nc.r*.55-.15,0.0,1.0))*(.72+.5*na.a); gr=mix(vec3(dot(gr,vec3(.3,.6,.1))),gr,.80);
       float path=smoothstep(.34,.70,data.r+(na.r-.5)*.34+(mid-.5)*.28);
       bare=clamp(max(path,wet*.80*smoothstep(.30,.62,mid*.5+na.r*.5+.10)*(1.0-snow)),0.0,1.0); col=gr;
       if(bare>.004){ vec3 so=mix(TG(uSoil,.42).rgb,TG(uSoil,.107).rgb,.35+.4*k); col=mix(gr,so*(1.0-.35*wet),bare); }
       /* last year's needles and shade under the trees, the wood far away */
       col=mix(col,vec3(.030,.030,.016)*(.6+na.g),vMix.z*.92);
       if(data.g>.01){ /* fallen petals */
        vec2 pc=p*24.0, pf=fract(pc)-.5; float ph=textureLod(uNoise,(floor(pc)+.5)/256.0,0.0).b, pa=ph*40.0; pf=mat2(cos(pa),-sin(pa),sin(pa),cos(pa))*pf;
        float pe=mix(step(1.0-data.g*.55,ph)*(1.0-smoothstep(.30,.42,length(pf*vec2(1.0,1.8)))),data.g*.13,smoothstep(5.0,16.0,far)); col=mix(col,vec3(.80,.46,.54),pe*.85); }
       if(far<45.0){ vec3 ng=TG(uGrassN,.36).xyz*2.0-1.0; nn=normalize(n+vec3(ng.x,0.0,-ng.y)*mix(.9,.0,smoothstep(9.0,45.0,far))); }
      }
      vec3 N=nn;
      if(snow>.001){ /* soft, thick at its edge, trodden on the trails */
       vec3 sn=(TG(uSnowN,.22).xyz*2.0-1.0)*.55+(TG(uSnowN,.041).xyz*2.0-1.0)*.65; vec3 ns=normalize(n+vec3(sn.x,0.0,-sn.y)*.42*(1.0-.6*smoothstep(60.0,300.0,far)));
       if(far<70.0) ns=bump(ns,rim*.16+mid*.03);
       vec3 sc=mix(vec3(.74,.775,.83),vec3(.58,.61,.66),data.r*.7)*(.86+.13*na.r+.13*nb.g); sc=mix(vec3(.50,.47,.42),sc,smoothstep(.0,.07,th));
       N=normalize(mix(nn,ns,snow)); col=mix(col,sc,snow); }
      /* rock on the steep */
      float rk=clamp(vMix.y*1.3+(nc.g-.5)*vMix.y,0.0,1.0); col=mix(col,vec3(.13,.12,.115)*(.6+.8*nb.g),rk);
      float sh=sunShade(vP,n)*cloudOn(vP)*(1.0-.84*data.b)*(1.0-vMix.z*.55), nl=dot(N,SUND);
      float lit=mix(max(nl,0.0),max(nl*.75+.25,0.0)*max(sign(nl+.33),0.0),mix(.55,.30,snow));
      vec3 sky=skyOn(N)*mix(vec3(1.0),vec3(1.05,1.06,1.10),snow)*(1.0-.45*data.b);
      vec3 c=col*(SUNC*lit*sh+sky);
      /* blades with the sun behind them glow a little */
      c+=gr*(1.0-snow)*(1.0-bare)*SUNC*sh*pow(max(dot(vd,normalize(vec3(SUND.x,SUND.y*.4,SUND.z))),0.0),3.0)*.55;
      c+=col*texture2D(uPool,vUv).rgb*inMap*1.1;
      if(far<30.0&&snow>.5){ vec2 sg=floor(p*85.0); float r1=fract(sin(dot(sg,vec2(12.9898,78.233)))*43758.5453); c+=step(.9972,fract(r1*31.7+dot(vd,vec3(3.1,1.7,2.3))*1.4))*smoothstep(30.0,2.0,far)*SUNC*sh*.9; }
      gl_FragColor=vec4(airOn(c,ray),1.0);
     }`});
}

/* ============================================================ plants
   One shader for everything with leaves: the picture gives colour, normal and outline (in the blue of the normal map).
   aV: how open the place is to the sky, how much it moves in the wind, 1 if it is bark */
const LEAF_V=shade=>`attribute vec3 aV; varying vec2 vUv; varying vec3 vV,vT; varying float vS; uniform float uWind; ${VARY} ${shade?R.litGLSL(4):'uniform float uTime;'}
 void main(){ vUv=uv; vV=aV; vec4 w=instanceMatrix*vec4(position,1.0); vec3 o=vec3(instanceMatrix[3]); mat3 m=mat3(instanceMatrix); vN=normalize(m*normal);
  float ph=o.x*.7+o.z*1.3; float g=sin(uTime*.9+ph+w.x*.35)+.5*sin(uTime*2.3+ph*2.0+w.y*1.7+w.z); w.xyz+=vec3(.9,.12*sin(uTime*3.1+w.x*5.0),.35)*g*aV.y*uWind;
  #ifdef USE_INSTANCING_COLOR
  vT=instanceColor;
  #else
  vT=vec3(1.0);
  #endif
  vP=w.xyz; ${shade?'vS=sunShade(w.xyz,vN)*cloudOn(w.xyz);':''} gl_Position=projectionMatrix*viewMatrix*w; }`;
/* the wood far away: one flat picture for each tree, turned to the camera, with real normals in it */
const FAR_V=`varying vec2 vUv; varying vec3 vV,vT; uniform float uTime; ${VARY}
 void main(){ vec3 o=vec3(instanceMatrix[3]); float s=length(instanceMatrix[1].xyz); vec3 f=normalize(vec3(cameraPosition.x-o.x,0.0,cameraPosition.z-o.z)), r=vec3(f.z,0.0,-f.x); float q=floor(fract(o.x*.713+o.z*.391)*4.0), mir=fract(o.x*.31+o.z*.77)>.5?-1.0:1.0;
  vUv=vec2((q+.5+position.x*.98*mir)*.25,position.y); vV=vec3(1.0,mir,0.0); vT=instanceColor; vN=f; vP=o+r*position.x*6.0*s+vec3(0.0,(position.y*12.3-.15)*s,0.0); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.0); }`;
export function farMaterial(U,y0){ const u=Object.assign({t:{value:null},tn:{value:null}},R.LIT); return {u,m:new THREE.ShaderMaterial({uniforms:u,alphaToCoverage:true,side:THREE.DoubleSide,vertexShader:FAR_V,
  fragmentShader:`varying vec2 vUv; varying vec3 vV,vT; ${VARY} uniform sampler2D t,tn; ${R.airGLSL(y0)} ${R.litGLSL(4)}
   void main(){ vec4 k=texture2D(tn,vUv); vec2 s=vec2(textureSize(tn,0)),e1=dFdx(vUv)*s,e2=dFdy(vUv)*s; float lod=max(0.0,.5*log2(max(dot(e1,e1),dot(e2,e2)))); float a=k.b*(1.0+lod*.30); a=(a-.45)/max(fwidth(a),.0001)+.5; if(a<.06) discard;
    vec3 f=normalize(vN), r=vec3(f.z,0.0,-f.x); vec2 q=k.xy*2.0-1.0; vec3 n=normalize(r*q.x*vV.y+vec3(0,1,0)*q.y+f*sqrt(max(0.0,1.0-dot(q,q)))); vec3 ray=vP-cameraPosition;
    vec3 c=texture2D(t,vUv).rgb*vT; float d=max((dot(n,SUND)+.25)/1.25,0.0)*cloudOn(vP); vec3 l=c*(SUNC*d*(.45+.55*vUv.y)+skyOn(n)*(.45+.45*vUv.y)); l+=c*vec3(1.0,.9,.5)*SUNC*pow(max(dot(normalize(ray),SUND),0.0),4.0)*.5;
    gl_FragColor=vec4(airOn(l,ray),min(a,1.0)); }`})}; }
export function leafMaterial(U,y0,taps,o){
  const u=Object.assign({t:{value:null},tn:{value:null},uNoise:U.uNoise,uWind:{value:o.wind||.012}},R.LIT);
  const m=new THREE.ShaderMaterial({uniforms:u,side:THREE.DoubleSide,alphaToCoverage:true,vertexShader:LEAF_V(true),
    fragmentShader:`varying vec2 vUv; varying vec3 vV,vT; varying float vS; ${VARY} uniform sampler2D t,tn,uNoise; ${R.airGLSL(y0)} ${R.litGLSL(taps)}
     void main(){ vec3 ray=vP-cameraPosition, vd=normalize(ray), n=normalize(vN), c; float a=1.0, open=vV.x, tr;
      vec3 dp1=dFdx(vP),dp2=dFdy(vP); vec2 du1=dFdx(vUv),du2=dFdy(vUv);
      if(vV.z>.5){ vec4 b=texture2D(uNoise,vUv*vec2(${o.bark[3]})), b2=texture2D(uNoise,vUv*vec2(${o.bark[3]})*3.1+.3); float h=b.r*.55+b2.r*.45; c=vec3(${o.bark.slice(0,3)})*(.25+1.5*h)*vec3(1.0,.98+.04*b.a,.95); tr=0.0; }
      else { vec4 k=texture2D(tn,vUv); a=k.b; vec2 s=vec2(textureSize(tn,0)); vec2 e1=du1*s,e2=du2*s; float lod=max(0.0,.5*log2(max(dot(e1,e1),dot(e2,e2)))); a*=1.0+lod*${o.keep||'.22'}; a=(a-.45)/max(fwidth(a),.0001)+.5; if(a<.06) discard; a=min(a,1.0);
       vec3 gn=normalize(cross(dp1,dp2)); a*=smoothstep(${o.edge||'.02,.16'},abs(dot(gn,vd))); if(a<.06) discard; c=texture2D(t,vUv).rgb; vec3 p2=cross(dp2,n),p1=cross(n,dp1), T=p2*du1.x+p1*du2.x, B=p2*du1.y+p1*du2.y; float q=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12)); vec2 k2=k.xy*2.0-1.0; n=normalize(n+(T*k2.x+B*k2.y)*q*${o.bump||'.8'}); tr=${o.through||'.5'}; }
      c*=vT; float sh=vS, nl=dot(n,SUND), w=${o.wrap||'.3'};
      float d=max((nl+w)/(1.0+w),0.0); float back=pow(max(dot(vd,SUND),0.0),4.0)*.9+.18*max(-nl,0.0);
      vec3 sun=SUNC*sh*mix(.25,1.0,open); vec3 r=c*(sun*d+skyOn(n)*(.22+.78*open)); r+=c*${o.glow||'vec3(1.0,.9,.5)'}*sun*back*tr;
      ${o.extra||''}
      gl_FragColor=vec4(airOn(r,ray),a); }`});
  const dep=new THREE.ShaderMaterial({uniforms:u,side:THREE.DoubleSide,vertexShader:LEAF_V(false),fragmentShader:'varying vec2 vUv; varying vec3 vV; uniform sampler2D tn;\n#include <packing>\nvoid main(){ if(vV.z<.5&&texture2D(tn,vUv).b<.42) discard; gl_FragColor=packDepthToRGBA(gl_FragCoord.z); }'});
  return {m,dep,u};
}

/* a bag of vertices for one plant */
function bag(){ const P=[],N=[],U=[],A=[],I=[]; return {P,N,U,A,I, v(p,n,u,v,a,b,c){ P.push(p.x,p.y,p.z); N.push(n.x,n.y,n.z); U.push(u,v); A.push(a,b,c); return P.length/3-1; }, quad(a,b,c,d){ I.push(a,b,c,b,d,c); },
  geo(){ const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(P,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3)); g.setAttribute('uv',new THREE.Float32BufferAttribute(U,2)); g.setAttribute('aV',new THREE.Float32BufferAttribute(A,3)); g.setIndex(I); return g; } }; }
/* a branch: a smooth tube along points with their own thickness */
function limbTube(B,pts,rad,sides,sway,open){ const n=pts.length; let up=new V3(.31,.2,.93), base=B.P.length/3, len=0; const d=new V3(), x=new V3(), y=new V3(), q=new V3(), nn=new V3();
  for(let i=0;i<n;i++){ d.subVectors(pts[Math.min(n-1,i+1)],pts[Math.max(0,i-1)]).normalize(); x.crossVectors(d,up).normalize(); y.crossVectors(x,d); up=y.clone().multiplyScalar(-1).add(up).normalize(); up=y.clone(); if(i) len+=pts[i].distanceTo(pts[i-1]);
    for(let k=0;k<=sides;k++){ const a=k/sides*2*Math.PI; nn.copy(x).multiplyScalar(Math.cos(a)).addScaledVector(y,Math.sin(a)); q.copy(pts[i]).addScaledVector(nn,rad[i]); B.v(q,nn,Math.abs(2*k/sides-1)*Math.PI*rad[0],len,open(q),sway(i/(n-1)),1); } }
  for(let i=0;i<n-1;i++) for(let k=0;k<sides;k++){ const a=base+i*(sides+1)+k; B.quad(a,a+1,a+sides+1,a+sides+2); } }

/* ---------- Tian Shan spruce: whorls of boughs, each a bent roof with twigs hanging under it ----------
   detail 0 is a tree one may walk up to, 1 stands further off, 2 is the edge of the wood */
export function spruceGeo(rng,detail){
  const rr=(a,b)=>a+(b-a)*rng(), B=bag(), HT=12, lean=[rr(-.012,.012),rr(-.012,.012)], Rm=rr(2.0,2.65), low=rr(.5,1.5), p=new V3(), n=new V3();
  const axis=y=>new V3(lean[0]*y+.05*Math.sin(y*.5),y,lean[1]*y);
  { const pts=[],r=[]; for(let i=0;i<=5;i++){ const t=i/5; pts.push(axis(t*(HT-.4)-.2)); r.push(.20*Math.pow(1-t,.9)+.012); } limbTube(B,pts,r,detail?5:8,()=>0,()=>.35); }
  const step=[.31,.56,1.0][detail], per=[7,5.6,4.4][detail], SEG=[3,2,1][detail]; let y=low, turn=rr(0,6);
  while(y<HT-.35){ const t=y/HT, R=Rm*Math.pow(1-t,.80)*(t<.12?.80+t*1.6:1)+.10, cnt=Math.max(3,Math.round(per*(1-.35*t))); turn+=2.4;
    for(let k=0;k<cnt;k++){ if(rng()<.05&&t<.8) continue; const a=turn+k/cnt*2*Math.PI+rr(-.25,.25), L=R*rr(.60,1.22), pitch=THREE.MathUtils.lerp(-.34,.62,Math.pow(t,1.5))+rr(-.10,.10), dir=new V3(Math.cos(a),0,Math.sin(a)), side=new V3(-Math.sin(a),0,Math.cos(a)), o=axis(y+rr(-.12,.12)), q=Math.floor(rng()*4), uc=(q%2)*.5+.25, v0=(q>>1)*.5+.012, vl=.476, W=L*rr(.32,.40)*[1,1.10,1.40][detail], fold=rr(.28,.60), cr=[];
      for(let s=0;s<=SEG;s++){ const u=s/SEG, len=L*u, drop=Math.sin(u*2.1)*-.10*L*(1-t)+.10*L*u*u, c=o.clone().addScaledVector(dir,len*Math.cos(pitch)); c.y+=len*Math.sin(pitch)+drop; const w=W*(s===0?.55:1)*(u===1?.85:1), oc=.10+.90*Math.pow(u,.9)*(.65+.35*t), sw=u*.5*L/2.4;
        n.copy(dir).multiplyScalar(.62).add(p.set(0,.75,0)).normalize(); const row=[B.v(c,n,uc,v0+vl*u,oc,sw,0)];
        for(const z of [-1,1]){ p.copy(c).addScaledVector(side,z*w*.86); p.y-=w*fold; const m=n.clone().multiplyScalar(.75).addScaledVector(side,z*.62).normalize(); row.push(B.v(p,m,uc+z*.163,v0+vl*u,oc*.82,sw,0)); }
        if(detail<2){ p.copy(c); p.y-=w*(detail?1.0:.9); row.push(B.v(c,dir,uc,v0+vl*u,oc*.75,sw,0),B.v(p,dir,uc+.155*(k%2?1:-1),v0+vl*u,oc*.45,sw,0)); } cr.push(row); }
      for(let s=0;s<SEG;s++){ const A=cr[s],C=cr[s+1]; B.quad(A[1],A[0],C[1],C[0]); B.quad(A[0],A[2],C[0],C[2]); if(detail<2) B.quad(A[3],A[4],C[3],C[4]); } }
    y+=step*(1-.45*t)*rr(.8,1.2); }
  /* the leader at the very top */
  { const o=axis(HT-.9); for(let k=0;k<2;k++){ const a=k*1.57, s=new V3(Math.cos(a),0,Math.sin(a)).multiplyScalar(.26); const r=[[0,-1],[0,1],[1,-1],[1,1]].map(([h,z])=>B.v(o.clone().addScaledVector(s,z*(h?.35:1)).add(new V3(0,h*1.15,0)),new V3(s.x*z,.4,s.z*z).normalize(),.25+z*.10,.70+h*.27,1,.5,0)); B.quad(r[0],r[1],r[2],r[3]); } }
  return B.geo(); }

/* ---------- cherry: a leaning trunk, a few heavy bent limbs, a wide flat crown with windows in it ---------- */
export function cherryGeo(rng,detail){
  const rr=(a,b)=>a+(b-a)*rng(), B=bag(), spots=[], ends=[]; const open=q=>THREE.MathUtils.clamp((q.y-1.0)/2.6,.35,.9);
  const grow=(p0,d0,len,r0,depth)=>{ const seg=[7,8,6,4,3][depth], pts=[p0.clone()], rad=[r0], d=d0.clone().normalize(), bend=new V3(rr(-1,1),0,rr(-1,1)).multiplyScalar([.10,.15,.17,.18,.2][depth]); let p=p0.clone();
    const r1=r0*[.72,.50,.42,.35,.3][depth];
    for(let i=1;i<=seg;i++){ d.addScaledVector(bend,1).add(new V3(rr(-.13,.13),rr(-.07,.07)+[.05,.055,.02,.0,-.03][depth],rr(-.13,.13))).normalize(); if(depth>0&&d.y>.80) d.y-=.10; if(i%3===0) bend.multiplyScalar(-.9); p=p.clone().addScaledVector(d,len/seg); pts.push(p); rad.push(r0+(r1-r0)*Math.pow(i/seg,.8)); if(depth>=3||(depth===2&&i>seg*.5)) spots.push([p.clone(),d.clone(),depth]); }
    if(depth===0){ rad[0]*=1.75; rad[1]*=1.18; pts[0].y-=.12; }
    limbTube(B,pts,rad,[10,8,6,4,3][depth],t=>[0,.05,.25,.6,.9][depth]*(.3+t),open);
    if(depth===4){ return; } const kids=[4,3,3,2][depth], a0=rr(0,6.28);
    for(let k=0;k<kids;k++){ const at=depth===0?seg-(k%2):Math.max(1,Math.round(seg*(k===0?1:rr(.42,.95)))), o=pts[at], dd=pts[at].clone().sub(pts[at-1]).normalize(); let side;
      if(depth===0){ const a=a0+k/kids*6.283+rr(-.3,.3); side=new V3(Math.cos(a),rr(.55,1.05),Math.sin(a)); } else { const s=new V3(-dd.z,0,dd.x).normalize().multiplyScalar(k%2?1:-1); side=dd.clone().multiplyScalar(k===0?1.1:.62).addScaledVector(s,k===0?rr(-.3,.3):rr(.6,1)).add(new V3(0,rr(.0,.55),0)); const out=new V3(o.x,0,o.z); if(out.lengthSq()>.01) side.addScaledVector(out.normalize(),.22); }
      grow(o,side,len*(depth===0?rr(1.35,1.7):depth===1?rr(.64,.80):rr(.56,.70)),rad[at]*(depth===0?rr(.58,.76):k===0?.9:rr(.5,.72)),depth+1); } };
  grow(new V3(0,0,0),new V3(rr(-.25,.25),1,rr(-.25,.25)),1.30,.20,0);
  /* blossom: small sprays along the outer branches, lit as one soft crown */
  const mid=new V3(); let top=0; spots.forEach(s=>{ mid.add(s[0]); top=Math.max(top,s[0].y); }); mid.multiplyScalar(1/spots.length); mid.y-=.9; const q=new THREE.Quaternion(), e=new THREE.Euler(), v=new V3(), n=new V3(), jt=new V3(), g=new V3(), per=detail?1.6:3.7;
  for(const [c,d,dep] of spots){ const hole=.5+.5*Math.sin(c.x*3.1+1.3+c.y*1.1)*Math.sin(c.z*3.3+.4+c.y*2.3); let m=per*(dep===4?1:dep===3?.62:.18)*(hole<.36?.12:hole<.5?.7:1); m=Math.floor(m)+(rng()<m%1?1:0);
    for(let k=0;k<m;k++){ const s=rr(.29,.46)*(detail?1.35:1), qd=Math.floor(rng()*4), ux=(qd%2)*.5, uy=(qd>>1)*.5; jt.set(rr(-.13,.13),rr(-.06,.16),rr(-.13,.13)).add(c); q.setFromEuler(e.set(rr(-1.1,1.1)-.4,rr(0,6.28),rr(-1.1,1.1)));
      const depthIn=THREE.MathUtils.clamp((jt.y-mid.y)/(top-mid.y)*.7+Math.hypot(jt.x-mid.x,jt.z-mid.z)/5.2,0,1), ids=[]; g.set(0,0,1).applyQuaternion(q);
      for(let w=0;w<4;w++){ const cx=w&1, cy=w>>1; v.set((cx-.5)*s,(cy-.5)*s,Math.abs(cx-cy)*.12*s).applyQuaternion(q).add(jt); n.copy(v).sub(mid).normalize(); n.multiplyScalar(1.0).addScaledVector(g,g.dot(n)>0?.45:-.45).normalize(); ids.push(B.v(v,n,ux+cx*.5,uy+cy*.5,.30+.70*depthIn,.8+.2*rng(),0)); }
      B.quad(ids[0],ids[1],ids[2],ids[3]); } }
  return B.geo(); }

/* ============================================================ grass and flowers: real blades, no pictures
   aG.x: 1 takes the colour of the meadow, 0 has its own; aG.y: how far it bends */
const BLADE_V=`attribute vec3 color; attribute vec2 aG; varying vec3 vC,vP; varying float vT; uniform sampler2D uNoise,uData;
 ${'${LIT}'}
 void main(){ vec3 o=vec3(instanceMatrix[3]); vec4 w=instanceMatrix*vec4(position,1.0); 
  float g=sin(uTime*1.3+o.x*.8+o.z*1.1)+.6*sin(uTime*2.9+o.x*2.3-o.z); w.xyz+=vec3(.020,0.0,.012)*g*aG.y;
  vec4 nb=textureLod(uNoise,o.xz*.0131+.37,0.0), nc=textureLod(uNoise,o.xz*.00171+.61,0.0), na=textureLod(uNoise,o.xz*.11,0.0);
  vec3 tint=mix(vec3(.88,.90,.74),vec3(1.50,1.13,.88),clamp(nb.r*.75+nc.r*.55-.15,0.0,1.0))*(.72+.5*na.a);
  float shade=textureLod(uData,vec2(o.x/160.0+.5,.5-o.z/160.0),0.0).b;
  vec3 c=color*mix(vec3(1.0),tint*INSTC,aG.x); vec3 n=normalize(vec3(0.0,1.0,0.0)+normalize(mat3(instanceMatrix)*normal)*mix(.75,.35,aG.x));
  float sh=sunShade(w.xyz+vec3(0,.06,0),vec3(0,1,0))*(1.0-.86*shade); vec3 vd=normalize(w.xyz-cameraPosition); float nl=max(dot(n,SUND)*.75+.25,0.0);
  float tip=clamp(position.y*7.0,0.0,1.0); vC=c*(SUNC*sh*(nl+tip*(.25+1.5*pow(max(dot(vd,normalize(vec3(SUND.x,SUND.y*.5,SUND.z))),0.0),3.0)*.55))+skyOn(n)*(1.0-.4*shade))*mix(.50,1.0,mix(1.0,tip,aG.x));
  vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
export function bladeMaterial(U,y0){ return new THREE.ShaderMaterial({uniforms:Object.assign({uNoise:U.uNoise,uData:U.uData},R.LIT),side:THREE.DoubleSide,
  vertexShader:BLADE_V.replace('${LIT}',R.litGLSL(4)).replace('INSTC','instanceColor').replace('attribute vec3 color;','attribute vec3 color;'),
  fragmentShader:`varying vec3 vC,vP; ${R.airGLSL(y0)} void main(){ gl_FragColor=vec4(airOn(vC,vP-cameraPosition),1.0); }`}); }

function soup(){ const P=[],N=[],C=[],G=[]; const c=new THREE.Color(); return {P,N,C,G, tri(a,b,d,n,ca,cb,cd,mix,h){ [[a,ca],[b,cb],[d,cd]].forEach(([p,k])=>{ P.push(p[0],p[1],p[2]); N.push(n[0],n[1],n[2]); C.push(k.r,k.g,k.b); G.push(mix,Math.max(0,p[1])*h); }); },
  geo(){ const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(P,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3)); g.setAttribute('color',new THREE.Float32BufferAttribute(C,3)); g.setAttribute('aG',new THREE.Float32BufferAttribute(G,2)); return g; } }; }
const col=(h,s,l)=>new THREE.Color().setHSL(h,s,l,THREE.SRGBColorSpace);
/* a tuft of n blades, about 40 cm across */
export function tuftGeo(rng,n,wide=1){ const rr=(a,b)=>a+(b-a)*rng(), S=soup();
  for(let i=0;i<n;i++){ const a=rr(0,6.28), r=Math.sqrt(rng())*.21, x=Math.cos(a)*r, z=Math.sin(a)*r, h=rr(.05,.125)*(1.15-r*2), l=rr(.3,1)*h, b=a+rr(-1.2,1.2), w=rr(.0032,.0055)*wide, fx=Math.cos(b), fz=Math.sin(b), sx=-fz*w, sz=fx*w, dry=rng()<.07, c0=col(.21,.50,.17), c1=dry?col(.13,.42,.50):col(rr(.195,.245),rr(.46,.60),rr(.27,.38)), c2=c1.clone().multiplyScalar(1.25);
    const m=[x+fx*l*.30,h*.58,z+fz*l*.30], t=[x+fx*l*.95,h*(1-.28*l/h),z+fz*l*.95], nn=[fx,.4,fz]; S.tri([x-sx,0,z-sz],[x+sx,0,z+sz],[m[0]+sx*.8,m[1],m[2]+sz*.8],nn,c0,c0,c1,1,1); S.tri([x-sx,0,z-sz],[m[0]+sx*.8,m[1],m[2]+sz*.8],[m[0]-sx*.8,m[1],m[2]-sz*.8],nn,c0,c1,c1,1,1); S.tri([m[0]-sx*.8,m[1],m[2]-sz*.8],[m[0]+sx*.8,m[1],m[2]+sz*.8],t,nn,c1,c1,c2,1,1); }
  return S.geo(); }
export function tulipGeo(rng,hue){ const rr=(a,b)=>a+(b-a)*rng(), S=soup(), H=rr(.25,.32), bx=rr(-.03,.03), bz=rr(-.03,.03), g0=col(.27,.35,.24), g1=col(.26,.38,.36), top=[bx,H,bz];
  for(let k=0;k<3;k++){ const a=k*2.094, b=a+2.094, p=(q,y,r)=>[bx*y/H+Math.cos(q)*r,y,bz*y/H+Math.sin(q)*r]; const n=[Math.cos(a+1),.2,Math.sin(a+1)]; S.tri(p(a,0,.0042),p(b,0,.0042),p(a,H,.0036),n,g0,g0,g1,0,.6); S.tri(p(b,0,.0042),p(b,H,.0036),p(a,H,.0036),n,g0,g1,g1,0,.6); }
  for(let k=0;k<3;k++){ const a=rr(0,6.28), L=rr(.15,.23), w=.016, fx=Math.cos(a), fz=Math.sin(a), P=t=>[fx*L*.75*t*t+fx*.008,L*(t*1.15-.35*t*t),fz*L*.75*t*t+fz*.008], W=t=>w*Math.sin(3.14*(t*.85+.12)); for(let i=0;i<4;i++){ const t0=i/4,t1=(i+1)/4,A=P(t0),B=P(t1),w0=W(t0),w1=W(t1)*(i===3?.1:1),n=[-fx*.5,.8,-fz*.5], c=g0.clone().lerp(g1,t0), c2=g0.clone().lerp(g1,t1); S.tri([A[0]-fz*w0,A[1],A[2]+fx*w0],[A[0]+fz*w0,A[1],A[2]-fx*w0],[B[0]-fz*w1,B[1],B[2]+fx*w1],n,c,c,c2,0,.4); S.tri([A[0]+fz*w0,A[1],A[2]-fx*w0],[B[0]+fz*w1,B[1],B[2]-fx*w1],[B[0]-fz*w1,B[1],B[2]+fx*w1],n,c,c2,c2,0,.4); } }
  for(let k=0;k<6;k++){ const a=k*1.0472+rr(-.08,.08), inr=k%2?.0:.004, h=rr(.058,.068), prof=[[0,.004,.006],[.28,.024-inr,.0165],[.62,.026-inr,.0165],[.86,.021-inr,.010],[1,.016-inr,.0008]], cA=col(hue,.80,.30), cB=col(hue+rr(-.005,.012),.88,rr(.42,.49)), cC=col(hue+.02,.90,.56);
    for(let i=0;i<4;i++){ const [t0,r0,w0]=prof[i],[t1,r1,w1]=prof[i+1], fx=Math.cos(a),fz=Math.sin(a), q=(t,r,w,s)=>[top[0]+fx*(r-(s?w*.28:0))-fz*w*s,H+t*h,top[2]+fz*(r-(s?w*.28:0))+fx*w*s], c0=cA.clone().lerp(cB,Math.min(1,t0*2)).lerp(cC,t0*t0*.5), c1=cA.clone().lerp(cB,Math.min(1,t1*2)).lerp(cC,t1*t1*.5); for(const s of [-1,1]){ const n=[fx-fz*s*.5,.25,fz+fx*s*.5]; S.tri(q(t0,r0,w0,0),q(t0,r0,w0,s),q(t1,r1,w1,0),n,c0,c0,c1,0,.6); S.tri(q(t0,r0,w0,s),q(t1,r1,w1,s),q(t1,r1,w1,0),n,c0,c1,c1,0,.6); } } }
  return S.geo(); }
/* a handful of small white flowers on thin stems */
export function daisyGeo(rng){ const rr=(a,b)=>a+(b-a)*rng(), S=soup();
  for(let f=0;f<7;f++){ const a=rr(0,6.28), r=Math.sqrt(rng())*.13, x=Math.cos(a)*r, z=Math.sin(a)*r, h=rr(.07,.13), R=rr(.013,.019), tx=rr(-.35,.35), tz=rr(-.35,.35), g=col(.25,.4,.28), w=col(.12,.25,rr(.90,.96)), w2=col(.95,.2,.80), y=col(.125,.85,.52);
    S.tri([x-.0014,0,z],[x+.0014,0,z],[x,h,z],[0,.5,1],g,g,g,0,.8); S.tri([x,0,z-.0014],[x,0,z+.0014],[x,h,z],[1,.5,0],g,g,g,0,.8); const P=(q,rad,up)=>{ const X=Math.cos(q)*rad,Z=Math.sin(q)*rad; return [x+X,h+up-X*tx-Z*tz,z+Z]; }, n=[tx,1,tz];
    for(let k=0;k<8;k++){ const q=k*.7854+rr(-.08,.08); S.tri(P(q,.002,0),P(q-.30,R*.72,.002),P(q+.30,R*.72,.002),n,w2,w,w,0,.8); S.tri(P(q-.30,R*.72,.002),P(q,R*1.08,.0),P(q+.30,R*.72,.002),n,w,w,w,0,.8); } for(let k=0;k<5;k++) S.tri(P(k*1.2566,.0052,.003),P((k+1)*1.2566,.0052,.003),P(0,0,.006),n,y,y,y,0,.8); }
  return S.geo(); }

/* ============================================================ rocks and the stones of the path */
export function rockMaterial(U,y0,taps){ return new THREE.ShaderMaterial({uniforms:Object.assign({uNoise:U.uNoise,uData:U.uData},R.LIT),
  vertexShader:`attribute vec3 aK; varying vec3 vK; ${VARY} void main(){ vK=aK; vP=position; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }`,
  fragmentShader:`varying vec3 vK; ${VARY} uniform sampler2D uNoise,uData; ${R.airGLSL(y0)} ${R.litGLSL(taps)}
   vec4 tri(vec3 p, vec3 w){ return texture2D(uNoise,p.zy)*w.x+texture2D(uNoise,p.xz)*w.y+texture2D(uNoise,p.xy)*w.z; }
   void main(){ vec3 n=normalize(vN), w=pow(abs(n),vec3(4.0)); w/=w.x+w.y+w.z; vec3 ray=vP-cameraPosition; vec4 a=tri(vP*.55,w), b=tri(vP*2.3+.4,w), d=tri(vP*7.1,w); float h=a.r*.40+b.g*.34+d.r*.26;
    vec3 dx=dFdx(vP),dy=dFdy(vP),r1=cross(dy,n),r2=cross(n,dx); float det=dot(dx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); vec3 N=normalize(abs(det)*n-g*.030*smoothstep(26.0,6.0,length(ray)));
    vec3 c=mix(vec3(.120,.112,.106),vec3(.330,.300,.265),smoothstep(.25,.75,h))*(.80+.5*a.a); c=mix(c,vec3(.30,.215,.140),smoothstep(.55,.75,b.r)*.35);
    c=mix(c,vec3(.36,.335,.30)*(.55+.9*(a.r*.5+b.r*.5)),vK.z*.85); N=normalize(mix(N,n,vK.z*.62));
    float moss=smoothstep(.58,.72,a.r*.55+b.r*.25+n.y*.22)*vK.x; c=mix(c,vec3(.055,.075,.020)*(.6+d.g),moss*.85); c*=mix(.42,1.0,vK.y);
    float shd=texture2D(uData,vec2(vP.x/160.0+.5,.5-vP.z/160.0)).b*step(abs(vP.x),79.0)*step(abs(vP.z),79.0);
    float sh=sunShade(vP,n)*(1.0-.8*shd); vec3 r=c*(SUNC*max(dot(N,SUND),0.0)*sh+skyOn(N)*mix(.55,1.0,vK.y)*(1.0-.35*shd)); vec3 hv=normalize(SUND-normalize(ray)); r+=SUNC*sh*pow(max(dot(N,hv),0.0),22.0)*.045*(1.0-moss);
    gl_FragColor=vec4(airOn(r,ray),1.0); }`}); }
/* one stone: a ball cut by planes and worn round; sx,sy,sz are its half sizes */
export function rockGeo(rng,detail,flat){ const rr=(a,b)=>a+(b-a)*rng(), g=new THREE.IcosahedronGeometry(1,detail), p=g.attributes.position, cuts=[], v=new V3(); for(let i=0;i<(flat?9:12);i++){ const n=new V3(rr(-1,1),rr(-.6,1),rr(-1,1)).normalize(); if(flat) n.y*=.15; cuts.push([n.normalize(),rr(.62,.90)]); }
  const s=[rr(0,9),rr(0,9),rr(0,9)]; for(let i=0;i<p.count;i++){ v.fromBufferAttribute(p,i); for(const [n,d] of cuts){ const k=v.dot(n)-d; if(k>0) v.addScaledVector(n,-k*.86); } if(flat) v.y=Math.sign(v.y)*Math.min(Math.abs(v.y),.62); const w=1+.045*Math.sin(v.x*5+s[0])*Math.sin(v.y*6+s[1])+.03*Math.sin(v.z*9+s[2]+v.x*4)+.018*Math.sin(v.x*17+s[1])*Math.sin(v.z*15); v.multiplyScalar(w); p.setXYZ(i,v.x,v.y,v.z); } g.deleteAttribute('uv'); g.deleteAttribute('normal'); const m=mergeVertices(g,1e-3); m.computeVertexNormals(); return m; }

/* ============================================================ planting */
export const mulberry=s=>()=>{ s|=0; s=s+0x6D2B79F5|0; let t=Math.imul(s^s>>>15,1|s); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; };
const _m=new THREE.Matrix4(), _q=new THREE.Quaternion(), _e=new THREE.Euler();
const mat=(x,y,z,ry,sx,sy,sz,rx=0,rz=0)=>_m.compose(new V3(x,y,z),_q.setFromEuler(_e.set(rx,ry,rz,'YXZ')),new V3(sx,sy,sz));

/* where the spruces stand. A few groups are placed by hand, because they hold the picture together; the rest come up by themselves.
   Returns [x, z, height, near] with near: 0 one may walk up to it, 1 further off */
export function placeSpruces(T,o){ const rng=mulberry(4411), rr=(a,b)=>a+(b-a)*rng(), L=[], ok=(x,z,gap)=>{ if(o.SAKURA.some(q=>Math.hypot(q[0]-x,q[1]-z)<6.5)) return false; for(const k in o.ZONE) if(Math.hypot(o.ZONE[k][0]-x,o.ZONE[k][1]-z)<8.5) return false; if(o.walk.some(p=>Math.hypot(p.x-x,p.z-z)<4)) return false; if(T.piste(x,z)) return false; if(z<-10&&T.edge(x,z)<5&&z>-40) return false; if(z>4&&Math.abs(x-2)<7+z*.42) return false; if(z>6&&x>-2&&x<34) return false; return L.every(t=>Math.hypot(t[0]-x,t[1]-z)>gap); };
  const put=(x,z,h)=>L.push([x,z,h,Math.hypot(x,z)<62?0:1]);
  for(const [cx,cz,list] of [[-29,-15,[[0,0,10],[3.0,-2.6,8],[-3.2,-3.6,9.5],[1,-6,11]]],[-21,-27,[[0,0,11.5],[3.1,1.6,7.5],[-3.4,1,9],[2,-4.4,10]]],[-12,-30,[[0,0,12],[3.2,-2,8.5],[-2.6,-2.6,6]]],[-1.5,-36,[[0,0,8],[2.6,2.0,12.5],[4.6,-1.6,6.5]]],[-8,-50,[[0,0,13],[3,1,9]]],[-36,-2,[[0,0,12],[-3,-4,14],[1.5,-7.5,11]]],[-33,16,[[0,0,13],[-4,3,12],[1,6.4,10]]],[17,16,[[14,-6,12],[17,-2,14],[19,-8,11]]]]) for(const [dx,dz,h] of list){ const x=cx+dx, z=cz+dz; if(ok(x,z,2)) put(x,z,h); }
  let guard=0; while(L.length<o.count&&guard++<9000){ const a=rr(0,6.283), r=30+Math.pow(rng(),1.25)*118, x=Math.cos(a)*r, z=Math.sin(a)*r; const f=T.fbm(x*.021+40,z*.021+11,3), open=z<-22&&x>-34&&x<40?.075*(1-Math.min(1,Math.max(0,(-z-95)/40))):0; if(f<.50+(z>0?.03:0)+open) continue; if(!ok(x,z,3.2+rr(0,2.5))) continue; put(x,z,rr(6,9.5)+Math.pow(rng(),2.4)*6); }
  return L; }

export function plantMaterials(U,y0,MOBILE){ const taps=MOBILE?4:9; return {
  fir:leafMaterial(U,y0,taps,{wind:.05,bark:['.060','.046','.036','2.2,.30'],bump:'.9',through:'.35',wrap:'.22',keep:'.30'}),
  pink:leafMaterial(U,y0,taps,{wind:.022,edge:'.10,.38',bark:['.150','.112','.088','2.2,.45'],bump:'.7',through:'.75',wrap:'.45',keep:'.26',glow:'vec3(1.0,.62,.62)'}),
  far:farMaterial(U,y0), blade:bladeMaterial(U,y0), rock:rockMaterial(U,y0,taps) }; }
export async function plantAll(o){
  const {scene,H,T,U,y0,MOBILE,ver,half,pause,walk,ZONE,SAKURA,spruces}=o, rng=mulberry(20270401), rr=(a,b)=>a+(b-a)*rng(), c=new THREE.Color(), S={high:1,med:.62,low:.34}, counted=[], tx=n=>loadTex('tex/'+n+half+'.webp'+ver,{srgb:!n.endsWith('-n'),repeat:false,aniso:4});
  const inst=(geo,m,list,look,opt={})=>{ if(opt.sort) list.sort((a,b)=>Math.hypot(a[0]-9,a[1]-19)-Math.hypot(b[0]-9,b[1]-19)); const im=new THREE.InstancedMesh(geo,m.m||m,Math.max(1,list.length)); list.forEach((e,i)=>{ im.setMatrixAt(i,look(e,c.setRGB(1,1,1))); im.setColorAt(i,c); }); im.count=list.length; im.frustumCulled=false; if(opt.cast){ im.castShadow=true; im.customDepthMaterial=m.dep; } im.receiveShadow=false; im.name=opt.name||''; im.renderOrder=opt.order||2; scene.add(im); return im; };
  const level=t=>{ for(const [im,full,min] of counted) im.count=Math.max(min||0,Math.round(full*S[t])); };
  /* spruces */
  const {fir,far,pink,blade,rock}=o.mats, pics=[tx('spruce').then(t=>{ fir.u.t.value=t; }),tx('spruce-n').then(t=>{ fir.u.tn.value=t; })];
  for(let v=0;v<6;v++){ const near=v<4, g=spruceGeo(mulberry(70+v),near?(MOBILE?1:0):1), list=spruces.filter((s,i)=>near?s[3]===0&&i%4===v:s[3]===1&&i%2===v-4); inst(g,fir,list,(s,k)=>{ const h=s[2]/12; const b=rr(.80,1.25), y=rng(); k.setRGB(b*(1.75+.75*y),b*(1.12+.12*y),b*(1.75-.35*y)); const w=h*rr(.92,1.24); return mat(s[0],H(s[0],s[1])-.12,s[1],rr(0,6.28),w,h,w,rr(-.02,.02),rr(-.02,.02)); },{cast:near,sort:1,name:near?'spruce':'spruce2'}); if(v%2) await pause(); }
  /* the wood further off, up to a kilometre and more */
  { const list=[]; pics.push(tx('firs').then(t=>{ far.u.t.value=t; }),tx('firs-n').then(t=>{ far.u.tn.value=t; })); const want=MOBILE?3400:9000; let g=0; while(list.length<want&&g++<want*14){ const a=rr(-Math.PI,Math.PI), r=100+Math.pow(rng(),1.35)*1250, x=Math.sin(a)*r, z=-Math.cos(a)*r; if(Math.abs(a)>1.9&&rng()<.6) continue; const w=T.wood(x,z)+(r>150?.0:-.2); if(w<rr(.15,.85)) continue; if(T.piste(x,z)) continue; list.push([x,z,rr(8,15)]); if(g%900===0) await pause(); }
    const q=new THREE.PlaneGeometry(1,1); q.translate(0,.5,0); const im=inst(q,far,list,(s,k)=>{ const h=s[2]/12; const b=rr(.8,1.25), y=rng(); k.setRGB(b*(1.7+.7*y),b*(1.12+.12*y),b*(1.8-.3*y)); return mat(s[0],H(s[0],s[1])-.4,s[1],0,h,h,h); },{name:'far',order:6}); counted.push([im,list.length,0]); }
  await pause();
  /* cherries */
  pics.push(tx('blossom').then(t=>{ pink.u.t.value=t; }),tx('blossom-n').then(t=>{ pink.u.tn.value=t; }));
  for(let v=0;v<2;v++){ const g=cherryGeo(mulberry([912,377][v]),MOBILE?1:0); inst(g,pink,SAKURA.filter((s,i)=>i%2===v),(s,k)=>{ const i=SAKURA.indexOf(s); k.setHSL([.975,.96,.99][i%3],.55,[.92,.90,.93][i%3]).multiplyScalar(1.10); return mat(s[0],H(s[0],s[1]),s[1],s[3]||i*2.4+.6,s[2],s[2],s[2]); },{cast:true,sort:1,order:1,name:'cherry'}); await pause(); }
  /* grass: thick by the path and in front, thinner further off */
  const free=(x,z,gap)=>{ if(Math.abs(x)<6.15&&Math.abs(z)<3.9) return false; if(T.season(x,z)<.62) return false; if(Math.hypot(x-ZONE.yurt[0],z-ZONE.yurt[1])<3.25||Math.hypot(x+13.2,z-.6)<1.9) return false; if(Math.hypot(x-ZONE.circle[0],z-ZONE.circle[1])<2.6) return false; for(const p of walk) if(Math.abs(p.x-x)<gap&&Math.abs(p.z-z)<gap&&Math.hypot(p.x-x,p.z-z)<gap) return false; return true; };
  { const full=MOBILE?5200:12500, tg=[tuftGeo(mulberry(1),MOBILE?13:20),tuftGeo(mulberry(2),MOBILE?13:20),tuftGeo(mulberry(3),MOBILE?7:11,1.3)], L=[[],[],[]]; let g=0, n=0; while(n<full&&g++<full*4){ const a=rr(0,6.283), r=Math.pow(rng(),.72)*27, x=2+Math.cos(a)*r*1.05, z=6+Math.sin(a)*r*.95; if(!free(x,z,rr(.42,.75))) continue; if(T.fbm(x*.35+3,z*.35,2)<rr(.18,.52)) continue; L[Math.hypot(x-4,z-9)<9.5?n&1:2].push([x,z,r]); n++; if(g%1500===0) await pause(); }
    /* near the path the tufts are full; further off there are fewer blades and each is wider */
    for(let v=0;v<3;v++){ const im=inst(tg[v],blade,L[v],(s,k)=>{ const h=rr(.65,1.25)*(.55+1.5*Math.pow(T.fbm(s[0]*.18,s[1]*.18,2),1.4)); k.setHSL(rr(.19,.25),rr(.05,.30),rr(.72,1)); return mat(s[0],H(s[0],s[1])-.012,s[1],rr(0,6.28),1.05,h,1.05); },{name:'grass',order:3}); counted.push([im,L[v].length,0]); } }
  await pause();
  /* flowers: the first beds are placed by hand, near the workshop and the path */
  const fr=mulberry(77), fq=(a,b)=>a+(b-a)*fr(), spot=(b)=>{ const a=fq(0,6.283), r=Math.sqrt(fr())*b[2]; return [b[0]+Math.cos(a)*r,b[1]+Math.sin(a)*r]; };
  { const beds=[[2.7,9.4,.42,11],[2.2,12.6,.5,9],[5.6,8.0,.45,9],[-3.4,8.6,.4,7],[-6.4,8.4,.45,7],[-10.6,5.2,.5,7],[-.6,14.6,.5,8],[.3,18.6,.5,6]], L=[[],[]]; for(const b of beds) for(let i=0;i<b[3];i++){ const p=spot(b); if(free(p[0],p[1],.35)) L[i%2].push(p); } for(let v=0;v<2;v++) inst(tulipGeo(mulberry(31+v),v?.985:.008),blade,L[v],(s,k)=>{ const z=fq(1.25,1.7); return mat(s[0],H(s[0],s[1])-.01,s[1],fq(0,6.28),z,z,z,fq(-.08,.08),fq(-.08,.08)); }); }
  { const beds=[[6.8,9.4,1.3],[4.6,12.2,1.0],[8.6,6.6,1.2],[-3.6,9.8,1.2],[-9.4,9.2,1.6],[-13.4,5.6,1.8],[-7.6,-6.4,1.6],[2.4,15.4,1.2],[-12.6,-5.2,1.6],[9.4,11.6,1.4],[-1.4,7.0,.9],[4.0,7.0,.7]], L=[[],[]]; for(let i=0;i<beds.length*16;i++){ const p=spot(beds[i%beds.length]); if(free(p[0],p[1],.4)) L[i%2].push(p); } for(let v=0;v<2;v++) inst(daisyGeo(mulberry(41+v)),blade,L[v],(s,k)=>{ const z=fq(.8,1.3); return mat(s[0],H(s[0],s[1])-.01,s[1],fq(0,6.28),z,z,z); }); }
  /* stones of the path and boulders: one mesh */
  { const G=[], sr=mulberry(99), sq=(a,b)=>a+(b-a)*sr(), add=(g,x,z,ry,sx,sy,sz,up,moss,n,slab)=>{ const m=new THREE.Matrix4().compose(new V3(x,H(x,z)+up,z),new THREE.Quaternion().setFromUnitVectors(new V3(0,1,0),n||new V3(0,1,0)).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0,1,0),ry)),new V3(sx,sy,sz)); g=g.clone(); g.applyMatrix4(m); g.computeVertexNormals(); const p=g.attributes.position, k=new Float32Array(p.count*3); for(let i=0;i<p.count;i++){ const h=p.getY(i)-H(p.getX(i),p.getZ(i)); k[i*3]=moss; k[i*3+2]=slab||0; k[i*3+1]=THREE.MathUtils.smoothstep(h,-.02,.10+sy*.25); } g.setAttribute('aK',new THREE.BufferAttribute(k,3)); G.push(g); };
    const flat=[0,1,2,3,4].map(i=>rockGeo(mulberry(200+i),MOBILE?2:4,true)), bold=[0,1,2,3].map(i=>rockGeo(mulberry(300+i),MOBILE?3:5,false));
    o.steps.forEach((p,i)=>add(flat[i%5],p.x,p.z,sq(0,6.28),p.r*sq(.98,1.18),.085,p.r*sq(.76,.94),.018,.18,p.n,1));
    for(const [x,z,s,k] of [[3.4,9.6,.52,0],[4.3,10.2,.78,1],[2.9,10.5,.30,2],[8.0,7.4,.86,3],[8.9,8.2,.42,0],[7.1,8.1,.26,1],[10.2,1.4,.40,2],[9.0,3.6,.30,3],[-2.6,10.6,.30,0],[-7.2,2.6,.34,1],[-4.4,14.6,.55,3],[-12.6,3.4,.5,2],[-19.2,5.6,.8,0],[-9.6,-7.8,.7,1],[13.4,-3.2,.62,2],[14.8,3.0,.9,3],[-22.5,-8.4,1.1,1],[6.6,13.8,.34,2],[-1.0,16.4,.42,0]]) if(!walk.some(p=>Math.hypot(p.x-x,p.z-z)<s+.25)) add(bold[k],x,z,sq(0,6.28),s*sq(.95,1.25),s*sq(.62,.80),s*sq(.75,1),s*.16,1);
    for(let i=0;i<(MOBILE?40:110);i++){ const a=sq(0,6.28), r=5+sr()*19, x=Math.cos(a)*r, z=Math.sin(a)*r+3, s=sq(.04,.13); if(Math.abs(x)<6.6&&Math.abs(z)<4.2) continue; if(Math.hypot(x-ZONE.yurt[0],z-ZONE.yurt[1])<3.6) continue; add(flat[i%5],x,z,sq(0,6.28),s,s*.7,s*.8,s*.1,.3); }
    const m=new THREE.Mesh(mergeGeometries(G),rock); m.castShadow=true; m.frustumCulled=false; m.name='rocks'; scene.add(m); }
  await Promise.all(pics); level(o.tier); return {level};
}
