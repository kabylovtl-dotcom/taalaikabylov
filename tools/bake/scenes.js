/* Высокополигональные исходники для карт: трава, хвойные лапы, соцветия, прошлогодняя земля.
   Открывается только пекарем (tools/bake/gpu.mjs), в сайт не попадает. */
import * as THREE from 'three';
const PI=Math.PI, V3=THREE.Vector3; let seed=1;
const rng=()=>{ seed|=0; seed=seed+0x6D2B79F5|0; let t=Math.imul(seed^seed>>>15,1|seed); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }, rr=(a,b)=>a+(b-a)*rng();
const hsl=(h,s,l)=>new THREE.Color().setHSL(h,s,l,THREE.SRGBColorSpace);

/* копилка треугольников: точка, нормаль, цвет */
function soup(){ const P=[],N=[],C=[]; const q=new V3(), e1=new V3(), e2=new V3();
  return { P,N,C, tri(a,b,c,ca,cb,cc){ e1.subVectors(b,a); e2.subVectors(c,a); q.crossVectors(e1,e2).normalize(); for(const [v,k] of [[a,ca],[b,cb||ca],[c,cc||ca]]){ P.push(v.x,v.y,v.z); N.push(q.x,q.y,q.z); C.push(k.r,k.g,k.b); } },
    mesh(){ const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(P,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3)); g.setAttribute('color',new THREE.Float32BufferAttribute(C,3)); return new THREE.Mesh(g); } }; }

/* изогнутая лента: травинка или лепесток; pts: средняя линия, w: ширина, n: нормаль */
function ribbon(S,pts,w,side,ca,cb,fold=0){ for(let i=0;i<pts.length-1;i++){ const k0=i/(pts.length-1), k1=(i+1)/(pts.length-1), w0=w(k0), w1=w(k1), a=pts[i], b=pts[i+1], up=new V3(0,fold,0), c0=ca.clone().lerp(cb,k0), c1=ca.clone().lerp(cb,k1);
  for(const s of [-1,1]){ const a1=a.clone().addScaledVector(side,s*w0).addScaledVector(up,w0), b1=b.clone().addScaledVector(side,s*w1).addScaledVector(up,w1); if(s>0){ S.tri(a,a1,b,c0,c0,c1); S.tri(a1,b1,b,c0,c1,c1); } else { S.tri(a,b,a1,c0,c1,c0); S.tri(a1,b,b1,c0,c1,c1); } } } }
function tube(S,a,b,ra,rb,c,n=6){ const d=b.clone().sub(a).normalize(), x=new V3(0,1,0).cross(d); if(x.lengthSq()<1e-3) x.set(1,0,0); x.normalize(); const y=d.clone().cross(x); for(let i=0;i<n;i++){ const p=k=>x.clone().multiplyScalar(Math.cos(k/n*2*PI)).addScaledVector(y,Math.sin(k/n*2*PI)); const u=p(i), v=p(i+1); const A=a.clone().addScaledVector(u,ra),B=a.clone().addScaledVector(v,ra),C=b.clone().addScaledVector(u,rb),D=b.clone().addScaledVector(v,rb); S.tri(A,B,C,c); S.tri(B,D,C,c); } }

