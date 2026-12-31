/* ============================================================
   МИР ТААЛАЯ. Вывод картинки: воздух, свет природы, буфер, затенение углов, тон, плотность.

   Один путь для всех устройств:
   сцена в линейный буфер с запасом яркости (MSAA) -> затенение углов по глубине в половинном размере
   -> небольшое свечение ламп -> тональная кривая и цвет, один раз -> экран.
   Буферов два: меньший для движения и полный для покоя. Пока камера движется, важна плавность; когда стоит, важна резкость.
   ============================================================ */
import * as THREE from 'three';

const f=v=>{ const s=String(+(+v).toFixed(5)); return /[.e]/.test(s)?s:s+'.0'; };
const v3=v=>`vec3(${f(v.x)},${f(v.y)},${f(v.z)})`;

/* the light of the whole valley, in one place: late afternoon in April, the sun low on the left */
export const SUN=new THREE.Vector3(-.80,.47,.36).normalize();
export const SUN_COLOR=new THREE.Color(1.0,.765,.53), SUN_POWER=6.0;

/* ---------- air: a height fog that is cold away from the sun and warm towards it ---------- */
/* a first visit can be repeated for a measurement (?debug=1&cold=1): a slightly different number makes every shader new to the GPU driver */
export const SALT={v:0};
export const airGLSL=y0=>`
vec3 airOn(vec3 c, vec3 ray){ float d=length(ray); vec3 v=ray/max(d,1e-4);
  float h=max(cameraPosition.y-(${f(y0)}),-20.0), k=ray.y/420.0; float g=abs(k)>1e-3?(1.0-exp(-k))/k:1.0;
  float dd=max(d-${f(14+SALT.v)},0.0); dd=dd/(1.0+dd/3000.0); float od=.00078*dd*exp(-h/420.0)*g; float s=max(dot(v,${v3(SUN)}),0.0);
  vec3 T=exp(-od*vec3(.80,1.0,1.28)); vec3 a=mix(vec3(.375,.408,.485),vec3(.98,.70,.50),pow(s,3.0)*.85);
  return c*T+a*(1.0-T); }`;

/* ---------- the sun, one soft shadow and the sky, for the shaders of nature.js and the ground ---------- */
/* Shadows are read from the depth texture itself, compared by the GPU: one reading gives four neighbours, so five of them are soft enough.
   three.js reads its packed shadow maps seventeen times for each point instead. */
const shadowTex=n=>{ const t=new THREE.DepthTexture(n,n,THREE.UnsignedIntType); t.format=THREE.DepthFormat; t.compareFunction=THREE.LessEqualCompare; t.minFilter=t.magFilter=THREE.LinearFilter; t.generateMipmaps=false; return t; };
export const LIT={ uSh:{value:shadowTex(1)}, uLamp:{value:shadowTex(1)}, uShM:{value:new THREE.Matrix4()}, uShOn:{value:0}, uTime:{value:0} };
/* give a light a shadow map of this kind; call again after a change of size */
export function shadowMap(light,size,slot){ const sh=light.shadow; if(sh.map){ sh.map.depthTexture.dispose(); sh.map.dispose(); } sh.mapSize.set(size,size); const d=shadowTex(size); sh.map=new THREE.WebGLRenderTarget(size,size,{depthTexture:d,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter}); LIT[slot].value=d; }
/* the same reading for the materials of three.js */
export function useShadows(m){ m.onBeforeCompile=q=>{ q.uniforms.uSh=LIT.uSh; q.uniforms.uLamp=LIT.uLamp; q.uniforms.uShOn=LIT.uShOn; }; m.customProgramCacheKey=()=>'s'; return m; }
const STD_SH=`
uniform highp sampler2DShadow uSh, uLamp; uniform float uShOn;
float shSoft(highp sampler2DShadow t, vec4 c, float bias, float r){ vec3 q=c.xyz/c.w; q.z+=bias; vec2 e=min(q.xy,1.0-q.xy); if(uShOn<.5||min(e.x,e.y)<.001||q.z>1.0) return 1.0; r/=float(textureSize(t,0).x);
  return texture(t,q)*.28+(texture(t,vec3(q.xy+vec2(r,r*.4),q.z))+texture(t,vec3(q.xy+vec2(-r*.4,r),q.z))+texture(t,vec3(q.xy+vec2(-r,-r*.4),q.z))+texture(t,vec3(q.xy+vec2(r*.4,-r),q.z)))*.18; }`;
export const litGLSL=taps=>`
uniform highp sampler2DShadow uSh; uniform mat4 uShM; uniform float uShOn, uTime;
const vec3 SUND=${v3(SUN)};
const vec3 SUNC=vec3(${f(SUN_COLOR.r*SUN_POWER/Math.PI)},${f(SUN_COLOR.g*SUN_POWER/Math.PI)},${f(SUN_COLOR.b*SUN_POWER/Math.PI)});
float shT(vec2 u, float z){ return texture(uSh,vec3(u,z)); }
float sunShade(vec3 p, vec3 n){ vec4 c=uShM*vec4(p+n*.05,1.0); vec3 q=c.xyz; vec2 e=min(q.xy,1.0-q.xy); if(uShOn<.5||min(e.x,e.y)<.002||q.z>1.0) return 1.0;
  float r=1.7/float(textureSize(uSh,0).x), z=q.z-.0006; float s=0.0;
  ${taps>4?'s=shT(q.xy,z)*.28+(shT(q.xy+vec2(r,r*.4),z)+shT(q.xy+vec2(-r*.4,r),z)+shT(q.xy+vec2(-r,-r*.4),z)+shT(q.xy+vec2(r*.4,-r),z))*.18;':'s=(shT(q.xy+vec2(r*.5,r*.2),z)+shT(q.xy-vec2(r*.5,r*.2),z))*.5;'}
  return mix(1.0,s,smoothstep(.002,.03,min(e.x,e.y))); }
/* clouds that are not over the picture throw wide soft shadows on the hills, and one of them rests on the ski slope */
float cloudOn(vec3 p){ float r=length(p.xz), a=sin(p.x*.0067+1.9*sin(p.z*.0041+1.3))+sin(p.z*.0083-1.6*sin(p.x*.0052+.4)); return 1.0-.70*max(smoothstep(-.35,.75,a)*smoothstep(110.0,260.0,r),smoothstep(12.0,46.0,p.x*.94-p.z*.34-4.0)*.66); }
vec3 skyOn(vec3 n){ float u=n.y*.5+.5; vec3 c=mix(vec3(.190,.185,.150),vec3(.52,.62,.86),u*u*.55+u*.45);
  return c+vec3(.30,.17,.08)*max(dot(normalize(n+vec3(0,.25,0)),normalize(vec3(SUND.x,.12,SUND.z))),0.0)*.75; }`;

/* everything lit by three.js itself also breathes this air, does not count the lamps where they do not reach,
   and gets less sky under the roof and inside the yurt */