/* ---------- кусок луга 1x1, сшитый по краям ---------- */
function grass(){ const S=soup(), G=new THREE.Group();
  for(let i=0;i<15000;i++){ const x=rng(), z=rng(), cl=.5+.5*Math.sin(x*12.566+Math.sin(z*6.283)*1.4)*Math.cos(z*12.566+Math.sin(x*6.283)), L=rr(.018,.050)*(.75+.5*cl), a=rr(0,2*PI), lean=rr(.45,1.35), w=rr(.0011,.0021), dry=rng()<.09, h=dry?rr(.10,.13):rr(.185,.245)+.02*cl, s=dry?rr(.30,.45):rr(.42,.62), l=dry?rr(.42,.60):rr(.27,.41);
    const pts=[]; for(let k=0;k<=3;k++){ const t=k/3; pts.push(new V3(x+Math.cos(a)*L*lean*t*t*.9+Math.cos(a)*L*.25*t, L*t*(1.05-.55*t*lean*.6)+rng()*.001, z+Math.sin(a)*L*lean*t*t*.9+Math.sin(a)*L*.25*t)); }
    ribbon(S,pts,t=>w*(1-t*t*.92),new V3(-Math.sin(a),0,Math.cos(a)),hsl(h,s,l*.55),hsl(h-.01,s,l),.35); }
  for(let i=0;i<420;i++){ const x=rng(), z=rng(), y=rr(.012,.026), r=rr(.0042,.0075), c=hsl(rr(.24,.29),rr(.38,.5),rr(.27,.37)); for(let k=0;k<3;k++){ const a=k*2.094+rng(), o=new V3(x+Math.cos(a)*r*.9,y,z+Math.sin(a)*r*.9); for(let q=0;q<7;q++){ const b0=q/7*2*PI,b1=(q+1)/7*2*PI; S.tri(o,new V3(o.x+Math.cos(b1)*r,y+.0015,o.z+Math.sin(b1)*r),new V3(o.x+Math.cos(b0)*r,y+.0015,o.z+Math.sin(b0)*r),c); } } }
  const m=S.mesh(); for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++){ const o=new THREE.Mesh(m.geometry); o.position.set(i,0,j); G.add(o); }
  return {root:G,cam:[0,1,1,0],w:1024,h:1024,bg:[.030,.026,.014],zr:[.0,.07]}; }

/* ---------- земля тропинки: крошка, камешки, хвоя, палые травинки ---------- */
function soil(){ const S=soup(), G=new THREE.Group(), ico=new THREE.IcosahedronGeometry(1,1).attributes.position;
  for(let i=0;i<5200;i++){ const x=rng(), z=rng(), big=rng()<.035, r=big?rr(.008,.019):rr(.0012,.0052), c=hsl(rr(.055,.10),rr(.10,.34),big?rr(.40,.58):rr(.22,.46)), v=[], j=[rr(.75,1.25),rr(.4,.8),rr(.75,1.25)], ph=rr(0,9); for(let k=0;k<ico.count;k++){ const X=ico.getX(k),Y=ico.getY(k),Z=ico.getZ(k), n=1+.22*Math.sin(X*3+ph)*Math.cos(Z*4+ph); v.push(new V3(x+X*r*j[0]*n,Y*r*j[1]*n+r*.15,z+Z*r*j[2]*n)); } for(let k=0;k<v.length;k+=3) S.tri(v[k],v[k+1],v[k+2],c); }
  for(let i=0;i<2600;i++){ const x=rng(), z=rng(), a=rr(0,6.28), L=rr(.008,.026), y=rr(.002,.012), c=rng()<.7?hsl(rr(.07,.12),rr(.25,.45),rr(.30,.55)):hsl(rr(.18,.24),.4,rr(.25,.38)); ribbon(S,[new V3(x,y,z),new V3(x+Math.cos(a)*L*.5,y+.002,z+Math.sin(a)*L*.5),new V3(x+Math.cos(a+.3)*L,y,z+Math.sin(a+.3)*L)],t=>.0008,new V3(-Math.sin(a),0,Math.cos(a)),c,c,.3); }
  const m=S.mesh(); for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++){ const o=new THREE.Mesh(m.geometry); o.position.set(i,0,j); G.add(o); }
  return {root:G,cam:[0,1,1,0],w:1024,h:1024,bg:[.052,.035,.022],zr:[0,.03]}; }