export function patchChunks(o){
  const C=THREE.ShaderChunk, Y=o.deckY, [yx,yz]=o.yurt;
  C.fog_pars_vertex='#ifdef USE_FOG\n varying vec3 vAir;\n#endif';
  C.fog_vertex='#ifdef USE_FOG\n vAir=(vec4(mvPosition.xyz,0.0)*viewMatrix).xyz;\n#endif';
  C.fog_pars_fragment='#ifdef USE_FOG\n varying vec3 vAir;\n'+airGLSL(Y)+'\n#endif';
  C.fog_fragment='#ifdef USE_FOG\n gl_FragColor.rgb=airOn(gl_FragColor.rgb,vAir);\n#endif';
  /* lamps: only near the workshop and in the yurt */
  const near=`#ifdef USE_FOG\n vec3 wpL=cameraPosition+vAir; bool lampy=(abs(wpL.x)<9.0&&abs(wpL.z)<7.5)||(abs(wpL.x-(${f(yx)}))<4.6&&abs(wpL.z-(${f(yz)}))<4.6);\n#else\n bool lampy=true;\n#endif\n`;
  C.lights_fragment_begin=C.lights_fragment_begin
    .replace('IncidentLight directLight;','IncidentLight directLight;\n'+near)
    .replace(/pointLight = pointLights\[ i \];/,'if(lampy){ pointLight = pointLights[ i ];')
    .replace(/spotLight = spotLights\[ i \];/,'if(lampy){ spotLight = spotLights[ i ];');
  C.lights_fragment_begin=C.lights_fragment_begin.replace(/getShadow\( directionalShadowMap\[ i \],[^)]*\)/,'shSoft( uSh, vDirectionalShadowCoord[ i ], directionalLightShadow.shadowBias, 1.7 )').replace(/getShadow\( spotShadowMap\[ i \],[^)]*\)/,'shSoft( uLamp, vSpotLightCoord[ i ], spotLightShadow.shadowBias, 1.8 )');
  C.shadowmap_pars_fragment=STD_SH+'\n'+C.shadowmap_pars_fragment;
  /* close the braces: each loop ends with RE_Direct(...); followed by the loop's closing brace */
  let n=0; C.lights_fragment_begin=C.lights_fragment_begin.replace(/(RE_Direct\( directLight, geometryPosition[^;]*;)/g,m=>{ n++; return n<=2?m+' }':m; });
  C.lights_fragment_maps+=`
#if defined( RE_IndirectDiffuse ) && defined( USE_FOG )
 { vec3 q=cameraPosition+vAir; vec3 nw=inverseTransformDirection(geometryNormal,viewMatrix);
   float ex=min(6.4-abs(q.x),4.0-abs(q.z)), in1=step(q.y,${f(Y+3.25)})*step(${f(Y-.35)},q.y)*smoothstep(-.6,2.6,ex);
   float r=length(q.xz-vec2(${f(yx)},${f(yz)})), in2=step(r,2.97)*step(q.y,${f(o.yurtY+3.15)});
   float open=mix(1.0,mix(.74,.50,nw.y*.5+.5),in1)*mix(1.0,.42,in2);
   irradiance*=open;
   #if defined( USE_ENVMAP )
   iblIrradiance*=open; iblIrradiance+=vec3(.090,.066,.044)*in1*(1.0-.5*nw.y)+vec3(.34,.21,.12)*in2;
   #endif
   #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
   radiance*=mix(1.0,open,.8);
   #endif
 }
#endif`;
}

/* ============================================================ the pipeline */
const QUAD_V='varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
const pass=(fs,uniforms,o={})=>new THREE.ShaderMaterial(Object.assign({vertexShader:QUAD_V,fragmentShader:fs,uniforms,depthTest:false,depthWrite:false,toneMapped:false},o));