/* ---------- хвойная лапа: четыре разные, ствол внизу кадра, конец вверху ---------- */
function spruce(){ const S=soup();
  const needles=(a,b,len,dens,tip)=>{ const L=a.distanceTo(b), n=Math.ceil(L*dens), d=b.clone().sub(a).normalize(), side=new V3(-d.z,0,d.x); for(let i=0;i<n;i++){ const t=(i+rng())/n, p=a.clone().lerp(b,t), an=rr(0,2*PI), rad=side.clone().multiplyScalar(Math.cos(an)).add(new V3(0,Math.sin(an)*.8+.12,0)), v=rad.multiplyScalar(rr(.7,1)).addScaledVector(d,rr(.55,.95)).normalize(), l=len*rr(.75,1.15)*(1-.35*t*t), e=p.clone().addScaledVector(v,l), w=new V3().crossVectors(v,new V3(0,1,0)).normalize().multiplyScalar(rr(.0011,.0017)); if(!isFinite(w.x)) continue;
      const young=tip*t, c0=hsl(rr(.34,.40),rr(.26,.38),rr(.07,.12)), c1=hsl(rr(.29,.37)-.05*young,rr(.26,.40),rr(.15,.25)+.09*young); const m=p.clone().lerp(e,.55); m.y+=l*.03; S.tri(p.clone().add(w),p.clone().sub(w),m.clone().add(w),c0,c0,c1); S.tri(m.clone().add(w),p.clone().sub(w),m.clone().sub(w),c1,c0,c1); S.tri(m.clone().add(w),m.clone().sub(w),e,c1,c1,c1); } };
  const wood=hsl(.07,.28,.20);
  for(let q=0;q<4;q++){ const ox=(q%2)+.5, oz=(q>>1); const P=(x,y,t)=>new V3(ox+x,y,1+oz-.985+0-0+0,0).setZ(oz+1-(.012+t));      /* t: 0 у ствола .. 1 конец */
    const main=[], sw=rr(-.05,.05); for(let i=0;i<=12;i++){ const t=i/12; main.push(P(sw*Math.sin(t*3),.05*Math.sin(t*PI),t*.80)); }
    for(let i=0;i<12;i++){ tube(S,main[i],main[i+1],.010*(1-i/13),.010*(1-(i+1)/13),wood); needles(main[i],main[i+1],.030,560,i>8?1:0); }
    const n=12; for(let i=0;i<n;i++) for(const s of [-1,1]){ const t=.05+.88*(i+rr(0,.7))/n, k=t*12, j=Math.min(11,Math.floor(k)), a=main[j].clone().lerp(main[j+1],k-j), prof=Math.pow(Math.sin(PI*Math.min(1,.14+t*.80)),.75)*(1-t*.55), L=.50*prof*rr(.55,1.12), an=rr(.70,1.0)-t*.30, dir=new V3(s*Math.sin(an),0,-Math.cos(an));
      const pts=[a], m=6; let d=dir.clone(); for(let g=1;g<=m;g++){ d.add(new V3(-s*.05,-.055,-.04)).normalize(); pts.push(pts[g-1].clone().addScaledVector(d,L/m)); }
      for(let g=0;g<m;g++){ tube(S,pts[g],pts[g+1],.0042*(1-g/(m+1)),.0042*(1-(g+1)/(m+1)),wood,4); needles(pts[g],pts[g+1],.027,600,g>m-3?1:.2); }
      const kids=Math.round(L*13); for(let g=0;g<kids;g++) for(const s2 of [-1,1]){ const t2=.18+.72*(g+rng())/Math.max(1,kids), k2=t2*m, j2=Math.min(m-1,Math.floor(k2)), b=pts[j2].clone().lerp(pts[j2+1],k2-j2), dd=pts[j2+1].clone().sub(pts[j2]).normalize(), sd=new V3(-dd.z,0,dd.x).multiplyScalar(s2), v=dd.clone().multiplyScalar(.78).addScaledVector(sd,.62).add(new V3(0,-.16,0)).normalize(), e=b.clone().addScaledVector(v,L*.30*(1.05-t2)*rr(.7,1.1)); needles(b,e,.024,600,1); } } }
  return {root:S.mesh(),cam:[0,2,2,0],w:1024,h:1024,bg:null,zr:[-.25,.10]}; }