export function createPipeline(renderer,scene,camera,opt){
  const gl=renderer.getContext(), hdr=!!(gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float')); gl.getExtension('OES_texture_float_linear');
  const type=hdr?THREE.HalfFloatType:THREE.UnsignedByteType;
  const P={ samples:opt.samples, ao:opt.ao, bloom:opt.bloom, scale:1, w:1, h:1, hdr };
  /* Two sets of buffers, each exactly as large as what is drawn into it: a small one for a moving camera, a full one for a still picture.
     Drawing into a corner of one large buffer would be simpler, but the GPU joins the samples of the whole of it every time. */
  const small=t=>new THREE.WebGLRenderTarget(4,4,{type:t||type,depthBuffer:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:false});
  const makeSet=()=>{ const q={w:4,h:4,depth:null}; q.rt=new THREE.WebGLRenderTarget(4,4,{type,samples:P.samples,depthBuffer:true,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:false});
    if(P.ao){ q.depth=new THREE.DepthTexture(4,4); q.depth.type=THREE.UnsignedIntType; q.depth.minFilter=q.depth.magFilter=THREE.NearestFilter; q.rt.depthTexture=q.depth; q.ao1=small(THREE.UnsignedByteType); q.ao2=small(THREE.UnsignedByteType); }
    /* 11+11+10 bits hold the same brightness as four half floats, in half the memory traffic; a gradient that thin is hidden by the grain of the last pass */
    if(hdr){ const t=q.rt.texture; t.internalFormat='R11F_G11F_B10F'; t.format='RGB'; } if(P.bloom){ q.gl1=small(); q.gl2=small(); }
    q.size=(w,h)=>{ if(w===q.w&&h===q.h) return; q.w=w; q.h=h; q.rt.setSize(w,h); const a=Math.ceil(w/2), b=Math.ceil(h/2); if(P.ao){ q.ao1.setSize(a,b); q.ao2.setSize(a,b); } if(P.bloom){ q.gl1.setSize(Math.ceil(w/4),Math.ceil(h/4)); q.gl2.setSize(Math.ceil(w/4),Math.ceil(h/4)); } }; return q; };
  const sets=[makeSet(),makeSet()]; P.rt=sets[0].rt;
  /* light: on a dense screen a moving picture gets two samples in a pixel instead of four */
  P.configure=o=>{ P.light=!!o.light&&o.samples>2; for(const q of sets){ const dt=o.ao&&P.ao?q.depth:null, n=P.light&&q===sets[0]?2:o.samples; if(q.rt.samples===n&&q.rt.depthTexture===dt) continue; q.rt.dispose(); q.rt.samples=n; q.rt.depthTexture=dt; } P.aoOn=o.ao; };
  const quadCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1), quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),null), qs=new THREE.Scene(); quad.frustumCulled=false; qs.add(quad);
  const U={ tC:{value:P.rt.texture}, tD:{value:sets[0].depth}, uS:{value:new THREE.Vector2(1,1)}, uPx:{value:new THREE.Vector2()}, uP:{value:new THREE.Vector4()}, uOff:{value:new THREE.Vector2()}, uNF:{value:new THREE.Vector2()} };

  /* contact shade: how much of the half-sphere around a point is closed by what stands next to it (from depth only) */
  const zOf='float zOf(float d){ float n=d*2.0-1.0; return 2.0*uNF.x*uNF.y/(uNF.y+uNF.x-n*(uNF.y-uNF.x)); } vec3 pos(vec2 uv){ float z=zOf(texture2D(tD,uv*uS).x); return vec3((uv*2.0-1.0+uOff)*uP.xy*z,-z); }';
  const aoM=pass(`varying vec2 vUv; uniform sampler2D tD; uniform vec2 uS,uPx,uOff,uNF; uniform vec4 uP; ${zOf}
   float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
   void main(){ vec3 p=pos(vUv); float z=-p.z; if(z>46.0){ gl_FragColor=vec4(1.0,1.0,0.0,1.0); return; }
    vec3 r=pos(vUv+vec2(uPx.x,0)),l=pos(vUv-vec2(uPx.x,0)),t=pos(vUv+vec2(0,uPx.y)),b=pos(vUv-vec2(0,uPx.y));
    vec3 dx=abs(r.z-p.z)<abs(p.z-l.z)?r-p:p-l, dy=abs(t.z-p.z)<abs(p.z-b.z)?t-p:p-b; vec3 n=normalize(cross(dx,dy));
    float a0=ign(gl_FragCoord.xy)*6.2832, occ=0.0, R=clamp(.16+z*.030,.16,.85); float pr=min(R/(z*uP.y)*.5,.12);
    for(int i=0;i<12;i++){ float k=(float(i)+.5)/12.0, a=a0+float(i)*2.3999632; vec2 o=vec2(cos(a),sin(a))*pr*sqrt(k)*vec2(uP.y/uP.x,1.0); vec3 q=pos(vUv+o)-p; float d2=dot(q,q), nd=dot(q,n)-.012-z*.0012;
      occ+=max(nd,0.0)/(sqrt(d2)+.02)*smoothstep(R*R*1.6,R*R*.2,d2); }
    float ao=clamp(1.0-occ/12.0*2.6,0.0,1.0); ao=mix(ao,1.0,smoothstep(30.0,46.0,z)); gl_FragColor=vec4(ao,fract(z/46.0*255.0),floor(z/46.0*255.0)/255.0,1.0); }`,
   {tD:U.tD,uS:U.uS,uPx:U.uPx,uP:U.uP,uOff:U.uOff,uNF:U.uNF});
  const blurM=pass(`varying vec2 vUv; uniform sampler2D tA; uniform vec2 uD,uCl; float zz(vec4 t){ return t.b*255.0+t.g; }
   void main(){ vec4 c=texture2D(tA,vUv); float z=zz(c), s=c.r, w=1.0; for(int i=-3;i<=3;i++){ if(i==0) continue; vec4 t=texture2D(tA,min(vUv+uD*float(i),uCl)); float k=exp(-abs(zz(t)-z)*(2.2/(.25+z*.02))); s+=t.r*k; w+=k; } gl_FragColor=vec4(s/w,c.gba); }`,
   {tA:{value:null},uD:{value:new THREE.Vector2()},uCl:{value:new THREE.Vector2(1,1)}});
  /* the glow of the lamps and the brightest snow, a quarter of the size */
  const glowM=pass(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uD; uniform float uCut; uniform vec2 uCl;
   vec3 g(vec2 u){ vec3 c=min(texture2D(tC,min(u,uCl)).rgb,vec3(14.0)); return uCut>0.0?c*smoothstep(uCut,uCut*2.4,max(c.r,max(c.g,c.b))):c; }
   void main(){ vec3 s=g(vUv)*.25; s+=(g(vUv+uD)+g(vUv-uD))*.21; s+=(g(vUv+uD*2.3)+g(vUv-uD*2.3))*.115; s+=(g(vUv+uD*4.0)+g(vUv-uD*4.0))*.05; gl_FragColor=vec4(s,1.0); }`,
   {tC:{value:null},uD:{value:new THREE.Vector2()},uCut:{value:0},uCl:{value:new THREE.Vector2(1,1)}});
  const outFS=`varying vec2 vUv; uniform sampler2D tC,tA,tG,tD; uniform vec2 uS,uPx,uTx,uNF; uniform float uAO,uGl,uSharp;
   vec3 aces(vec3 c){ const mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); c=A*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(B*c,0.0,1.0); }
   float zz(vec4 t){ return t.b*255.0+t.g; }
   void main(){ vec2 u=vUv*uS; vec3 c=texture2D(tC,u).rgb;
    /* when the picture is drawn smaller than the screen: give back the edge that stretching takes away, within the neighbours' range */
    if(uSharp>0.0){ vec3 a=texture2D(tC,u+vec2(uTx.x,0)).rgb,b=texture2D(tC,u-vec2(uTx.x,0)).rgb,d=texture2D(tC,u+vec2(0,uTx.y)).rgb,e=texture2D(tC,u-vec2(0,uTx.y)).rgb; vec3 lo=min(c,min(min(a,b),min(d,e))),hi=max(c,max(max(a,b),max(d,e))); c=clamp(c+(c*4.0-a-b-d-e)*uSharp,lo,hi); }
    #ifdef AO
    if(uAO>0.0){ float d=texture2D(tD,u).x, n=d*2.0-1.0, z=2.0*uNF.x*uNF.y/(uNF.y+uNF.x-n*(uNF.y-uNF.x)); if(z<46.0){ z*=255.0/46.0; float s=0.0,w=0.0; vec2 q=vUv/uPx-.5, fr=fract(q), b=(floor(q)+.5)*uPx;
       for(int j=0;j<2;j++) for(int i=0;i<2;i++){ vec4 t=texture2D(tA,(b+vec2(float(i),float(j))*uPx)*uS); float k=(i==0?1.0-fr.x:fr.x)*(j==0?1.0-fr.y:fr.y)*exp(-abs(zz(t)-z)*.9)+1e-4; s+=t.r*k; w+=k; }
       float ao=mix(1.0,s/w,uAO); float l=dot(c,vec3(.3,.6,.1)); c*=mix(vec3(ao),vec3(1.0),clamp(l*.30,0.0,.55))*mix(vec3(1.0),vec3(1.06,1.0,.95),1.0-ao); } }
    #endif
    #ifdef GLOW
    c+=texture2D(tG,u).rgb*uGl;
    #endif
    c=aces(c*1.10);
    /* grade: a little cool in the darks, a little warm in the lights, colour held where it matters */
    float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.10); c+=vec3(-.004,.000,.010)*(1.0-smoothstep(0.0,.35,l)); c*=mix(vec3(1.0),vec3(1.012,1.0,.985),smoothstep(.35,.9,l));
    vec2 v=vUv-.5; c*=1.0-dot(v,v)*.22;
    c=clamp(c,0.0,1.0); c=mix(c*12.92,1.055*pow(c,vec3(1.0/2.4))-.055,step(vec3(.0031308),c));
    c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.0;
    gl_FragColor=vec4(c,1.0); }`;
  const outM=pass(outFS,{tC:U.tC,tA:{value:P.ao?sets[0].ao1.texture:null},tG:{value:P.bloom?sets[0].gl2.texture:null},tD:U.tD,uS:U.uS,uPx:U.uPx,uTx:{value:new THREE.Vector2()},uNF:U.uNF,uAO:{value:1},uGl:{value:.5},uSharp:{value:0}},{defines:Object.assign({},P.ao?{AO:1}:{},P.bloom?{GLOW:1}:{})});
  P.materials=[outM,...(P.ao?[aoM,blurM]:[]),...(P.bloom?[glowM]:[])]; P.out=outM;
  const draw=(m,target,w,h)=>{ quad.material=m; if(target){ target.viewport.set(0,0,w,h); target.scissor.set(0,0,w,h); target.scissorTest=true; } renderer.setRenderTarget(target||null); renderer.render(qs,quadCam); };

  /* the GPU's own clock, where the browser lets us read it */
  const tq=gl.getExtension('EXT_disjoint_timer_query_webgl2'), wait=[]; let busy=null; P.gpu=0; P.gpuN=0; P.timed=!!tq;
  const t0=()=>{ if(!tq||busy||wait.length>3) return; busy=gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT,busy); busy._s=P.scale; busy._r=P.rest; };
  const t1=()=>{ if(busy){ gl.endQuery(tq.TIME_ELAPSED_EXT); wait.push(busy); busy=null; } while(wait.length&&gl.getQueryParameter(wait[0],gl.QUERY_RESULT_AVAILABLE)){ const q=wait.shift(); if(!gl.getParameter(tq.GPU_DISJOINT_EXT)&&P.onGpu) P.onGpu(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6,q._s,q._r); gl.deleteQuery(q); } };

  P.setSize=(w,h)=>{ P.w=Math.max(2,Math.round(w)); P.h=Math.max(2,Math.round(h)); };
  P.aoOn=true;
  P.render=rest=>{ P.rest=!!rest;
    const w=Math.max(2,Math.round(P.w*P.scale)), h=Math.max(2,Math.round(P.h*P.scale)), full=w>=P.w, q=P.light?sets[rest?1:0]:sets.find(o=>o.w===w&&o.h===h)||sets[rest?1:0]; q.size(w,h);
    const {rt,ao1,ao2,gl1,gl2}=q; U.tC.value=rt.texture; U.tD.value=q.depth; t0();
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene,camera);
    const e=camera.projectionMatrix.elements; U.uP.value.set(1/e[0],1/e[5],0,0); U.uOff.value.set(e[8],e[9]); U.uNF.value.set(camera.near,camera.far);
    const ac=renderer.autoClear; renderer.autoClear=false; const a2=Math.ceil(w/2), b2=Math.ceil(h/2), a4=Math.ceil(w/4), b4=Math.ceil(h/4);
    if(P.ao){ U.uPx.value.set(1/a2,1/b2); outM.uniforms.uAO.value=P.aoOn?1:0; outM.uniforms.tA.value=ao1.texture;
      if(P.aoOn){ draw(aoM,ao1,a2,b2); blurM.uniforms.tA.value=ao1.texture; blurM.uniforms.uD.value.set(1/a2,0); draw(blurM,ao2,a2,b2); blurM.uniforms.tA.value=ao2.texture; blurM.uniforms.uD.value.set(0,1/b2); draw(blurM,ao1,a2,b2); } }
    if(P.bloom){ glowM.uniforms.tC.value=rt.texture; glowM.uniforms.uCut.value=2.2; glowM.uniforms.uD.value.set(3/w,0); draw(glowM,gl1,a4,b4); glowM.uniforms.tC.value=gl1.texture; glowM.uniforms.uCut.value=0; glowM.uniforms.uD.value.set(0,1/b4); draw(glowM,gl2,a4,b4); outM.uniforms.tG.value=gl2.texture; }
    outM.uniforms.uTx.value.set(1/w,1/h); outM.uniforms.uSharp.value=full?0:.10; draw(outM,null); renderer.autoClear=ac; t1();
  };
  P.quad=m=>{ const o=new THREE.Mesh(quad.geometry,m); o.frustumCulled=false; return o; };
  return P;
}