/* ---------- соцветия сакуры: четыре разных ---------- */
function blossom(){ const S=soup();
  const petal=(c,x,y,n,r,col0,col1,cup)=>{ /* лепесток из веера с выемкой на конце */ const rows=4, cols=4, at=(i,j)=>{ const t=i/rows, u=j/cols*2-1, wd=Math.sin(PI*Math.pow(t*.86+.07,.72))*.46, len=t*(1-(t>.9?.16*(1-Math.abs(u)):0)), z=cup*(t*t*.55-u*u*wd*.6)+.06*Math.sin(t*5+u*2); return c.clone().addScaledVector(x,u*wd*r).addScaledVector(y,len*r).addScaledVector(n,z*r); };
    const cc=t=>col0.clone().lerp(col1,Math.pow(t,.55)); for(let i=0;i<rows;i++) for(let j=0;j<cols;j++){ const a=at(i,j),b=at(i,j+1),d=at(i+1,j),e=at(i+1,j+1), c0=cc(i/rows),c1=cc((i+1)/rows); S.tri(a,b,d,c0,c0,c1); S.tri(b,e,d,c0,c1,c1); } };
  const flower=(c,n,r)=>{ const x=new V3(rng()-.5,rng()-.5,rng()-.5).cross(n).normalize(), y=n.clone().cross(x), a0=rr(0,6.28), cup=rr(.25,.95), h=rr(.925,.965), l=rr(.82,.93), c1=hsl(h,rr(.50,.80),l), c0=hsl(h-.01,.62,l-.22);
    for(let k=0;k<5;k++){ const a=a0+k*2*PI/5+rr(-.08,.08), dx=x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y,Math.sin(a)), px=x.clone().multiplyScalar(-Math.sin(a)).addScaledVector(y,Math.cos(a)); petal(c.clone().addScaledVector(n,rng()*.004),px,dx,n,r*rr(.92,1.08),c0,c1,cup); }
    for(let k=0;k<11;k++){ const a=rr(0,6.28), v=n.clone().addScaledVector(x,Math.cos(a)*.55).addScaledVector(y,Math.sin(a)*.55).normalize(), e=c.clone().addScaledVector(v,r*rr(.30,.46)); tube(S,c,e,.0010,.0008,hsl(.95,.5,.62),3); tube(S,e,e.clone().addScaledVector(v,.0045),.0026,.0020,hsl(.12,.75,.52),4); } };
  const wood=hsl(.03,.16,.20);
  for(let q=0;q<4;q++){ const O=new V3((q%2)+.5,0,(q>>1)+.5), tw=[]; for(let i=0;i<8;i++){ const a=i*.785+rr(-.3,.3), L=rr(.30,.40); let p=O.clone(), d=new V3(Math.cos(a),rr(-.3,.4),Math.sin(a)).normalize(); for(let k=0;k<4;k++){ const e=p.clone().addScaledVector(d,L/4); tube(S,p,e,.0065*(1-k*.2),.0065*(1-(k+1)*.2),wood,5); tw.push(e); p=e; d.add(new V3(rr(-.25,.25),rr(-.1,.2),rr(-.25,.25))).normalize(); } }
    const N=[150,120,170,96][q], cs=[]; for(let i=0,g=0;i<N&&g<4000;g++){ const b=tw[Math.floor(rng()*tw.length)], dir=new V3(rng()-.5,rng()*.9-.12,rng()-.5).normalize(), p=b.clone().addScaledVector(dir,rr(.02,.13)); if(Math.hypot(p.x-O.x,p.z-O.z)>.43) continue; if(cs.some(c=>c.distanceTo(p)<.034)) continue; cs.push(p); i++; if(rng()<.13){ const c=hsl(.94,.75,rr(.50,.62)); tube(S,b,p,.0014,.0014,hsl(.30,.3,.28),3); tube(S,p,p.clone().addScaledVector(dir,.018),.009,.004,c,7); tube(S,p.clone().addScaledVector(dir,-.010),p,.003,.009,c,7); continue; }
      tube(S,b,p,.0013,.0013,hsl(.28,.28,.30),3); flower(p,dir.clone().add(new V3(rr(-.5,.5),.75,rr(-.5,.5))).normalize(),rr(.034,.047)); }
    for(let i=0;i<5;i++){ const b=tw[Math.floor(rng()*tw.length)], a=rr(0,6.28), d=new V3(Math.cos(a),rr(.0,.4),Math.sin(a)), c=hsl(rr(.03,.16),rr(.35,.5),rr(.22,.36)), L=rr(.05,.085), pts=[0,1,2,3].map(k=>b.clone().addScaledVector(d,L*k/3).add(new V3(0,-.03*(k/3)**2,0))); ribbon(S,pts,t=>.013*Math.sin(PI*(t*.9+.08)),new V3(-Math.sin(a),0,Math.cos(a)),c,c,.4); } }
  return {root:S.mesh(),cam:[0,2,2,0],w:1024,h:1024,bg:null,zr:[-.15,.32]}; }

/* ---------- ель целиком, сбоку: четыре дерева для дальнего леса; собрана из уже готовой карты лап ---------- */
async function firs(){ const NAT=await import('/js/nature.js'), L=u=>new THREE.TextureLoader().loadAsync(u), t=await L('/tex/spruce.webp'), tn=await L('/tex/spruce-n.webp'); t.colorSpace=THREE.SRGBColorSpace; for(const q of [t,tn]) q.anisotropy=8; const G=new THREE.Group();
  for(let q=0;q<4;q++){ const o=new THREE.Mesh(NAT.spruceGeo(NAT.mulberry(500+q),0)); o.scale.setScalar(1/12.3); o.position.set(q*.5+.25,.012,0); o.rotation.y=q; G.add(o); }
  const mk=f=>new THREE.ShaderMaterial({side:THREE.DoubleSide,uniforms:{t:{value:t},tn:{value:tn}},vertexShader:'attribute vec3 aV; varying vec2 vUv; varying vec3 vV,vN; varying float vZ; void main(){ vUv=uv; vV=aV; vN=mat3(modelMatrix)*normal; vec4 w=modelMatrix*vec4(position,1.0); vZ=w.z; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader:'varying vec2 vUv; varying vec3 vV,vN; varying float vZ; uniform sampler2D t,tn; void main(){ bool b=vV.z>.5; if(!b&&texture2D(tn,vUv).b<.42) discard; '+f+' }'});
  return {root:G,side:true,cam:[0,2,1,0],w:1024,h:512,bg:null,zr:[-.3,.3],passes:{c:mk('vec3 c=b?vec3(.075,.05,.035):texture2D(t,vUv).rgb; gl_FragColor=vec4(pow(c*(.30+.70*vV.x),vec3(1.0/2.2)),1.0);'),n:mk('vec3 n=normalize(vN); if(n.z<0.0) n.z=-n.z*.3; n=normalize(n); gl_FragColor=vec4(n.x*.5+.5,n.y*.5+.5,n.z*.5+.5,1.0);'),h:mk('gl_FragColor=vec4(vec3(clamp((vZ+.3)/.6,0.0,1.0)),1.0);')}}; }
export const ALL={grass,soil,spruce,blossom,firs};
export async function bake(name,s,to){ seed=s||1; const d=await ALL[name](), SS=2, W=d.w*SS, H=d.h*SS; const r=new THREE.WebGLRenderer({antialias:false,powerPreference:'high-performance'}); r.outputColorSpace=THREE.LinearSRGBColorSpace;
  const cam=new THREE.OrthographicCamera(d.cam[0],d.cam[1],-d.cam[3],-d.cam[2],.01,20); if(d.side){ cam.top=d.cam[2]; cam.bottom=d.cam[3]; cam.updateProjectionMatrix(); cam.position.set(0,0,5); } else { cam.position.set(0,5,0); cam.rotation.set(-PI/2,0,0); } cam.updateMatrixWorld();
  const mk=f=>new THREE.ShaderMaterial({side:THREE.DoubleSide,vertexShader:'attribute vec3 color; varying vec3 vC,vN; varying float vY; void main(){ vC=color; vN=normal; vec4 w=modelMatrix*vec4(position,1.0); vY=w.y; gl_Position=projectionMatrix*viewMatrix*w; }',fragmentShader:'varying vec3 vC,vN; varying float vY; void main(){ '+f+' }'});
  const passes=d.passes||{c:mk('gl_FragColor=vec4(pow(vC,vec3(1.0/2.2)),1.0);'),n:mk('vec3 n=normalize(vN); if(n.y<0.0) n=-n; gl_FragColor=vec4(n.x*.5+.5,-n.z*.5+.5,n.y*.5+.5,1.0);'),h:mk(`gl_FragColor=vec4(vec3(clamp((vY-(${d.zr[0].toFixed(4)}))/${(d.zr[1]-d.zr[0]).toFixed(4)},0.0,1.0)),1.0);`)};
  const sc=new THREE.Scene(); sc.add(d.root); const rt=new THREE.WebGLRenderTarget(W,H,{samples:4}), out={w:W,h:H,bg:d.bg};
  for(const k in passes){ sc.overrideMaterial=passes[k]; r.setRenderTarget(rt); r.setClearColor(k==='n'?0x8080ff:0,0); r.clear(); r.render(sc,cam); const px=new Uint8Array(W*H*4); r.readRenderTargetPixels(rt,0,0,W,H,px); await fetch(to+k+'.raw',{method:'POST',body:px}); }
  out.tris=r.info.render.triangles; return out; }
