/* ============================================================
   МИР ТААЛАЯ, версия 3. 3D-мир (three.js r160 из папки vendor/).

   ПЛАН
   Метры, Y вверх. Север это -Z (вверх по склону), юг это +Z (долина).
   Зоны (X,Z): A мастерская 12 x 7.5 в (0,0): общий стол, фузор, полка,
   доска, верстак; B угол разговоров; H кресло у печки; C юрта (-17,-1);
   D круг (-2.5,-13) за мастерской; WASYS на настиле у фузора; F подъёмник (11,-17);
   G развилка (2,34).
   ДВА СЕЗОНА. Граница идёт наискосок между мастерской и подъёмником (EDGE и season() в terrain.js):
   весна у стола, юрты, круга и дороги, зима у подъёмника и на трассе. Землю обоих сезонов рисует один
   шейдер (groundMat). Сакуры стоят по списку SAKURA; сами деревья, трава и тюльпаны это код, а не модели.
   Сцена: небо, рельеф (одна сетка, считается в воркере), статика слита
   по материалу ВНУТРИ каждой зоны (deck, table, fusor, shelf, study,
   corner, hearth, yurt, circle, pipe, slope, fork), инстансы (ели, следы,
   фонари, лампочки, обувь, карточки, кресла, лыжники), динамика (разряды,
   пар, дым, снег, лепестки, светодиоды), невидимые коробки для клика и DOM-метки.
   Остановки: 0 обзор, 1 стол, 2 фузор, 3 двигатель (+дрон, +ящик),
   4 A-Levels (+верстак), 5 угол (+плед), 6 юрта, 7 круг, 8 WASYS,
   9 Shumkar (+санки), 10 последняя страница, 11 развилка.

   ЗАГРУЗКА (версия 3; замер на Intel UHD 630, Chrome, окно 1280x800, первый заход без кэша шейдеров)
   - было: первый кадр через 4,6 с, весь мир через 8,3 с. Почти всё это время видеокарта собирала
     шейдеры: около 15 освещённых, по полсекунды каждый, по очереди, а на компьютере ещё и второй
     комплект при первом кадре через composer.
   - стало: первый кадр и весь мир через 1,3 с (телефонный режим 1,4 с).
   - как: освещённых шейдеров четыре (см. SHADERS), они запускаются в самом начале одним вызовом
     и собираются, пока JS строит мир; текстуры дерева, снега, ткани и шума земли считают воркеры, а не GPU;
     кадр на компьютере всегда идёт через composer, поэтому второй комплект шейдеров не нужен.
   - кадр: 14-15 мс при 1600x1000 на той же видеокарте (60 fps), тени PCF вместо PCFSoft.
   - НЕ проверено: телефон вживую, Safari. Смотри ?debug=1; ?debug=1&cold=1 повторяет первый заход.
   Параметры: ?q=low|med|high  ?debug=1  ?debug=1&cold=1  ?edit=1  ?shot=1  ?lang=en|ru
   ============================================================ */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PI=Math.PI, V3=THREE.Vector3, UI=window.__ui, SITE=window.SITE;
const TR=self.TERRAIN, H=TR.H, fbm=TR.fbm, ZONE=TR.ZONE, PATHS=TR.PATHS, season=TR.season;
const canvas=document.getElementById('gl'), stage=document.getElementById('stage');
const REDUCE=matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOBILE=matchMedia('(pointer: coarse)').matches||Math.min(innerWidth,innerHeight)<700;
const DEBUG=SITE.flag('debug')==='1', SHOT=UI.SHOT, EDIT=UI.EDIT;

/* quality levels; chosen by ?q=, else by device, then corrected after the first 90 frames */
const TIERS={ high:{ao:true,shadow:2048,trees:170,snow:520,grass:8000,prMax:1.5}, med:{ao:false,shadow:2048,trees:170,snow:420,grass:4200,prMax:1.25}, low:{ao:false,shadow:1024,trees:80,snow:200,grass:1800,prMax:1} };
const qp=({low:'low',med:'med',medium:'med',high:'high'})[SITE.flag('q')||''];
let tier=qp||(UI.state().lite||(navigator.connection||{}).saveData?'low':MOBILE?'med':'high'), tierLocked=!!qp||SHOT||tier==='low';
const POST=!MOBILE;                       /* desktop: composer with SMAA (and AO at rest); phone: plain MSAA */
const COLD=DEBUG&&SITE.flag('cold')==='1';   /* ?debug=1&cold=1: every shader is unique, so the browser's shader cache cannot help (a first visit) */
/* the post-processing files start downloading now, next to everything else */
const postP=POST?Promise.all([import('three/addons/postprocessing/EffectComposer.js'),import('three/addons/postprocessing/RenderPass.js'),import('three/addons/postprocessing/GTAOPass.js'),import('three/addons/postprocessing/OutputPass.js'),import('three/addons/postprocessing/SMAAPass.js')]).catch(()=>null):null;
const DPR=window.devicePixelRatio||1;
let PXR=SHOT?1:Math.min(DPR,TIERS[tier].prMax,MOBILE?1:1.25);

/* the terrain grid is computed off the main thread */
const GRID=MOBILE?140:200;
const VER=new URL(import.meta.url).search;      /* ?v=... from index.html: the workers get the same version */
const groundP=new Promise(res=>{ try{ const w=new Worker('js/terrain-worker.js'+VER); w.onmessage=e=>{ res(e.data); w.terminate(); }; w.onerror=()=>res(TR.build(GRID)); w.postMessage({N:GRID}); }catch(e){ res(TR.build(GRID)); } });
/* surface textures: three more workers, one per part, so none of them holds the others up */
const noiseJobs=['wood','snow','small'].map(part=>new Promise(res=>{ try{ const w=new Worker('js/terrain-worker.js'+VER); w.onmessage=e=>{ res(e.data); w.terminate(); }; w.onerror=()=>res(TR.textures(part)); w.postMessage({tex:part}); }catch(e){ res(TR.textures(part)); } }));

let renderer, lost=false, running=false;
try{ renderer=new THREE.WebGLRenderer({canvas,antialias:!POST,powerPreference:'high-performance',preserveDrawingBuffer:SHOT}); }
catch(e){ UI.fail(); throw e; }
renderer.setPixelRatio(PXR);
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFShadowMap;      /* half the texture reads of PCFSoft on every lit pixel; softness comes from shadow.radius */
renderer.shadowMap.autoUpdate=false;       /* the scene is static: shadows are drawn once */
renderer.info.autoReset=false;
renderer.debug.checkShaderErrors=DEBUG;      /* asking the GPU for its log stops the page until the shader is built */
/* the GPU can be taken away (sleep, another heavy page): stop drawing, keep the stories, offer to try again */
canvas.addEventListener('webglcontextlost',e=>{ e.preventDefault(); running=false; lost=true; renderer.setAnimationLoop(null); UI.lost(); });

/* give the browser a turn between build steps, and report the stage */
const STEPS=[], LOG=[]; let _pt=performance.now(), _gpu=0;      /* how long each build step held the main thread (shader compile time kept apart) */
const pause=(key,frac)=>{ STEPS.push(Math.round(performance.now()-_pt-_gpu)); LOG.push([key||'-',frac||0,Math.round(performance.now()),STEPS[STEPS.length-1],Math.round(_gpu)]); _gpu=0; if(key) UI.progress(key,frac); return new Promise(r=>setTimeout(()=>{ (gate||Promise.resolve()).then(()=>{ _pt=performance.now(); r(); }); },0)); };
let gate=null, openGate=()=>{};      /* while the first frame is being drawn, the builders of the far places wait */
UI.progress('start',.04);
if(COLD) THREE.ShaderChunk.common=THREE.ShaderChunk.common.replace('#define EPSILON 1e-6','#define EPSILON '+(1e-6*(1+Math.random()*.02)).toExponential(8));

/* ============================================================ scene and camera */
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(45,1,.08,14000);
const deckY=H(0,0)+.3;

/* SHADERS. A lit shader takes the GPU about half a second to build on a first visit, so the whole world
   is drawn with four of them: the snow field, one for every solid thing (std), one for see-through things
   (glass and footprints) and one for instanced things and cut-out cards (INST: lift chairs, spruces, yurt lattice).
   That is why every std material carries the same set of maps: where a material has no picture of its own
   it gets a 1x1 texture. Give a material a different set of maps and it becomes a fifth shader. */
const px1=(r,g,b,srgb)=>{ const t=new THREE.DataTexture(new Uint8Array([r,g,b,255]),1,1); t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.needsUpdate=true; return t; };
const WHITE=px1(255,255,255,true), FLATN=px1(128,128,255,false), ORM=px1(0,255,255,false);
const DS=THREE.DoubleSide;
const std=o=>new THREE.MeshStandardMaterial(Object.assign({vertexColors:true,side:DS,map:WHITE,normalMap:FLATN,roughnessMap:ORM,metalnessMap:ORM,emissive:0x000000,emissiveMap:WHITE},o));
const solid={shadowSide:THREE.BackSide};      /* closed shapes: only back faces go into the shadow map */
const INST=o=>new THREE.MeshStandardMaterial(Object.assign({map:WHITE,alphaTest:.45},o));   /* instanced things (lift chairs, skiers) and cut-out cards (spruces, lattice); each mesh also gets per-instance colours */
/* start building shaders for everything in `root`, for the render target the frames really use
   (through the composer the scene is drawn into a buffer, and that is a different shader than drawing to the screen) */
function compileFor(root,target){ const prev=renderer.getRenderTarget(); let p=null; renderer.setRenderTarget(composer?composer.renderTarget1:null);
  try{ p=renderer.compileAsync(root,camera,target||null); }catch(e){} renderer.setRenderTarget(prev); return p?p.catch(()=>{}):Promise.resolve(); }
const warmGeo=(()=>{ const g=new THREE.BufferGeometry(), z3=new Float32Array(9); g.setAttribute('position',new THREE.BufferAttribute(z3,3)); g.setAttribute('normal',new THREE.BufferAttribute(z3.slice(),3)); g.setAttribute('color',new THREE.BufferAttribute(z3.slice(),3)); g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(6),2)); return g; })();
const stub=(m,inst)=>{ let o; if(inst){ o=new THREE.InstancedMesh(warmGeo,m,1); o.setColorAt(0,new THREE.Color(1,1,1)); } else o=new THREE.Mesh(warmGeo,m); o.frustumCulled=false; return o; };
const white=g=>{ g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*3).fill(1),3)); return g; };

/* ============================================================ sky, fog, light */
/* late afternoon in April: a low warm sun from the south-west, thin clouds. One small shader, also used for the ambient light */
const SUN=new V3(-.70,.62,.52).normalize();      /* high enough for the shadow of the roof to stay joined to the workshop */
const sky=new THREE.Mesh(new THREE.SphereGeometry(1,32,20),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{sun:{value:SUN}},
  vertexShader:'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position=p.xyww; }',
  fragmentShader:`varying vec3 vD; uniform vec3 sun;
   float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
   float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
   void main(){ vec3 d=normalize(vD); float h=d.y, s=max(dot(d,sun),0.0);
    vec3 c=mix(vec3(1.0,.63,.47),vec3(.42,.56,.86),smoothstep(.02,.40,h)); c=mix(c,vec3(.12,.27,.62),smoothstep(.25,.95,h));
    c=mix(c,vec3(1.0,.74,.50),pow(s,3.0)*.55*(1.0-smoothstep(.0,.7,h))); c+=vec3(1.0,.62,.34)*(pow(s,60.0)*.7+pow(s,8.0)*.16);
    if(h>.015){ vec2 p=d.xz/(h+.16)*vec2(1.0,1.7); float f=vn(p)*.5+vn(p*2.1+7.0)*.27+vn(p*4.3+3.0)*.15+vn(p*8.7)*.08; float k=smoothstep(.50,.80,f)*smoothstep(.015,.16,h);
      c=mix(c,mix(vec3(.98,.70,.70),vec3(1.12,1.0,.92),smoothstep(.5,.85,f+s*.12)),k*.8); }
    c+=vec3(9.0,6.0,3.6)*smoothstep(.9993,.9997,s);
    c=mix(c,vec3(.30,.31,.27),smoothstep(.0,-.12,h));
    gl_FragColor=vec4(c,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`}));
{ const pm=new THREE.PMREMGenerator(renderer), es=new THREE.Scene(); sky.scale.setScalar(50); es.add(sky); scene.environment=pm.fromScene(es,0,.1,1000).texture; pm.dispose(); }
sky.scale.setScalar(9000); sky.frustumCulled=false; scene.add(sky);
scene.fog=new THREE.FogExp2(0xd6b4b0,.00036);
/* a thin veil of air from about 40 metres on, on top of the fog of the far mountains: the far trees step back from the near ones */
THREE.ShaderChunk.opaque_fragment+='\n#ifdef USE_FOG\n gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.46,.54,.68),.26*(1.0-exp(-max(vFogDepth-24.0,0.0)*.0085)));\n#endif\n';

/* the sun: long soft shadows, drawn once, over the workshop and the cherry tree next to it */
const twi=new THREE.DirectionalLight(0xffc88c,3.2);
twi.target.position.set(-2,deckY,0); twi.position.copy(twi.target.position).addScaledVector(SUN,50); scene.add(twi,twi.target);
twi.castShadow=true; twi.shadow.mapSize.set(TIERS[tier].shadow,TIERS[tier].shadow); twi.shadow.radius=2.5; twi.shadow.bias=-.0005; twi.shadow.normalBias=.04;
Object.assign(twi.shadow.camera,{left:-17,right:17,top:13,bottom:-13,near:1,far:100}); twi.shadow.camera.updateProjectionMatrix();

/* four warm lights and no more: the lamp over the table (static shadow), one for the garland,
   the stove, the yurt. Everything else that glows is emissive, a sprite, or baked into the snow. */
const LAMP=new V3(-.9,deckY+2.25,-.3);
const LIGHTS={};
{ const sl=new THREE.SpotLight(0xffc98f,30,9,1.05,.9,1.6); sl.position.copy(LAMP); sl.target.position.set(LAMP.x,deckY,LAMP.z); sl.castShadow=true; sl.shadow.mapSize.set(1024,1024); sl.shadow.bias=-.001; sl.shadow.radius=2; scene.add(sl,sl.target); LIGHTS.lamp=sl;
  LIGHTS.garland=new THREE.PointLight(0xffb070,36,15,1.6); LIGHTS.garland.position.set(-.6,deckY+2.85,1.0); scene.add(LIGHTS.garland);
  LIGHTS.stove=new THREE.PointLight(0xff7a30,7,6,1.8); LIGHTS.stove.position.set(5.0,deckY+.5,2.35); scene.add(LIGHTS.stove);
  LIGHTS.yurt=new THREE.PointLight(0xffb070,15,3.6,1.2); LIGHTS.yurt.position.set(ZONE.yurt[0],H(ZONE.yurt[0],ZONE.yurt[1])+1.9,ZONE.yurt[1]); scene.add(LIGHTS.yurt); }

/* the ground, both seasons in one shader. aMix comes with the grid: spring, rock, forest. The map is not a picture but data:
   red is where people walk, green is fallen petals, blue is shade under the trees */
const groundMat=new THREE.MeshStandardMaterial({map:WHITE,normalMap:FLATN,normalScale:new THREE.Vector2(.55,.55),roughness:.9,emissive:0xffffff,emissiveMap:WHITE,emissiveIntensity:.32});
const groundU={uNoise:{value:WHITE}};
groundMat.onBeforeCompile=s=>{ s.uniforms.uNoise=groundU.uNoise;
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute vec3 aMix; varying vec3 vMix; varying vec3 vWp;').replace('#include <begin_vertex>','#include <begin_vertex>\nvMix=aMix; vWp=(modelMatrix*vec4(transformed,1.0)).xyz;');
  s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
   varying vec3 vMix; varying vec3 vWp; float gSe; uniform sampler2D uNoise;`)
  .replace('#include <map_fragment>',`vec3 tr=texture2D(map,vMapUv).rgb; float far=distance(cameraPosition,vWp);
   vec4 na=texture2D(uNoise,vWp.xz*.11), nb=texture2D(uNoise,vWp.xz*.0131+.37), nc=texture2D(uNoise,vWp.xz*.00171+.61);
   float fine=texture2D(uNoise,vWp.xz*.83).g;
   float n1=na.r, n2=mix(mix(na.g,fine,.55),na.g,smoothstep(6.0,22.0,far)), n3=nb.r, n4=nc.r;
   float se=vMix.x+(n1-.5)*.34+(n2-.5)*.2; float sk=.3*smoothstep(150.0,900.0,far); gSe=smoothstep(.42-sk,.56+sk,se);
   vec3 snowC=mix(vec3(.66,.72,.83),vec3(.42,.49,.65),tr.r*.8);
   vec3 soil=vec3(.150,.098,.058)*(.65+.7*n2);
   vec3 gr=mix(vec3(.082,.150,.026),vec3(.190,.235,.052),n3*.6+n4*.4)*(.50+.60*n2+.42*n1);
   gr=mix(gr,soil,smoothstep(.30,.75,tr.r+(n1-.5)*.35)); gr=mix(gr,soil*.8,(1.0-smoothstep(.56,.80,se))*.75);      /* trodden paths, wet earth by the melting snow */
   vec2 pc=vWp.xz*21.0, pf=fract(pc)-.5; float ph=texture2D(uNoise,(floor(pc)+.5)/256.0,-16.0).b, pa=ph*40.0; pf=mat2(cos(pa),-sin(pa),sin(pa),cos(pa))*pf;
   float pe=mix(step(1.0-tr.g*.72,ph)*step(length(pf*vec2(1.0,1.7)),.46),tr.g*.42,smoothstep(7.0,22.0,far)); gr=mix(gr,vec3(.86,.45,.55),pe*.9);
   vec3 gc=mix(snowC,gr,gSe)*(1.0-.6*tr.b);
   gc=mix(gc,mix(vec3(.012,.022,.026),vec3(.030,.062,.026),gSe),vMix.z); float rk=clamp(vMix.y*1.25+(nc.g-.5)*1.1*smoothstep(.02,.35,vMix.y),0.0,1.0); gc=mix(gc,mix(vec3(.085,.088,.115),vec3(.15,.13,.115),gSe)*(.6+.8*nb.g),rk);
   diffuseColor.rgb*=gc;`)
  .replace('#include <normal_fragment_maps>',THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;','mapN.xy *= normalScale*(1.0-.75*gSe);'))
  .replace('#include <opaque_fragment>',   /* small glints on the snow crust, near the camera only */
   'vec2 sg=floor(vWp.xz*70.0); float sh=fract(sin(dot(sg,vec2(12.9898,78.233)))*43758.5453); vec3 vd=normalize(cameraPosition-vWp);\n float spk=step(0.9982,fract(sh*31.7+dot(vd,vec3(3.1,1.7,2.3))*1.5))*smoothstep(45.0,2.0,far)*(1.0-gSe);\n outgoingLight+=spk*vec3(1.0,0.95,0.9)*0.8;\n#include <opaque_fragment>');
};

/* ============================================================ post (desktop): AO at rest only, tone map, SMAA */
let composer=null, aoPass=null, smaaPass=null;
if(POST){ try{
  const [a,b,c,d,e]=await postP;
  composer=new a.EffectComposer(renderer); composer.addPass(new b.RenderPass(scene,camera));
  const ao=new c.GTAOPass(scene,camera,innerWidth,innerHeight); ao.updateGtaoMaterial({radius:.45,distanceExponent:1.4,thickness:1.2,scale:1.25,samples:8});
  { const ss=ao.setSize.bind(ao); ao.setSize=(w,h)=>ss(Math.max(2,Math.round(w*.5)),Math.max(2,Math.round(h*.5))); }        /* half resolution */
  { const ov=ao.overrideVisibility.bind(ao); ao.overrideVisibility=function(){ ov(); for(const o of [sky,...NOAO]) if(o) o.visible=false; }; }
  ao.enabled=false; ao.blendIntensity=0; aoPass=ao; composer.addPass(ao);
  composer.addPass(new d.OutputPass()); smaaPass=new e.SMAAPass(innerWidth,innerHeight); composer.addPass(smaaPass);
}catch(err){ composer=null; aoPass=null; smaaPass=null; } }

/* every lit shader starts compiling now, all at once, while the JS below goes on building the workshop */
const warmG=new THREE.Group(); warmG.visible=false; scene.add(warmG);
warmG.add(stub(groundMat),stub(std()),stub(std({transparent:true,depthWrite:false})),stub(INST({roughness:.8}),true),stub(new THREE.MeshBasicMaterial({vertexColors:true,side:DS})));
const warmP=(()=>{ const t0=performance.now(), p=compileFor(scene); p.then(()=>{ if(DEBUG) window.__warm=Math.round(performance.now()-t0); }); return p; })();
await pause('start',.06);


/* ---------- helpers: random ---------- */
let _seed=20261114;
function rng(){ _seed|=0; _seed=_seed+0x6D2B79F5|0; let t=Math.imul(_seed^_seed>>>15,1|_seed); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }
function withSeed(s,fn){ const keep=_seed; _seed=s; try{ return fn(); } finally{ _seed=keep; } }
const rr=(a,b)=>a+(b-a)*rng();
const lerp=(a,b,t)=>a+(b-a)*t;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const sstep=(a,b,x)=>{ const t=clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); };

/* ---------- helpers: canvas textures ---------- */
function cv(w,h){ const c=document.createElement('canvas'); c.width=w; c.height=h; return [c,c.getContext('2d')]; }
function tex(c,srgb=true,rep=true){ const t=new THREE.CanvasTexture(c); t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace; if(rep) t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=4; renderer.initTexture(t); return t; }
/* cut-out picture: see-through pixels get the plant's own colour, so its edges have no dark rim */
function cutTex(c,r,g,b){ const W=c.width, Hh=c.height, s=c.getContext('2d').getImageData(0,0,W,Hh).data, d=new Uint8Array(W*Hh*4);
  for(let y=0;y<Hh;y++) for(let x=0;x<W;x++){ const i=(y*W+x)*4, o=((Hh-1-y)*W+x)*4, a=s[i+3]; if(a<24){ d[o]=r; d[o+1]=g; d[o+2]=b; } else { d[o]=s[i]; d[o+1]=s[i+1]; d[o+2]=s[i+2]; } d[o+3]=a; }
  const t=new THREE.DataTexture(d,W,Hh); t.colorSpace=THREE.SRGBColorSpace; t.generateMipmaps=true; t.minFilter=THREE.LinearMipmapLinearFilter; t.magFilter=THREE.LinearFilter; t.anisotropy=4; t.needsUpdate=true; renderer.initTexture(t); return t; }
function normalFrom(hd,W,Hh,str){ const [c,g]=cv(W,Hh), id=g.createImageData(W,Hh), d=id.data;
  for(let y=0;y<Hh;y++) for(let x=0;x<W;x++){ const l=hd[y*W+((x-1+W)%W)], r=hd[y*W+((x+1)%W)], u=hd[((y-1+Hh)%Hh)*W+x], dn=hd[((y+1)%Hh)*W+x];
    let nx=(l-r)*str, ny=(dn-u)*str, nz=1; const k=1/Math.hypot(nx,ny,nz), i=(y*W+x)*4; d[i]=(nx*k*.5+.5)*255; d[i+1]=(ny*k*.5+.5)*255; d[i+2]=(nz*k*.5+.5)*255; d[i+3]=255; }
  g.putImageData(id,0,0); return c; }

/* ---------- surface textures: computed in workers (js/terrain.js). The texture objects exist at once, so the
   materials and the workshop can be built; the pixels are put in when a worker answers, before the first frame. ---------- */
const dtex=(size,srgb)=>{ const t=new THREE.DataTexture(null,size,size,THREE.RGBAFormat); t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace; t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.generateMipmaps=true; t.minFilter=THREE.LinearMipmapLinearFilter; t.magFilter=THREE.LinearFilter; t.anisotropy=4; return t; };
const woodT=dtex(512,true), woodN=dtex(512,false), snowN=dtex(512,false), groundN=dtex(512,false), weaveN=dtex(256,false), feltT=dtex(256,true), scratchT=dtex(256,false), noiseT=dtex(256,false);
const NTEX={woodT:[woodT],woodN:[woodN],snowN:[snowN,groundN],weaveN:[weaveN],feltT:[feltT],scratchT:[scratchT],noiseT:[noiseT]}; groundU.uNoise.value=noiseT;
const noiseP=Promise.all(noiseJobs.map(j=>j.then(r=>{ for(const k in r) for(const t of NTEX[k]){ t.image.data=r[k]; t.needsUpdate=true; renderer.initTexture(t); } })));
groundN.repeat.set(70,70); weaveN.repeat.set(3,3);
await pause('start',.08);

const HAND='"Caveat","Segoe Script","Bradley Hand","Comic Sans MS",cursive';
const SERIF='"Prata",Georgia,"Times New Roman",serif';
/* text canvases are drawn at once with fallback fonts and redrawn when the web fonts arrive */
const fontJobs=[];
if(document.fonts&&document.fonts.load){ (window.__fontCss||Promise.resolve()).then(()=>Promise.all([document.fonts.load('40px Caveat'),document.fonts.load('40px Prata')])).then(async()=>{ for(const j of fontJobs){ j.fn(); j.tex.needsUpdate=true; await pause(); } }).catch(()=>{}); }

/* Tian Shan spruce: a narrow column of drooping branches. Two of them: green for spring, with snow on the branches for winter */
const spruce=snowy=>{ const [c,g]=cv(192,576); g.scale(.75,.75); g.translate(128,0); g.lineCap='round';
  g.fillStyle='#33241a'; g.fillRect(-4,120,8,648);
  const half=t=>5+92*Math.pow(t,.78);
  for(let i=0;i<900;i++){ const t=Math.pow(i/900,.8), y=8+t*735, side=rng()<.5?-1:1, len=half(t)*(rng()<.12?rr(.95,1.2):rr(.25,1)), k=1-.45*len/(half(t)+1);
    g.strokeStyle=snowy?`hsl(${rr(158,180)},${rr(18,30)}%,${rr(16,30)*k+6}%)`:`hsl(${rr(105,142)},${rr(28,44)}%,${rr(15,31)*(1.35-k*.5)}%)`; g.lineWidth=rr(4,9);
    g.beginPath(); g.moveTo(side*len*.05,y-len*.16); g.quadraticCurveTo(side*len*.6,y-len*.08,side*len,y+len*.26); g.stroke();
    if(snowy&&i%3===0){ const a=rr(.3,.8)*len; g.strokeStyle=`rgba(${rr(222,240)},${rr(230,244)},${rr(244,253)},${rr(.7,1)})`; g.lineWidth=rr(3,7); g.beginPath(); g.moveTo(side*a,y-3); g.lineTo(side*(a+rr(5,16)),y+len*.12); g.stroke(); } }
  return cutTex(c,...(snowy?[120,136,150]:[52,74,40])); };
const treeWT=spruce(true), treeST=spruce(false);
await pause('start',.1);

const glowT=(()=>{ const [c,g]=cv(64,64), gr=g.createRadialGradient(32,32,0,32,32,32); gr.addColorStop(0,'rgba(255,255,255,1)'); gr.addColorStop(.25,'rgba(255,255,255,.5)'); gr.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle=gr; g.fillRect(0,0,64,64); return tex(c,true,false); })();

/* fake handwriting: wavy strokes in word-sized bursts */
function scribble(g,x,y,w,h,o){ const lh=o.lh||16; g.save(); g.beginPath(); g.rect(x,y,w,h); g.clip(); g.strokeStyle=o.ink; g.lineWidth=o.lw||1.3; g.lineCap='round';
  for(let ly=y+lh+ (o.top||0); ly<y+h-6; ly+=lh){ let px=x+(o.ml||10); const end=x+w-(o.mr||10)-rr(0,w*.3)*(rng()<.25?1:0);
    while(px<end){ const ww=rr(10,38); if(px+ww>end) break; g.beginPath(); const ph=rr(0,6), f=rr(.5,.9)*(o.f||1), am=rr(1.6,3.4)*(o.a||1);
      for(let t=0;t<=ww;t+=1.5){ const yy=ly-am-Math.sin(t*f+ph)*am*(.5+.5*Math.sin(t*.21+ph)), xx=px+t+(yy-ly)*(o.slant||0); if(t===0) g.moveTo(xx,yy); else g.lineTo(xx,yy); } g.stroke(); px+=ww+rr(5,9); } }
  g.restore(); }
function bars(g,x,y,w,h,o){ g.save(); g.fillStyle=o.c||'#9a9aa2'; const lh=o.lh||10; for(let ly=y; ly<y+h-lh*.5; ly+=lh){ const ww=w*(rng()<.2?rr(.3,.7):rr(.85,1)); g.fillRect(x,ly,ww,(o.t||3)); } g.restore(); }

/* atlas A: printed and handwritten things (lit by the scene) */
const RA=(x,y,w,h)=>[x/1024,1-(y+h)/1024,(x+w)/1024,1-y/1024];
const UA={ hwA:RA(0,0,256,340), hwB:RA(256,0,256,340), hwC:RA(512,0,256,340), past:RA(768,0,256,340), tin:RA(0,340,512,128), tag:RA(512,340,256,128),
  gauge:RA(768,340,200,200), sp0:RA(0,480,256,48), sp1:RA(0,528,256,48), sp2:RA(0,576,256,48), sp3:RA(0,624,256,48), plac:RA(256,480,256,96), badge:RA(512,480,128,96),
  stop:RA(256,576,128,128), meter:RA(384,576,128,128), doc:RA(768,560,256,340), blank:RA(520,600,100,100), ksma:RA(256,712,240,300) };
const [atlasAC,atlasAG]=cv(1024,1024);
function drawA(){ const c=atlasAC, g=atlasAG; g.fillStyle='#efe9dc'; g.fillRect(0,0,1024,1024);
  const page=(x,ruled)=>{ g.fillStyle='#f2ecdf'; g.fillRect(x,0,256,340); if(ruled){ g.strokeStyle='rgba(120,150,200,.35)'; g.lineWidth=1; for(let y=22;y<340;y+=16){ g.beginPath(); g.moveTo(x,y); g.lineTo(x+256,y); g.stroke(); } } };
  page(0,true); scribble(g,0,0,256,340,{ink:'#27408a',slant:-.35,lh:16,top:6});
  page(256,true); scribble(g,256,0,256,340,{ink:'#1c1c1c',slant:0,lh:16,top:6,f:1.5,a:.7,lw:1.1});
  page(512,false); scribble(g,512,0,256,200,{ink:'#555',slant:-.15,lh:20,a:1.3,lw:1.6}); g.strokeStyle='#555'; g.lineWidth=1.5; g.strokeRect(560,220,150,90); g.beginPath(); g.moveTo(560,310); g.lineTo(635,240); g.lineTo(710,310); g.stroke();
  /* past paper with red pen */
  g.fillStyle='#f7f5ef'; g.fillRect(768,0,256,340); g.fillStyle='#222'; g.fillRect(788,16,120,8); g.fillStyle='#777'; g.fillRect(788,30,70,4);
  for(let q=0;q<4;q++){ const y=52+q*72; g.fillStyle='#222'; g.fillRect(788,y,8,8); bars(g,804,y,200,40,{c:'#8c8c92',lh:9,t:3}); }
  g.strokeStyle='#c22a2a'; g.lineWidth=2.4; g.lineCap='round';
  for(const y of [66,138,282]){ g.beginPath(); g.moveTo(990,y); g.lineTo(997,y+9); g.lineTo(1012,y-10); g.stroke(); }
  g.beginPath(); g.ellipse(880,222,60,16,-.05,0,2*PI); g.stroke(); scribble(g,800,300,200,36,{ink:'#c22a2a',lh:16,slant:-.3,ml:4,lw:1.6});
  /* tin label on masking tape */
  g.fillStyle='#d9c9a3'; g.fillRect(0,340,512,128); g.fillStyle='rgba(120,100,60,.12)'; for(let i=0;i<40;i++) g.fillRect(rr(0,512),340,rr(1,3),128);
  g.fillStyle='#22201c'; g.font=`500 62px ${HAND}`; g.textAlign='center'; g.textBaseline='middle';
  /* tube bag tag */
  g.fillStyle='#f6f3ea'; g.fillRect(512,340,256,128); g.fillStyle='#22201c'; g.font=`500 44px ${HAND}`; g.textAlign='left'; g.fillText('lab:',528,392,150);
  g.strokeStyle='#22201c'; g.lineWidth=2; g.beginPath(); g.moveTo(528,440); g.lineTo(752,440); g.stroke();
  /* vacuum gauge, needle near 150 on a 0..1000 micron scale */
  g.fillStyle='#16171a'; g.fillRect(768,340,200,200); g.fillStyle='#f3f1ea'; g.beginPath(); g.arc(868,440,92,0,2*PI); g.fill();
  g.strokeStyle='#222'; g.fillStyle='#222'; g.font='600 13px Arial'; g.textAlign='center';
  for(let i=0;i<=20;i++){ const a=(-225+i*13.5)*PI/180, r0=i%5===0?66:74; g.lineWidth=i%5===0?2.5:1.2; g.beginPath(); g.moveTo(868+Math.cos(a)*r0,440+Math.sin(a)*r0); g.lineTo(868+Math.cos(a)*84,440+Math.sin(a)*84); g.stroke(); if(i%5===0) g.fillText(String(i*50),868+Math.cos(a)*52,444+Math.sin(a)*52); }
  g.font='11px Arial'; g.fillText('microns',868,494);
  { const a=(-225+3*13.5)*PI/180; g.strokeStyle='#b3261e'; g.lineWidth=3; g.beginPath(); g.moveTo(868-Math.cos(a)*14,440-Math.sin(a)*14); g.lineTo(868+Math.cos(a)*76,440+Math.sin(a)*76); g.stroke(); g.fillStyle='#222'; g.beginPath(); g.arc(868,440,7,0,2*PI); g.fill(); }
  /* book spines */
  [['SARTRE','#5d2727'],['CAMUS','#27384f'],['KAFKA','#33342f'],['NIETZSCHE','#55431f']].forEach((s,i)=>{ const y=480+i*48; g.fillStyle=s[1]; g.fillRect(0,y,256,48); g.fillStyle='rgba(255,255,255,.06)'; for(let k=0;k<14;k++) g.fillRect(rr(0,256),y,rr(1,2),48);
    g.strokeStyle='rgba(228,206,160,.7)'; g.lineWidth=1.5; g.beginPath(); g.moveTo(18,y+6); g.lineTo(18,y+42); g.moveTo(238,y+6); g.lineTo(238,y+42); g.stroke();
    g.fillStyle='#e4cea0'; g.font=`26px ${SERIF}`; g.textAlign='center'; g.textBaseline='middle'; g.fillText(s[0],128,y+26); });
  /* MUN placard with unreadable text, badge, printout */
  g.fillStyle='#f4f2ec'; g.fillRect(256,480,256,96); g.fillStyle='rgba(30,40,70,.55)'; g.fillRect(300,512,168,30); g.fillStyle='rgba(244,242,236,.55)'; for(let i=0;i<9;i++) g.fillRect(306+i*18+rr(0,4),512,rr(3,7),30);
  g.fillStyle='#f4f2ec'; g.fillRect(512,480,128,96); g.fillStyle='#b66a3a'; g.fillRect(512,480,128,20); bars(g,528,516,96,44,{c:'#8c8c92',lh:14,t:6});
  g.fillStyle='#f7f5ef'; g.fillRect(768,560,256,340); bars(g,790,584,212,290,{c:'#9b9ba3',lh:11,t:4}); g.fillStyle='rgba(240,205,90,.45)'; g.fillRect(788,648,150,12); g.fillRect(788,770,190,12); scribble(g,930,600,90,120,{ink:'#c22a2a',lh:15,ml:2,mr:2,slant:-.3});
  /* stopwatch and multimeter faces */
  g.fillStyle='#d8d8d8'; g.fillRect(256,576,128,128); g.fillStyle='#fafafa'; g.beginPath(); g.arc(320,640,56,0,2*PI); g.fill(); g.strokeStyle='#222'; for(let i=0;i<60;i++){ const a=i*PI/30; g.lineWidth=i%5?1:2.5; g.beginPath(); g.moveTo(320+Math.cos(a)*(i%5?50:44),640+Math.sin(a)*(i%5?50:44)); g.lineTo(320+Math.cos(a)*54,640+Math.sin(a)*54); g.stroke(); } g.lineWidth=2; g.beginPath(); g.moveTo(320,640); g.lineTo(350,604); g.stroke();
  g.fillStyle='#d79a1e'; g.fillRect(384,576,128,128); g.fillStyle='#9fae9a'; g.fillRect(398,588,100,34); g.fillStyle='#2a2f2a'; g.fillRect(430,594,12,22); g.fillRect(448,594,12,22); g.fillRect(470,594,12,22); g.fillStyle='#222'; g.beginPath(); g.arc(448,664,28,0,2*PI); g.fill(); g.strokeStyle='#ddd'; g.lineWidth=3; g.beginPath(); g.moveTo(448,664); g.lineTo(462,642); g.stroke();
  g.fillStyle='#f5f2e8'; g.fillRect(520,600,100,100);
  /* our debate club's green flag */
  g.fillStyle='#8fcfa6'; g.fillRect(256,712,240,300); g.strokeStyle='#2c6a45'; g.lineWidth=13; g.beginPath(); g.arc(376,840,82,0,2*PI); g.stroke();
  g.lineWidth=15; g.lineCap='round'; g.beginPath(); g.moveTo(414,808); g.bezierCurveTo(380,772,330,800,340,846); g.bezierCurveTo(350,892,412,890,416,858); g.bezierCurveTo(420,832,382,826,372,850); g.stroke();
  g.fillStyle='#2c6a45'; g.beginPath(); g.arc(420,800,10,0,2*PI); g.fill(); g.font='600 30px Arial'; g.textAlign='center'; g.textBaseline='middle'; g.fillText('DC KSMA',376,960); }
withSeed(101,drawA); const atlasA=tex(atlasAC,true,false); fontJobs.push({fn:()=>withSeed(101,drawA),tex:atlasA});
await pause('start',.11);

/* atlas E: screens (emissive) */
const UE={ lap1:RA(0,0,512,320), lap2:RA(512,0,512,320), pend:RA(0,320,384,256), ar:RA(384,320,384,256), phone:RA(768,320,128,256) };
const atlasE=(()=>{ const [c,g]=cv(1024,1024); g.fillStyle='#000'; g.fillRect(0,0,1024,1024);
  const doc=(x,hl)=>{ g.fillStyle='#2a2d36'; g.fillRect(x,0,512,320); g.fillStyle='#e9e7df'; g.fillRect(x+40,22,330,298); bars(g,x+62,48,286,262,{c:'#8d8d95',lh:13,t:5});
    g.fillStyle='rgba(240,200,80,.55)'; hl.forEach(y=>g.fillRect(x+60,y,rr(140,260),11));
    for(let i=0;i<3;i++){ const y=46+i*88+rr(0,20); g.fillStyle='#f3e6c4'; g.fillRect(x+384,y,112,58); bars(g,x+392,y+10,96,42,{c:'#8a7a55',lh:10,t:4}); g.strokeStyle='#c9a24a'; g.lineWidth=1.5; g.beginPath(); g.moveTo(x+384,y+12); g.lineTo(x+352,y+12); g.stroke(); } };
  doc(0,[100,204,256]); doc(512,[74,165]);
  /* pendulum lab, no text */
  g.fillStyle='#0f1826'; g.fillRect(0,320,384,256); g.strokeStyle='#5d6b85'; g.lineWidth=3; g.beginPath(); g.moveTo(80,350); g.lineTo(250,350); g.stroke();
  g.strokeStyle='rgba(180,200,235,.25)'; g.lineWidth=2; g.beginPath(); g.arc(165,350,140,PI*.3,PI*.7); g.stroke();
  g.strokeStyle='#dfe6f5'; g.lineWidth=2.5; g.beginPath(); g.moveTo(165,350); g.lineTo(225,476); g.stroke(); g.fillStyle='#f0b06a'; g.beginPath(); g.arc(225,476,15,0,2*PI); g.fill();
  g.strokeStyle='#39465e'; g.lineWidth=1; g.strokeRect(270,470,100,90); g.strokeStyle='#7fd0c0'; g.lineWidth=2; g.beginPath(); for(let t=0;t<=96;t+=2){ const y=515-Math.sin(t*.2)*30*Math.exp(-t*.006); if(t===0) g.moveTo(272+t,y); else g.lineTo(272+t,y); } g.stroke();
  g.fillStyle='#2b3850'; g.fillRect(20,540,150,6); g.fillRect(20,556,150,6); g.fillStyle='#dfe6f5'; g.beginPath(); g.arc(90,543,7,0,2*PI); g.fill(); g.beginPath(); g.arc(128,559,7,0,2*PI); g.fill();
  /* AR view (Flux Lab): a solenoid and its field lines over a real desk */
  { const gr=g.createLinearGradient(0,320,0,576); gr.addColorStop(0,'#3a3d44'); gr.addColorStop(.6,'#8d9096'); gr.addColorStop(1,'#d9d6cf'); g.fillStyle=gr; g.fillRect(384,320,384,256);
    g.fillStyle='#1b1c20'; g.fillRect(430,334,292,110);
    const cx=576, cy=430; g.lineWidth=1.8;
    for(let k=0;k<7;k++){ g.strokeStyle=k%2?'rgba(230,60,170,.9)':'rgba(250,120,205,.85)'; g.beginPath(); g.ellipse(cx,cy,22+k*13,64+k*8,0,0,2*PI); g.stroke(); }
    g.strokeStyle='#eef0f2'; g.lineWidth=4; for(let i=0;i<6;i++){ g.beginPath(); g.ellipse(cx,cy-50+i*20,26,7,0,0,2*PI); g.stroke(); }
    g.fillStyle='#f4d03f'; for(const [x,y,d] of [[cx-60,cy-30,1],[cx+60,cy+20,-1],[cx-30,cy-75,1],[cx+34,cy+70,-1],[cx,cy-5,1]]){ g.beginPath(); g.moveTo(x,y-7*d); g.lineTo(x-5,y+4*d); g.lineTo(x+5,y+4*d); g.closePath(); g.fill(); }
    g.fillStyle='rgba(16,17,22,.92)'; g.fillRect(400,520,352,50); g.strokeStyle='#33d1c4'; g.lineWidth=4; g.beginPath(); g.moveTo(420,545); g.lineTo(590,545); g.stroke(); g.strokeStyle='#555a66'; g.beginPath(); g.moveTo(590,545); g.lineTo(730,545); g.stroke(); g.fillStyle='#fff'; g.beginPath(); g.arc(590,545,8,0,2*PI); g.fill(); }
  /* Shumkar: slope map with skier dots (the SOS dot is a separate blinking mesh) */
  g.fillStyle='#0e1a30'; g.fillRect(768,320,128,256); g.strokeStyle='rgba(235,240,250,.85)'; g.lineWidth=7; g.lineCap='round';
  g.beginPath(); g.moveTo(800,340); g.bezierCurveTo(860,390,780,440,830,520); g.stroke(); g.lineWidth=5; g.beginPath(); g.moveTo(842,345); g.bezierCurveTo(880,400,850,470,872,520); g.stroke();
  g.setLineDash([4,5]); g.lineWidth=1.5; g.strokeStyle='#8fa0c0'; g.beginPath(); g.moveTo(784,520); g.lineTo(822,336); g.stroke(); g.setLineDash([]);
  [[812,362,'#7fd0c0'],[838,418,'#f0b06a'],[806,452,'#e8ecf5'],[862,404,'#7fd0c0'],[868,492,'#e8ecf5']].forEach(p=>{ g.fillStyle=p[2]; g.beginPath(); g.arc(p[0],p[1],5,0,2*PI); g.fill(); });
  g.fillStyle='#b3261e'; g.beginPath(); g.roundRect?g.roundRect(792,536,80,28,14):g.rect(792,536,80,28); g.fill(); g.fillStyle='#fff'; g.font='600 15px Arial'; g.textAlign='center'; g.textBaseline='middle'; g.fillText('SOS',832,551);
  return tex(c,true,false); })();
await pause('start',.13);

/* blackboard: real formulas in chalk */
const [boardC,boardG]=cv(1024,512);
function drawBoard(){ const c=boardC, g=boardG;
  g.fillStyle='#24302b'; g.fillRect(0,0,1024,512);
  for(let i=0;i<26;i++){ const x=rr(0,1024), y=rr(0,512), r=rr(40,150), gr=g.createRadialGradient(x,y,0,x,y,r); gr.addColorStop(0,`rgba(215,225,215,${rr(.03,.09)})`); gr.addColorStop(1,'rgba(215,225,215,0)'); g.fillStyle=gr; g.fillRect(x-r,y-r,2*r,2*r); }
  g.fillStyle='rgba(236,238,230,.92)'; g.strokeStyle='rgba(236,238,230,.92)'; g.lineCap='round'; g.textBaseline='alphabetic';
  const rich=(s,x,y,size,draw=true)=>{ let i=0; while(i<s.length){ let mode=0; if((s[i]==='_'||s[i]==='^')&&s[i+1]==='{'){ mode=s[i]==='_'?1:2; const e=s.indexOf('}',i); const sub=s.slice(i+2,e); g.font=`500 ${size*.62}px ${HAND}`; if(draw) g.fillText(sub,x,y+(mode===1?size*.2:-size*.42)); x+=g.measureText(sub).width+1; i=e+1; continue; }
      let j=i; while(j<s.length&&!((s[j]==='_'||s[j]==='^')&&s[j+1]==='{')) j++; const part=s.slice(i,j); g.font=`500 ${size}px ${HAND}`; if(draw) g.fillText(part,x,y); x+=g.measureText(part).width; i=j; } return x; };
  const frac=(num,den,x,y,size)=>{ const wn=rich(num,0,0,size,false), wd=rich(den,0,0,size,false), w=Math.max(wn,wd)+14; rich(num,x+(w-wn)/2,y-size*.42,size); rich(den,x+(w-wd)/2,y+size*.78,size); g.lineWidth=2.6; g.beginPath(); g.moveTo(x,y-size*.12); g.lineTo(x+w,y-size*.14); g.stroke(); return x+w; };
  /* Paschen's law */
  let x=rich('V_{b} = ',44,112,44); frac('B p d','ln(A p d) − ln[ ln(1 + 1/γ) ]',x,104,36);
  /* pendulum */
  x=rich('T = 2π',640,108,48); g.lineWidth=2.8; g.beginPath(); g.moveTo(x+4,96); g.lineTo(x+12,126); g.lineTo(x+26,50); g.lineTo(x+96,48); g.stroke(); frac('L','g',x+38,100,36);
  /* Brayton cycle with its efficiency */
  x=rich('η = 1 − ',44,318,44); x=frac('1','r_{p}^{(γ−1)/γ}',x,310,36); rich('r_{p} = p_{2} / p_{1}',44,420,34);
  g.lineWidth=2.2; g.beginPath(); g.moveTo(370,440); g.lineTo(370,270); g.moveTo(370,440); g.lineTo(560,440); g.stroke();
  g.beginPath(); g.moveTo(520,420); g.quadraticCurveTo(430,400,405,310); g.lineTo(450,300); g.quadraticCurveTo(490,380,548,392); g.closePath(); g.stroke();
  rich('p',352,286,26); rich('V',550,466,26); rich('1',524,438,22); rich('2',388,314,22); rich('3',452,294,22); rich('4',552,388,22);
  /* Lawson criterion */
  x=rich('n τ_{E} ≥ ',640,318,44); frac('12 k_{B} T','E_{ch} ⟨σv⟩',x,310,36);
  rich('D-T:  n T τ_{E} ≥ 3·10^{21} keV·s/m^{3}',640,420,30);
  /* wiped areas */
  for(let i=0;i<7;i++){ const x0=rr(60,900), y0=rr(150,480), gr=g.createLinearGradient(x0,y0,x0+rr(80,200),y0+rr(-20,20)); gr.addColorStop(0,'rgba(36,48,43,0)'); gr.addColorStop(.5,'rgba(60,74,68,.5)'); gr.addColorStop(1,'rgba(36,48,43,0)'); g.strokeStyle=gr; g.lineWidth=rr(18,34); g.beginPath(); g.moveTo(x0,y0); g.lineTo(x0+rr(80,200),y0+rr(-14,14)); g.stroke(); }
}
withSeed(202,drawBoard); const boardT=tex(boardC,true,false); fontJobs.push({fn:()=>withSeed(202,drawBoard),tex:boardT});
await pause('start',.15);


/* plain painted boards */
const [signC,signG]=cv(512,256);
function drawSign(){ const g=signG; g.fillStyle='#8f7150'; g.fillRect(0,0,512,256); for(let i=0;i<140;i++){ g.fillStyle=`rgba(${rng()<.5?60:150},${rng()<.5?40:110},${rng()<.5?20:70},${rr(.05,.16)})`; g.fillRect(0,rr(0,256),512,rr(.6,2.4)); } }
withSeed(303,drawSign); const signT=tex(signC,true,false); fontJobs.push({fn:()=>withSeed(303,drawSign),tex:signT});

/* the childhood blanket: faded, worn, one big elephant across it */
const bearT=(()=>{ const [c,g]=cv(512,384); g.fillStyle='#d6cdb8'; g.fillRect(0,0,512,384);
  g.strokeStyle='#b9ad93'; g.lineWidth=10; g.strokeRect(14,14,484,356); g.strokeStyle='#c5b99f'; g.lineWidth=3; g.strokeRect(30,30,452,324);
  const body='#7f8fa3', dark='#6b7a8e', ear='#93a2b4';
  g.fillStyle=dark; for(const x of [176,236,322,378]){ g.beginPath(); g.roundRect?g.roundRect(x,222,44,104,12):g.rect(x,222,44,104); g.fill(); }          /* legs */
  g.strokeStyle=dark; g.lineWidth=7; g.lineCap='round'; g.beginPath(); g.moveTo(420,170); g.quadraticCurveTo(452,190,440,236); g.stroke();                /* tail */
  g.fillStyle=body; g.beginPath(); g.ellipse(300,186,128,86,0,0,2*PI); g.fill();                                                                         /* body */
  g.beginPath(); g.arc(168,150,72,0,2*PI); g.fill();                                                                                                     /* head */
  g.strokeStyle=body; g.lineWidth=34; g.beginPath(); g.moveTo(118,176); g.bezierCurveTo(84,214,84,270,112,300); g.stroke();                               /* trunk */
  g.lineWidth=22; g.beginPath(); g.moveTo(112,300); g.quadraticCurveTo(124,318,146,310); g.stroke();
  g.fillStyle=ear; g.beginPath(); g.ellipse(206,150,50,66,.15,0,2*PI); g.fill(); g.strokeStyle=dark; g.lineWidth=3; g.beginPath(); g.ellipse(206,150,50,66,.15,0,2*PI); g.stroke();   /* ear */
  g.fillStyle='#2b3038'; g.beginPath(); g.arc(138,132,6,0,2*PI); g.fill(); g.fillStyle='#efe9da'; g.beginPath(); g.moveTo(128,196); g.quadraticCurveTo(112,214,122,230); g.quadraticCurveTo(134,214,140,198); g.fill();   /* eye, tusk */
  g.fillStyle='rgba(206,202,192,.26)'; g.fillRect(0,0,512,384);                                  /* washed out */
  for(let i=0;i<34;i++){ const x=rr(0,512), y=rr(0,384), r=rr(24,90), gr=g.createRadialGradient(x,y,0,x,y,r), l=rng()<.5; gr.addColorStop(0,l?`rgba(214,210,200,${rr(.12,.3)})`:`rgba(120,112,100,${rr(.05,.14)})`); gr.addColorStop(1,l?'rgba(214,210,200,0)':'rgba(120,112,100,0)'); g.fillStyle=gr; g.fillRect(x-r,y-r,2*r,2*r); }
  return tex(c); })();

/* yurt lattice (kerege): crossing slats with gaps */
const latticeT=(()=>{ const [c,g]=cv(128,128); g.clearRect(0,0,128,128); g.strokeStyle='#7a4a2c'; g.lineWidth=9; for(let i=-2;i<4;i++){ g.beginPath(); g.moveTo(i*64,0); g.lineTo(i*64+128,128); g.stroke(); g.beginPath(); g.moveTo(i*64+128,0); g.lineTo(i*64,128); g.stroke(); } const t=tex(c); return t; })();

/* footprints: T is Taalai's sole (chevrons), O another adult (bars), K small (dots) */
function printTex(kind){ const W=128,Hh=256, hd=new Float32Array(W*Hh);
  const [cc,g]=cv(W,Hh), id=g.createImageData(W,Hh), d=id.data;
  for(let y=0;y<Hh;y++) for(let x=0;x<W;x++){ const dx=x-64;
    const e=Math.min(Math.hypot(dx/40,(y-88)/72),Math.hypot(dx/27,(y-150)/62),Math.hypot(dx/32,(y-208)/38))-1;
    const m=sstep(.1,-.12,e); let tr;
    if(kind==='T') tr=((Math.abs(dx)*.9+y)%24)<10?1:0; else if(kind==='O') tr=(y%20)<9?1:0; else tr=(Math.hypot((x%22)-11,(y%22)-11)<6)?1:0;
    hd[y*W+x]=1-m*(.75-.4*tr); const i=(y*W+x)*4; const sh=255-m*30*(1-tr); d[i]=d[i+1]=d[i+2]=sh; d[i+3]=m*215; }
  g.putImageData(id,0,0); return { map:tex(cc,true,false), nrm:tex(normalFrom(hd,W,Hh,6),false,false) }; }


await pause('terrain',.17);

/* ============================================================ scene, materials, batching */

const MATS={
  wood:std({map:woodT,normalMap:woodN,normalScale:new THREE.Vector2(.7,.7),roughness:.82,...solid}),
  metal:std({metalness:1,roughness:1,roughnessMap:scratchT,metalnessMap:scratchT}),
  paint:std({roughness:.62}),
  gloss:std({roughness:.22}),
  fabric:std({roughness:1,normalMap:weaveN}),
  felt:std({roughness:1,map:feltT}),
  paper:std({roughness:.92}),
  snow:std({roughness:.92,normalMap:snowN,normalScale:new THREE.Vector2(.5,.5),...solid}),
  print:std({map:atlasA,roughness:.88}),
  screen:std({roughness:.25,emissive:0xffffff,emissiveMap:atlasE,emissiveIntensity:1.0}),
  board:std({map:boardT,roughness:.95,...solid}),
  sign:std({map:signT,roughness:.85,emissive:0xffffff,emissiveMap:signT,emissiveIntensity:.5}),
  bear:std({map:bearT,roughness:1,normalMap:weaveN,...solid}),
  ember:new THREE.MeshBasicMaterial({vertexColors:true,side:DS}),
  glass:std({transparent:true,opacity:.2,roughness:.03,depthWrite:false}),
  clear:std({transparent:true,opacity:.17,roughness:.18,depthWrite:false}),
  water:std({roughness:.04,metalness:.75})
};
const NOSHADOW={glass:1,clear:1,water:1,screen:1,ember:1};
const batches={}; for(const k in MATS) batches[k]=[];
const TICK=[], STEAM=[], GLOWS=[], NOAO=[], REG={}, PRINTS={}, ZG={};

let M4=new THREE.Matrix4(); const _stack=[];
const _e=new THREE.Euler(), _q=new THREE.Quaternion(), _col=new THREE.Color();
function mat4(x,y,z,ry=0,rx=0,rz=0,sx=1,sy=1,sz=1){ _e.set(rx,ry,rz,'YXZ'); _q.setFromEuler(_e); return new THREE.Matrix4().compose(new V3(x,y,z),_q.clone(),new V3(sx,sy,sz)); }
function push(x,y,z,ry=0,rx=0,rz=0){ _stack.push(M4); M4=M4.clone().multiply(mat4(x,y,z,ry,rx,rz)); }
function pop(){ M4=_stack.pop(); }
function W(x,y,z){ return new V3(x,y,z).applyMatrix4(M4); }

/* put: bake one primitive into the current zone's batch for its material */
function put(mat,geo,x,y,z,c=0xffffff,o={}){
  let g=geo; if(geo.index){ g=geo.toNonIndexed(); geo.dispose(); }
  g.applyMatrix4(mat4(x,y,z,o.ry,o.rx,o.rz,o.sx,o.sy,o.sz).premultiply(M4));
  const n=g.attributes.position.count, col=new Float32Array(n*3); _col.set(c);
  for(let i=0;i<n;i++){ col[i*3]=_col.r; col[i*3+1]=_col.g; col[i*3+2]=_col.b; }
  g.setAttribute('color',new THREE.BufferAttribute(col,3));
  if(!g.attributes.uv) g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(n*2),2));
  if(o.uv){ const a=g.attributes.uv; for(let i=0;i<n;i++) a.setXY(i,a.getX(i)*o.uv[0]+(o.uv[2]||0),a.getY(i)*o.uv[1]+(o.uv[3]||0)); }
  for(const k of Object.keys(g.attributes)) if(k!=='position'&&k!=='normal'&&k!=='uv'&&k!=='color') g.deleteAttribute(k);
  batches[mat].push(g); return g;
}
/* flush: merge what was put since the last flush into one mesh per material, for this zone only.
   Each zone is its own group, so frustum culling works and only the workshop goes into the shadow pass.
   Nothing is compiled here: the shaders were all started at once in warm(). */
function flush(name,shadow){
  const grp=new THREE.Group(); grp.name=name;
  for(const k in batches){ const list=batches[k]; if(!list.length) continue; const g=mergeGeometries(list,false); for(const t of list) t.dispose(); list.length=0;
    const m=new THREE.Mesh(g,MATS[k]); m.castShadow=!!shadow&&!NOSHADOW[k]; m.receiveShadow=!!shadow&&k!=='ember'&&k!=='screen'; if(k==='glass'||k==='clear') m.renderOrder=3; grp.add(m); }
  scene.add(grp); ZG[name]=grp; shadowsDirty();
}
function shadowsDirty(){ renderer.shadowMap.needsUpdate=true; }

function bx(mat,w,h,d,x,y,z,c,o={}){ if(mat==='wood'&&!o.uv){ const L=Math.max(w,h,d); o=Object.assign({uv:[L/1.3,rr(.25,.45),rng(),rng()]},o); } return put(mat,new THREE.BoxGeometry(w,h,d),x,y,z,c,o); }
function cy(mat,rt,rb,h,x,y,z,c,o={}){ return put(mat,new THREE.CylinderGeometry(rt,rb,h,o.seg||16,1,!!o.open),x,y,z,c,o); }
function sp(mat,r,x,y,z,c,o={}){ return put(mat,new THREE.SphereGeometry(r,o.seg||14,o.seg2||10),x,y,z,c,o); }
function tr(mat,R,r,x,y,z,c,o={}){ return put(mat,new THREE.TorusGeometry(R,r,8,o.seg||20,o.arc||2*PI),x,y,z,c,o); }
function lt(mat,prof,x,y,z,c,o={}){ return put(mat,new THREE.LatheGeometry(prof.map(p=>new THREE.Vector2(p[0],p[1])),o.seg||20),x,y,z,c,o); }
function tb(mat,pts,rad,c,o={}){ const cur=new THREE.CatmullRomCurve3(pts.map(p=>new V3(p[0],p[1],p[2]))); return put(mat,new THREE.TubeGeometry(cur,o.seg||Math.max(8,pts.length*6),rad,o.rs||6,false),0,0,0,c,o); }
/* quad with a rectangle of an atlas; faces +Z, pass rx:-PI/2 to lay it flat */
function qd(mat,w,h,rect,x,y,z,o={}){ const g=new THREE.PlaneGeometry(w,h), a=g.attributes.uv; for(let i=0;i<a.count;i++) a.setXY(i,lerp(rect[0],rect[2],a.getX(i)),lerp(rect[1],rect[3],a.getY(i))); return put(mat,g,x,y,z,o.c||0xffffff,o); }

/* picking and tour registry; anchor: where a stop's main photo hangs in the world as a small print */
function reg(id,o){ REG[id]={cam:W(...o.cam),look:W(...o.look),m:W(...o.m),boxC:W(o.box[0],o.box[1],o.box[2]),boxS:new V3(o.box[3],o.box[4],o.box[5]),tall:null}; if(pendingFly===id) fly(id); if(whenThere&&UI.state().cur===id){ whenThere(); whenThere=null; } }
function anchor(id,x,y,z,ry=0,rx=0,size=.15){ PRINTS[id]={m:M4.clone().multiply(mat4(x,y,z,ry,rx)),size,pos:W(x,y,z),mesh:null,state:0}; }

function gnormal(x,z){ const e=.4; return new V3(H(x-e,z)-H(x+e,z),2*e,H(x,z-e)-H(x,z+e)).normalize(); }
const curveOf=pts=>new THREE.CatmullRomCurve3(pts.map(p=>new V3(p[0],0,p[1])));
const sample=(pts,step)=>{ const c=curveOf(pts), n=Math.max(2,Math.round(c.getLength()/step)); return c.getSpacedPoints(n); };

REG.overview={cam:new V3(12,deckY+3.7,26),look:new V3(0,deckY+4.5,-1)};
/* on the entry screen the text takes the left side, or the lower part on a phone: the workshop stands in what is left */
const COVER={wide:new V3(-3.4,deckY+4.3,.5),tall:new V3(-.2,deckY-1.6,-1)};

/* lantern posts along every trail */
const LANT=[];
for(const k in PATHS){ const c=curveOf(PATHS[k]), L=c.getLength(), n=Math.floor(L/7); for(let i=1;i<=n;i++){ const t=i*7/L; if(t>.98) continue; const p=c.getPointAt(t), tg=c.getTangentAt(t), s=i%2?1:-1; LANT.push([p.x-tg.z*s*1.15,p.z+tg.x*s*1.15]); } }

LANT.push([1.6,-10.4]);      /* one more by the debate benches */

/* where the cherry trees stand: x, z, size. The first one is by the workshop; the third stands right where the snow ends */
const SAKURA=[[-8.6,5.3,1.12],[-11.6,-10.8,.95],[3.3,-11.2,.9],[-8.2,14.2,.9],[-21,8.5,1],[8.5,41,1.05],[-5,44,.95]];

/* the data map of the ground (see groundMat): red trails, green petals, blue shade */
const toPx=v=>(v/160+.5)*1024;
const trailT=(()=>{ const [c,g]=cv(1024,1024); g.fillStyle='#000'; g.fillRect(0,0,1024,1024); g.lineCap='round'; g.lineJoin='round'; g.globalCompositeOperation='lighter';
  const soft=(draw)=>{ for(const [w,a] of [[2.4,.22],[1.7,.3],[1,.4]]){ g.strokeStyle=g.fillStyle=`rgba(255,0,0,${a})`; draw(w*6.4); } };
  for(const k in PATHS){ const p=sample(PATHS[k],.8); soft(w=>{ g.lineWidth=w; g.beginPath(); p.forEach((q,i)=>{ const X=toPx(q.x), Y=toPx(q.z); if(i) g.lineTo(X,Y); else g.moveTo(X,Y); }); g.stroke(); }); }
  const spot=(x,z,r,col,a,sx=1,sy=1,rot=0)=>{ g.save(); g.translate(toPx(x),toPx(z)); g.rotate(rot); g.scale(sx,sy); const R=r*6.4, gr=g.createRadialGradient(0,0,0,0,0,R); gr.addColorStop(0,`rgba(${col},${a})`); gr.addColorStop(.5,`rgba(${col},${a*.6})`); gr.addColorStop(1,`rgba(${col},0)`); g.fillStyle=gr; g.fillRect(-R,-R,2*R,2*R); g.restore(); };
  for(let i=0;i<26;i++){ const a=i/26*2*PI; spot(Math.cos(a)*6.7,Math.sin(a)*4.4,1.3,'255,0,0',.25); }
  spot(ZONE.circle[0],ZONE.circle[1],4,'255,0,0',.8); spot(-13.3,-1,2.2,'255,0,0',.7); spot(9.6,-15.4,3.4,'255,0,0',.8); spot(2,34,2.4,'255,0,0',.6);
  const dir=Math.atan2(-SUN.z,-SUN.x);
  SAKURA.forEach(([x,z,s],i)=>{ spot(x,z,5.6*s,'0,255,0',.95); spot(x-SUN.x*1.5,z-SUN.z*1.5,4*s,'0,255,0',.5); spot(x,z,1.5*s,'0,0,255',.7);
    if(i) spot(x-SUN.x*5*s,z-SUN.z*5*s,3.4*s,'0,0,255',.75,1.5,1,dir); });      /* the first tree has a real shadow */
  /* where things touch the ground, a soft dark spot, or they seem to hover */
  const shade=(x,z,r,a,sx,sy,ry)=>spot(x,z,r,'0,0,255',a,sx,sy,-ry); { const [x,z]=ZONE.circle; shade(x,z,.75,.95,1.1,1,0); for(const [a,b,ry] of [[-1.9,-1.75,.12],[1.9,-1.75,-.12],[-1.9,1.75,-.12],[1.9,1.75,.12]]) shade(x+a,z+b,.62,.9,1.9,.75,ry); shade(x+3.05,z+1.2,.55,.8,1,1,0); }
  shade(9.4,-14.9,.7,.8,2,.8,.45); shade(9.4+Math.cos(.45)*.35+Math.sin(.45)*.95,-14.9-Math.sin(.45)*.35+Math.cos(.45)*.95,.6,.8,1.7,.7,.3); shade(7.6,-8.6,.65,.85,1.5,.8,.9);
  return tex(c,false,false); })();
const poolT=(()=>{ const [c,g]=cv(1024,1024); g.fillStyle='#000'; g.fillRect(0,0,1024,1024);
  const pool=(x,z,r,a)=>{ const X=toPx(x), Y=toPx(z), R=r*6.4, gr=g.createRadialGradient(X,Y,0,X,Y,R); gr.addColorStop(0,`rgba(255,176,98,${a})`); gr.addColorStop(.35,`rgba(255,160,80,${a*.42})`); gr.addColorStop(1,'rgba(255,150,70,0)'); g.fillStyle=gr; g.fillRect(X-R,Y-R,2*R,2*R); };
  for(const l of LANT) pool(l[0],l[1],3.4,.95);
  g.save(); g.translate(toPx(ZONE.yurt[0]+5.4),toPx(ZONE.yurt[1])); g.scale(1.9,1); const gr=g.createRadialGradient(0,0,0,0,0,15); gr.addColorStop(0,'rgba(255,170,95,.95)'); gr.addColorStop(.5,'rgba(255,160,80,.4)'); gr.addColorStop(1,'rgba(255,150,70,0)'); g.fillStyle=gr; g.fillRect(-16,-16,32,32); g.restore();
  pool(ZONE.fork[0],ZONE.fork[1]+.2,3.2,.8);
  return tex(c,true,false); })();
await pause('terrain',.2);

groundMat.map=trailT; groundMat.normalMap=groundN; groundMat.emissiveMap=poolT;
{ const d=await groundP, g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(d.pos,3)); g.setAttribute('normal',new THREE.BufferAttribute(d.nor,3)); g.setAttribute('aMix',new THREE.BufferAttribute(d.mix,3)); g.setAttribute('uv',new THREE.BufferAttribute(d.uv,2)); g.setIndex(new THREE.BufferAttribute(d.idx,1));
  g.computeBoundingSphere(); const ground=new THREE.Mesh(g,groundMat); ground.receiveShadow=true; ground.frustumCulled=false; scene.add(ground); }
await pause('sky',.26);

/* ============================================================ spruces (instanced alpha cards) */
const TREES=[];
{
  const pos=[],uv=[],nor=[],idx=[]; for(let k=0;k<3;k++){ const a=k*PI/3, cx=Math.cos(a)*.5, sz=Math.sin(a)*.5, b=pos.length/3; pos.push(-cx,0,-sz, cx,0,sz, cx,1,sz, -cx,1,-sz); uv.push(0,0,1,0,1,1,0,1); for(let i=0;i<4;i++) nor.push(0,1,0); idx.push(b,b+1,b+2,b,b+2,b+3,b,b+2,b+1,b,b+3,b+2); }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3)); g.setIndex(idx);
  const NT=TIERS.high.trees, sets=[treeWT,treeST].map(map=>new THREE.InstancedMesh(g,INST({map,roughness:1}),NT)), cnt=[0,0]; const pathPts=[]; for(const k in PATHS) sample(PATHS[k],2).forEach(p=>pathPts.push(p));
  let n=0, guard=0; const c=new THREE.Color();
  while(n<NT&&guard++<6000){ const a=rr(0,2*PI), r=40+Math.pow(rng(),1.4)*170, x=Math.cos(a)*r, z=Math.sin(a)*r;
    if(fbm(x*.02+40,z*.02+11,2)<.47) continue;
    if(z<-10&&Math.abs(x-(19-z*.15))<17) continue;                      /* keep the piste open */
    if(Math.abs(x-(21+.15*z))<4.5) continue;                             /* gully */
    if(z>6&&Math.abs(x-2)<5+z*.42) continue;                             /* the view down the road */
    let ok=SAKURA.every(q=>Math.hypot(q[0]-x,q[1]-z)>9); for(const p of pathPts) if(Math.hypot(p.x-x,p.z-z)<5){ ok=false; break; } for(const k in ZONE) if(Math.hypot(ZONE[k][0]-x,ZONE[k][1]-z)<9) ok=false; if(!ok) continue;
    const h=7+Math.pow(rng(),1.3)*10, w=h*rr(.3,.5), k=season(x,z)>.5?1:0, im=sets[k]; im.setMatrixAt(cnt[k],mat4(x,H(x,z)-.25,z,rr(0,PI),0,0,w,h,w)); c.setHSL(k?rr(.17,.27):rr(.52,.62),k?.28:.08,rr(.6,1)); im.setColorAt(cnt[k]++,c); n++; }
  sets.forEach((im,k)=>{ im.userData.full=cnt[k]; im.count=Math.round(cnt[k]*Math.min(1,TIERS[tier].trees/NT)); im.frustumCulled=false; scene.add(im); TREES.push(im); NOAO.push(im); });
}
/* glows for lamps (points, so the AO pass ignores them); called again as more lamps appear */
function makeGlows(){ const groups={}; for(const g of GLOWS){ const k=g[1]+'_'+g[2]; (groups[k]=groups[k]||[]).push(g[0]); } GLOWS.length=0;
  for(const k in groups){ const [size,col]=k.split('_').map(Number), a=new Float32Array(groups[k].length*3); groups[k].forEach((p,i)=>{ a[i*3]=p.x; a[i*3+1]=p.y; a[i*3+2]=p.z; });
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(a,3)); g.computeBoundingSphere(); scene.add(new THREE.Points(g,new THREE.PointsMaterial({map:glowT,color:col,size,transparent:true,opacity:.55,blending:THREE.AdditiveBlending,depthWrite:false,sizeAttenuation:true}))); } }
/* lantern posts */
{ const posts=LANT.map(l=>[l[0],H(l[0],l[1]),l[1]]);
  for(const p of posts){ cy('paint',.035,.045,1.15,p[0],p[1]+.575,p[2],0x4a3423,{seg:8}); bx('paint',.13,.02,.13,p[0],p[1]+1.3,p[2],0x2a2a2e); sp('ember',.05,p[0],p[1]+1.22,p[2],0xffd9a0,{seg:10,seg2:8}); }
  flush('trails',false);
  posts.forEach(p=>GLOWS.push([new V3(p[0],p[1]+1.22,p[2]),1.0,0xffb070]));
  GLOWS.push([new V3(ZONE.yurt[0]+3,H(ZONE.yurt[0],ZONE.yurt[1])+1.0,ZONE.yurt[1]),2.2,0xffa860]);
  GLOWS.push([LAMP.clone().add(new V3(0,.02,0)),.8,0xffc98f]); makeGlows(); }

await pause('workshop',.3);

/* ============================================================ camera, controls */
const controls=new OrbitControls(camera,canvas);
controls.enableDamping=true; controls.dampingFactor=.07; controls.minDistance=.6; controls.maxDistance=60; controls.maxPolarAngle=PI/2-.02;
controls.rotateSpeed=.6; controls.zoomSpeed=.8; controls.screenSpacePanning=false;
controls.autoRotate=false; controls.autoRotateSpeed=.35;
camera.position.copy(REG.overview.cam); controls.target.copy(REG.overview.look);

/* half of the width and height, in metres, that a story must show, and how much further than its own place the camera may step back */
const FIT={ overview:[7.4,3.4,1.5], table:[1.75,.85,1.35], detective:[.27,.2,1.7], badges:[.4,.26,1.6], wasys:[.72,.5,1.3], fusor:[.62,.42,1.4], jet:[.46,.3,1.4], drone:[.32,.2,1.5], toolbox:[.46,.3,1.4], alevels:[1.5,.85,1.9], carpenter:[.8,.5,1.4], psych:[.85,.5,1.4], yurt:[.9,.85,1.1], circle:[2.7,1.1,1.8], shumkar:[1.25,1,1.8], page:[.85,.6,1.3] };
let flyS=null, pendingFly=null, lastInput=performance.now(), here='overview', loose=false, cutT=0, shown=false;
const halfTan=()=>Math.tan(camera.fov*PI/360), veil=document.getElementById('veil');
/* where the camera stands for a story on this screen: the subject has to fit into the part the card leaves free */
function pose(id){ const r=REG[id], tall=VW<VH&&r.tall, cam0=tall?tall.cam:r.cam, look=tall?tall.look:r.look, d0=cam0.distanceTo(look); if(id==='overview'&&(SHOT||!UI.state().entered)) return {cam:cam0,look:VW<VH?COVER.tall:COVER.wide};
  const A=UI.area(), f=FIT[id], h=halfTan()/VH, need=Math.max(f[0]/(h*Math.max(80,A.r-A.l)),f[1]/(h*Math.max(80,A.b-A.t))), d=clamp(need,d0*.8,d0*f[2]);
  return {cam:look.clone().addScaledVector(cam0.clone().sub(look),d/d0),look}; }
/* things the camera must not fly through */
const SOLID=(()=>{ const [yx,yz]=ZONE.yurt, y=H(yx,yz), D=deckY, b=(x0,y0,z0,x1,y1,z1)=>new THREE.Box3(new V3(x0,y0,z0),new V3(x1,y1,z1));
  return {yurt:b(yx-3.2,y,yz-3.2,yx+3.2,y+3.4,yz+3.2),board:b(0,D+.8,-3.35,2.6,D+2.2,-3.1),roof:b(-6.4,D+2.85,-4,6.4,D+3.65,4),table:b(-2.8,D+.4,-.8,1,D+.9,.2),shelf:b(-5.3,D,-3.55,-3.3,D+2,-2.95),bench:b(-5.75,D+.5,-.7,-4.8,D+1.2,1.4),chair:b(4.4,D,.4,5.6,D+1,1.6)}; })();
const seg=new THREE.Ray(), hitP=new V3();
const crosses=(a,b,box)=>{ seg.origin.copy(a); seg.direction.copy(b).sub(a).normalize(); return box.containsPoint(a)!==box.containsPoint(b)||(!box.containsPoint(a)&&!!seg.intersectBox(box,hitP)&&hitP.distanceTo(a)<a.distanceTo(b)); };
function place(p){ camera.position.copy(p.cam); controls.target.copy(p.look); flyS=null; camDirty=true; }
function glide(p,ms){ flyS={p0:camera.position.clone(),t0:controls.target.clone(),p1:p.cam,t1:p.look,d:ms,s:performance.now()}; }
function fly(id){ if(!REG[id]){ pendingFly=id; return; } pendingFly=null; here=id; loose=false; lastInput=performance.now(); clearTimeout(cutT);
  const p=pose(id), d=camera.position.distanceTo(p.cam); if(REDUCE||!shown||SHOT){ veil.classList.remove('on'); place(p); return; }
  if(d<.01&&controls.target.distanceTo(p.look)<.01){ veil.classList.remove('on'); return; }
  let cutIt=d>34; for(const k in SOLID) if(crosses(camera.position,p.cam,SOLID[k])) cutIt=true;
  if(!cutIt){ veil.classList.remove('on'); glide(p,clamp(430+d*50,450,1200)); return; }
  /* a wall or a roof in between: a short cut instead of a flight through it */
  flyS=null; veil.classList.add('on'); cutT=setTimeout(()=>{ const q=pose(here); camera.position.copy(q.look).addScaledVector(q.cam.clone().sub(q.look),1.07); controls.target.copy(q.look); aimNow=true; glide(q,650); veil.classList.remove('on'); },170); }
/* the free part of the screen changed (the card opened, the phone was turned): stand right again, unless the visitor has moved the camera */
function layout(){ camDirty=true; if(!shown||loose||!REG[here]||veil.classList.contains('on')) return; const p=pose(here); if(flyS){ flyS.p1=p.cam; flyS.t1=p.look; return; } if(camera.position.distanceTo(p.cam)<.005) return; if(REDUCE) place(p); else glide(p,360); }
controls.addEventListener('start',()=>{ lastInput=performance.now(); });
for(const ev of ['pointerdown','pointermove','wheel','keydown','touchstart']) window.addEventListener(ev,()=>{ lastInput=performance.now(); },{passive:true});

/* ============================================================ markers, hover, picking */
const marksEl=document.getElementById('marks'), linesEl=document.getElementById('lines'), tipEl=document.getElementById('tip');
const ORDER=UI.ITEMS.map(i=>i.id).filter(i=>i!=='overview'), SPOTS=[], proxies=[], proxyRoot=new THREE.Group(), POOL=new Map(); let NODES=[], pressed=false, marksOn=false;
function buildMarkers(){ for(const id of ORDER){ const r=REG[id]; if(!r) continue; SPOTS.push({id,p:r.m}); const px=new THREE.Mesh(new THREE.BoxGeometry(1,1,1)); px.position.copy(r.boxC); px.scale.copy(r.boxS); px.userData.id=id; proxyRoot.add(px); proxies.push(px); }
  proxyRoot.updateMatrixWorld(true); marksOn=true; camDirty=true; }
const groupName=n=>n.name||n.ids.length+' stories';
function markOf(n){ let m=POOL.get(n.key); if(m) return m; const b=document.createElement('button'), i=document.createElement('i'), many=n.ids.length>1, ch=[...new Set(n.ids.map(UI.chapter))], one=UI.ITEMS.find(x=>x.id===n.ids[0]);
  b.type='button'; b.className='mk'+(!many&&one.parent!=null?' sub':''); b.appendChild(i); b.dataset.ids=n.ids.join(' ');
  i.textContent=many?(ch.length===1?ch[0]+'+':ch[ch.length-1]-ch[0]===ch.length-1||ch.length>2?ch[0]+'\u2013'+ch[ch.length-1]:ch.join(', ')):one.parent!=null?'+':one.stop;
  b.setAttribute('aria-label',many?groupName(n)+': '+n.ids.map(UI.title).join(', '):UI.title(n.ids[0])); if(many){ b.setAttribute('aria-haspopup','true'); b.setAttribute('aria-expanded','false'); }
  b.addEventListener('click',e=>{ e.stopPropagation(); if(skip===b){ skip=null; return; } if(many){ if(b.getAttribute('aria-expanded')==='true') UI.closePick(true); else UI.group(n.ids,groupName(n),b); } else UI.pick(n.ids[0],e.detail===0); });
  b.addEventListener('pointerdown',e=>{ const second=!!held||fingers.size>0; if(held) handOver(); skip=null; pressed=true; held={b,id:e.pointerId,type:e.pointerType,main:e.isPrimary,x:e.clientX,y:e.clientY}; if(second) handOver(); });
  b.addEventListener('pointermove',e=>{ if(held&&held.id===e.pointerId&&Math.hypot(e.clientX-held.x,e.clientY-held.y)>8) handOver(); }); b.addEventListener('pointerenter',()=>tip(groupNameOf(b))); b.addEventListener('focus',()=>{ if(b.matches(':focus-visible')) tip(groupNameOf(b)); }); for(const ev of ['pointerleave','blur']) b.addEventListener(ev,()=>tip(null));
  m={b,x:0,y:0,line:null,tip:many?groupName(n):UI.title(n.ids[0])}; b._m=m; POOL.set(n.key,m); return m; }
/* a turn or a pinch may begin with a finger on a marker: then the gesture is passed on to the world and the marker is not pressed */
let held=null, skip=null;
function handOver(){ const h=held; held=null; pressed=false; skip=h.b; tip(null); canvas.dispatchEvent(new PointerEvent('pointerdown',{pointerId:h.id,pointerType:h.type,isPrimary:h.main,clientX:h.x,clientY:h.y,button:0,buttons:1,cancelable:true})); try{ canvas.setPointerCapture(h.id); }catch(e){} tap=null; }
const groupNameOf=b=>({text:b._m.tip,x:b._m.x,y:b._m.y});
for(const ev of ['pointerup','pointercancel']) window.addEventListener(ev,()=>{ held=null; if(pressed){ pressed=false; setTimeout(()=>{ camDirty=true; },0); } },true);
function tip(t){ if(!t){ tipEl.style.opacity=0; return; } tipEl.textContent=t.text; const w=tipEl.offsetWidth; tipEl.style.transform=`translate(${clamp(t.x+20,6,Math.max(6,VW-w-6)).toFixed(0)}px,${clamp(t.y+20,6,VH-34).toFixed(0)}px)`; tipEl.style.opacity=1; }
let curId='overview';
function setCurrent(id){ curId=id; camDirty=true; }
/* only what changed is written to the page; a marker under a pressed finger never moves */
function drawMarks(){ if(!marksOn||pressed) return; const pts=[]; if(UI.state().entered&&!flyS) for(const s of SPOTS){ _v.copy(s.p).project(camera); if(_v.z>=1) continue; let hid=false; for(const k of ['board','yurt']) if(s.id!=='yurt'&&crosses(camera.position,s.p,SOLID[k])) hid=true; if(!hid) pts.push({id:s.id,x:(_v.x*.5+.5)*VW,y:(-_v.y*.5+.5)*VH}); }
  const A=UI.area(), next=self.MARKS.layout(pts,A,UI.GROUPS,ORDER,NODES,UI.state().open?curId:null,Math.hypot(camera.position.x,camera.position.z)>15), keys=new Set(next.map(n=>n.key));
  for(const n of NODES) if(!keys.has(n.key)){ const m=POOL.get(n.key); if(document.activeElement===m.b) UI.stable(); if(m.b.getAttribute('aria-expanded')==='true') UI.closePick(); m.b.remove(); if(m.line){ m.line.remove(); m.line=null; } }
  let after=null; for(const n of next){ const m=markOf(n), want=after?after.nextSibling:marksEl.firstChild; if(m.b.parentNode!==marksEl||(want!==m.b&&document.activeElement!==m.b)) marksEl.insertBefore(m.b,want); after=m.b;
    m.x=Math.round(n.x); m.y=Math.round(n.y); m.b.style.transform=`translate(${m.x}px,${m.y}px)`; const on=String(n.ids.includes(curId)); if(m.on!==on) m.b.setAttribute('aria-current',m.on=on);
    const far=n.ids.length===1&&Math.hypot(n.x-n.ax,n.y-n.ay)>9; if(far){ if(!m.line){ m.line=document.createElementNS('http://www.w3.org/2000/svg','line'); linesEl.appendChild(m.line); } for(const [k,v] of [['x1',n.x],['y1',n.y],['x2',n.ax],['y2',n.ay]]) m.line.setAttribute(k,v.toFixed(1)); } else if(m.line){ m.line.remove(); m.line=null; } }
  NODES=next; }

const ray=new THREE.Raycaster(), ndc=new THREE.Vector2();
/* what lies under a point of the picture: a story, or the group its marker is folded into */
function hit(x,y){ if(!marksOn||!UI.state().entered) return null; const r=canvas.getBoundingClientRect(); ndc.set((x-r.left)/r.width*2-1,-((y-r.top)/r.height*2-1)); ray.setFromCamera(ndc,camera); const h=ray.intersectObjects(proxies,false).map(x=>x.object.userData.id); if(!h.length) return null;
  const id=h[0]==='table'?h.find(i=>i==='detective'||i==='badges')||'table':h[0]; return {id,node:NODES.find(n=>n.ids.length>1&&n.ids.includes(id))||null}; }
let tap=null, mouse=null; const fingers=new Set();
function hover(){ const h=mouse&&hit(mouse.x,mouse.y); canvas.style.cursor=h?'pointer':'grab'; tip(h?{text:h.node?groupName(h.node):UI.title(h.id),x:mouse.x-4,y:mouse.y}:null); }
/* a tap is one finger that hardly moved; a drag, a pinch or a cancelled gesture never opens a story */
canvas.addEventListener('pointerdown',e=>{ if(held) handOver(); fingers.add(e.pointerId); tap=fingers.size===1&&e.button===0?{id:e.pointerId,x:e.clientX,y:e.clientY,t:performance.now()}:null; });
canvas.addEventListener('pointermove',e=>{ if(fingers.size){ if(tap&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>8) tap=null; if(!tap){ if(fingers.has(e.pointerId)){ loose=true; flyS=null; } mouse=null; tip(null); canvas.style.cursor='grabbing'; } return; } if(e.pointerType==='mouse'){ mouse={x:e.clientX,y:e.clientY}; hover(); } });
canvas.addEventListener('pointerup',e=>{ fingers.delete(e.pointerId); const t=tap; tap=null; canvas.style.cursor='grab'; if(!t||t.id!==e.pointerId||performance.now()-t.t>600) return;
  const h=hit(e.clientX,e.clientY); if(!h) return; if(h.node) UI.group(h.node.ids,groupName(h.node),POOL.get(h.node.key).b); else UI.pick(h.id); });
for(const ev of ['pointercancel','lostpointercapture']) canvas.addEventListener(ev,e=>{ fingers.delete(e.pointerId); if(ev==='pointercancel') tap=null; });
canvas.addEventListener('pointerleave',()=>{ mouse=null; tip(null); });
canvas.addEventListener('wheel',()=>{ loose=true; flyS=null; },{passive:true});

/* ============================================================ sizing: keep the subject clear of the panel */
let VW=1,VH=1, offX=0,offY=0, camDirty=true;
function applySize(){ renderer.setPixelRatio(PXR); renderer.setSize(VW,VH,false); if(composer){ composer.setPixelRatio(PXR); composer.setSize(VW,VH); } }
/* the two stills on the entry screen are cropped like "cover"; the camera crops the same way, so the world appears exactly over them */
function fovFor(a){ const b=a<1?.5625:16/9, f=a<1?58:44; return Math.atan(Math.tan(f*PI/360)*(a<1?b/clamp(a,b,1):b/Math.max(a,b)))*360/PI; }
function resize(){ VW=stage.clientWidth||1; VH=stage.clientHeight||1; applySize(); camera.aspect=VW/VH; camera.fov=fovFor(VW/VH); camera.updateProjectionMatrix(); aimNow=true; if(!loose&&REG[here]&&!flyS) place(pose(here)); camDirty=true; }
let aimNow=false;       /* move the picture beside the card at once, without gliding */
function aim(dt){ const A=UI.area(), tx=SHOT?0:VW/2-(A.l+A.r)/2, ty=SHOT?0:VH/2-(A.t+A.b)/2, k=REDUCE||aimNow||!shown?1:Math.min(1,dt*7); aimNow=false;
  if(Math.abs(tx-offX)<.3&&Math.abs(ty-offY)<.3) return;
  offX+=(tx-offX)*k; offY+=(ty-offY)*k; if(Math.abs(offX)<.5&&Math.abs(offY)<.5) camera.clearViewOffset(); else camera.setViewOffset(VW,VH,offX,offY,VW,VH); }
if(window.ResizeObserver) new ResizeObserver(resize).observe(stage); else addEventListener('resize',resize); resize();

/* ============================================================ photo prints inside the world */
const texLoader=new THREE.TextureLoader();
function printMesh(pr,map,ratio){ const w=ratio>=1?pr.size:pr.size*ratio, h=ratio>=1?pr.size/ratio:pr.size, g=new THREE.Group();
  const back=new THREE.Mesh(white(new THREE.BoxGeometry(w+.014,h+.014,.0012)),std({color:0xefeadf,roughness:.9})); g.add(back);
  if(map){ const ph=new THREE.Mesh(white(new THREE.PlaneGeometry(w,h)),std({map,roughness:.55})); ph.position.z=.001; g.add(ph); }
  g.matrixAutoUpdate=false; g.matrix.copy(pr.m).multiply(new THREE.Matrix4().makeTranslation(0,h/2+.007,0)); scene.add(g); pr.mesh=g; shadowsDirty(); camDirty=true; }
function updatePrints(){ for(const id in PRINTS){ const pr=PRINTS[id]; if(pr.state) continue; const p=UI.photo(id);
    if(!p){ if(EDIT){ pr.state=2; printMesh(pr,null,1.5); } else pr.state=3; continue; }
    if(camera.position.distanceTo(pr.pos)>8&&curId!==id) continue;
    /* the small copy if there is one, else the photo itself */
    const ok=t=>{ t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; pr.state=2; printMesh(pr,t,(p.w&&p.h&&!p.video)?p.w/p.h:(t.image.width/t.image.height)); };
    const src=p.video?p.poster:p.src;           /* a clip hangs in the world as its still frame */
    pr.state=1; texLoader.load(p.video?src:SITE.small(src),ok,undefined,()=>texLoader.load(src,ok,undefined,()=>{ pr.state=3; })); } }

/* ============================================================ pacing: resolution, quality level, idle */
const perf={n:0,sum:0,cpu:0,sec:performance.now(),warm:0,warmSum:0,good:0,hold:0,ceil:9,fps:0,ms:0,slowHits:0};
function setTier(t){ if(t===tier) return; tier=t; const T=TIERS[t]; for(const im of TREES) im.count=Math.round(im.userData.full*Math.min(1,T.trees/TIERS.high.trees)); if(GRASS) GRASS.count=Math.min(GRASS.userData.full,T.grass); if(SNOW) SNOW.geometry.setDrawRange(0,T.snow);
  if(twi.shadow.mapSize.x!==T.shadow){ twi.shadow.mapSize.set(T.shadow,T.shadow); if(twi.shadow.map){ twi.shadow.map.dispose(); twi.shadow.map=null; } shadowsDirty(); }
  if(PXR>T.prMax){ PXR=T.prMax; applySize(); } camDirty=true; }
function govern(dtMs,cpuMs){
  if(SHOT) return;
  if(dtMs>250) return;                               /* the browser is holding frames back (background tab, power saving) or one frame hiccuped: that says nothing about this device */
  perf.n++; perf.sum+=dtMs; perf.cpu+=cpuMs;
  if(!tierLocked&&built&&perf.warm<90&&UI.state().entered){ perf.warm++; perf.warmSum+=dtMs; if(perf.warm===90){ const a=perf.warmSum/90; if(a>26) setTier(tier==='high'?'med':'low'); if(a>40&&tier!=='low'){ perf.warm=0; perf.warmSum=0; } } }
  const now=performance.now(); if(now-perf.sec<1000) return;
  const avg=perf.sum/perf.n, cpu=perf.cpu/perf.n; perf.fps=1000/avg; perf.ms=avg; perf.sec=now; perf.n=0; perf.sum=0; perf.cpu=0;
  if(idle) return;                                   /* at 30 fps on purpose: do not read that as slowness */
  const max=Math.min(DPR,TIERS[tier].prMax,perf.ceil);
  if(avg>18&&PXR>.75){ if(perf.good>0) perf.ceil=PXR-.125; PXR=Math.max(.75,PXR-.125); perf.good=0; perf.hold=now+20000; applySize(); camDirty=true; }
  else if((avg<12||(avg<17.4&&cpu<7))&&PXR<max){ perf.good++; if(perf.good>=3&&now>perf.hold){ PXR=Math.min(max,PXR+.125); perf.good=0; applySize(); camDirty=true; } }
  else perf.good=0;
  if(avg>45&&tier==='low'&&PXR<=.75){ if(++perf.slowHits===4) UI.slow(); }
  else if(avg>30&&!tierLocked&&tier!=='low'&&PXR<=.75) setTier(tier==='high'?'med':'low');
}
const dbgEl=document.getElementById('dbg'); if(DEBUG){ dbgEl.hidden=false; window.__dbg={THREE,LOG,REG,tick:()=>tick(),scene,renderer,camera,controls,get composer(){ return composer; },ZG,LIGHTS,twi}; }

/* ============================================================ loop */
const clock=new THREE.Clock(), _v=new V3(), lastCam=new Float32Array(32);
let idle=false, lastRender=0, moving=0, aoFade=0, SNOW=null, GRASS=null, built=false, aoWarm=false;
function camChanged(){ const a=camera.matrixWorld.elements, b=camera.projectionMatrix.elements; let ch=camDirty; for(let i=0;i<16;i++){ if(Math.abs(a[i]-lastCam[i])>1e-5||Math.abs(b[i]-lastCam[16+i])>1e-6) ch=true; lastCam[i]=a[i]; lastCam[16+i]=b[i]; } camDirty=false; return ch; }
let resting=false, frames=0;                                   /* a dialog covers the world: nothing to draw */
function tick(){
  const now=performance.now(); if(resting||lost) return;
  idle=!flyS&&now-lastInput>6000;
  if(idle&&now-lastRender<(now-lastInput>25000?47:30)) return;      /* nothing is happening: 30 frames a second are enough, later 20 */
  const dtMs=lastRender?now-lastRender:16.7; lastRender=now;
  const dt=Math.min(.05,clock.getDelta()), t=clock.elapsedTime;
  if(flyS){ const k=Math.min(1,(now-flyS.s)/flyS.d), e=k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;
    camera.position.lerpVectors(flyS.p0,flyS.p1,e); controls.target.lerpVectors(flyS.t0,flyS.t1,e); if(k>=1){ flyS=null; camDirty=true; } }
  controls.update();
  /* stay inside the world and above the snow */
  const tg=controls.target, tr2=Math.hypot(tg.x,tg.z); if(tr2>60){ tg.x*=60/tr2; tg.z*=60/tr2; } tg.y=clamp(tg.y,H(tg.x,tg.z)-.5,H(tg.x,tg.z)+14);
  const fl=H(camera.position.x,camera.position.z)+.35; if(camera.position.y<fl) camera.position.y=fl;
  aim(dt); camera.updateMatrixWorld();
  const changed=camChanged(), aoDue=aoPass&&TIERS[tier].ao&&aoWarm&&!aoPass.enabled&&now-moving>300; if(REDUCE&&!changed&&!renderer.shadowMap.needsUpdate&&!aoDue) return;      /* nothing moves by itself in this mode */
  if(!REDUCE) for(const f of TICK) f(t,dt);
  /* AO only when the camera rests: off while moving, back 0.3 s after it stops, faded in over 0.4 s */
  if(aoPass){ if(changed) moving=now; const rest=now-moving, want=TIERS[tier].ao&&aoWarm&&(rest>300||SHOT);
    if(!want){ aoPass.enabled=false; aoFade=0; } else { aoPass.enabled=true; aoFade=SHOT||REDUCE?1:Math.min(1,aoFade+dt/.4); aoPass.blendIntensity=aoFade; } }
  frames++; renderer.info.reset();
  /* with a composer every frame goes through it, on every level: drawing straight to the screen would need a second set of shaders */
  if(composer){ smaaPass.enabled=tier!=='low'; composer.render(dt); } else renderer.render(scene,camera);
  if(changed){
    drawMarks(); if(mouse) hover();
    updatePrints();
  }
  const cpu=performance.now()-now; govern(dtMs,cpu);
  if(DEBUG){ const r=renderer.info.render; dbgEl.textContent=`${perf.fps.toFixed(0)} fps  ${perf.ms.toFixed(1)} ms${idle?'  idle':''}\ncalls ${r.calls}  tris ${(r.triangles/1000).toFixed(0)}k\npr ${PXR.toFixed(3)}  q ${tier}${aoPass&&aoPass.enabled?'  ao':''}\nbuild step max ${Math.max(...STEPS)} ms`; }
}
function startLoop(){ if(running) return; running=true; clock.getDelta(); lastRender=0; renderer.setAnimationLoop(tick); }
document.addEventListener('visibilitychange',()=>{ if(!running) return; if(document.hidden) renderer.setAnimationLoop(null); else { clock.getDelta(); lastRender=0; renderer.setAnimationLoop(tick); } });

/* The workshop is ready. A shader is really built only when it draws for the first time, and that used to freeze the page right after
   it said "ready". So the first frame is drawn while the still picture is on screen, and shown when the GPU reports it is done. */
const gpuDone=()=>new Promise(res=>{ const gl=renderer.getContext(); if(!gl.fenceSync) return res(); const f=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0); gl.flush(); const t0=performance.now();
  const look=()=>{ if(lost||performance.now()-t0>9000) return res(); const r=gl.clientWaitSync(f,0,0); if(r===gl.ALREADY_SIGNALED||r===gl.CONDITION_SATISFIED){ gl.deleteSync(f); res(); } else setTimeout(look,12); }; setTimeout(look,4); });
const learn=()=>{ for(const p of renderer.info.programs){ p.getUniforms(); p.getAttributes(); } };      /* the answers a shader needs, asked before anything is drawn */
function drawOnce(){ aim(0); controls.update(); camera.updateMatrixWorld(); renderer.info.reset(); if(composer){ smaaPass.enabled=tier!=='low'; composer.render(.016); } else renderer.render(scene,camera); }
async function firstFrame(){
  const t0=performance.now(); await Promise.all([warmP,noiseP]); gate=new Promise(r=>{ openGate=()=>{ gate=null; r(); }; }); learn(); _gpu+=performance.now()-t0; await new Promise(r=>setTimeout(r));
  const want=UI.state().cur; if(REG[want]){ here=want; place(pose(want)); }
  /* one kind of material at a time, so the buttons on the entry screen answer in between */
  const rest=scene.children.filter(o=>o!==warmG&&!o.isLight&&o.visible); for(const o of rest) o.visible=false; warmG.visible=true; const kinds=[...warmG.children]; shadowsDirty();
  for(const k of kinds){ for(const q of kinds) q.visible=q===k; drawOnce(); await gpuDone(); await new Promise(r=>setTimeout(r)); if(lost) return openGate(); }
  for(const o of rest) o.visible=true; scene.remove(warmG); shadowsDirty(); drawOnce(); await gpuDone(); if(lost) return openGate();
  window.__world={ fly, layout, setCurrent, rest:on=>{ resting=on; if(!on){ lastRender=0; clock.getDelta(); } camDirty=true; }, lite:on=>{ tierLocked=on; setTier(on?'low':MOBILE?'med':'high'); }, entered:()=>{ lastInput=performance.now(); camDirty=true; },
    /* for the tests in tools/test */
    busy:()=>!!flyS||veil.classList.contains('on'), at:()=>here, dist:()=>camera.position.distanceTo(controls.target), pose:()=>[...camera.position.toArray(),...controls.target.toArray()].map(v=>+v.toFixed(3)), frames:()=>frames, memory:()=>({...renderer.info.memory,programs:renderer.info.programs.length}),
    where:id=>{ const v=REG[id].boxC.clone().project(camera); return [(v.x*.5+.5)*VW,(-v.y*.5+.5)*VH]; }, view:(turn,zoom)=>{ const p=pose('overview'), o=p.cam.clone().sub(p.look).multiplyScalar(zoom).applyAxisAngle(new V3(0,1,0),turn); loose=true; place({cam:o.add(p.look),look:p.look}); } };
  /* a link straight to a far place (the yurt, the slope): the picture opens when that place is built */
  if(!REG[want]&&UI.state().cur!=='overview'){ openGate(); await new Promise(r=>{ whenThere=r; }); }
  const now=UI.state().cur; if(REG[now]){ here=now; place(pose(now)); } shown=true; shadowsDirty(); aimNow=true; startLoop();
  UI.ready('first'); window.__perf={first:Math.round(performance.now()),steps:STEPS}; requestAnimationFrame(()=>setTimeout(openGate));
}
let whenThere=null;

/* ============================================================ zones and props */
const PR={T:[],O:[],K:[]};
const WD={deck:0x6b4c32,dark:0x4a3423,table:0x7a5c3e,pale:0xb99872,chair:0x8a6a48};
const tint=(c,v=.1)=>{ _col.set(c).multiplyScalar(1+rr(-v,v)); return _col.getHex(); };
const vb=(w,h,d,x,y,z,c,o={})=>bx('wood',h,w,d,x,y,z,c,Object.assign({rz:PI/2},o));   /* upright timber, grain running up */

function mug(x,y,z,c,o={}){ push(x,y,z,o.ry||rr(0,6));
  cy('gloss',.04,.036,.09,0,.045,0,c,{open:true}); cy('gloss',.036,.036,.004,0,.002,0,c); tr('gloss',.022,.006,.05,.048,0,c);
  if(o.level!==0) cy('gloss',.036,.036,.002,0,o.level||.074,0,o.tea||0x6e4a2a); if(o.steam!==false) STEAM.push(W(0,.11,0)); pop(); }
function jacket(c,sy){ sp('fabric',1,0,sy+.3,-.27,c,{sx:.27,sy:.27,sz:.06}); sp('fabric',1,0,sy+.36,-.14,c,{sx:.25,sy:.17,sz:.05});
  cy('fabric',.065,.065,.5,0,sy+.5,-.2,c,{rz:PI/2}); cy('fabric',.062,.05,.44,-.29,sy+.27,-.23,c,{rz:-.1}); cy('fabric',.062,.05,.4,.29,sy+.29,-.23,c,{rz:.12});
  tr('fabric',.07,.028,0,sy+.56,-.2,tint(c,.2),{rx:PI/2,sx:1.5}); }
function chair(x,z,ry,o={}){ const k=o.k||1, sy=.45*k, W0=tint(WD.chair,.08); push(x,0,z,ry+rr(-.22,.22));
  for(const [lx,lz] of [[-.19,-.19],[.19,-.19],[-.19,.19],[.19,.19]]) vb(.04,sy,.04,lx,sy/2,lz,W0);
  bx('wood',.44,.035,.44,0,sy+.017,0,W0); vb(.04,.5,.035,-.19,sy+.25,-.2,W0); vb(.04,.5,.035,.19,sy+.25,-.2,W0);
  bx('wood',.42,.09,.022,0,sy+.44,-.2,W0); bx('wood',.42,.055,.022,0,sy+.24,-.2,W0);
  if(o.jacket!=null) jacket(o.jacket,sy);
  if(o.bear){ bx('bear',.46,.36,.026,0,sy+.33,-.24,0xffffff,{rx:.03}); bx('fabric',.46,.2,.026,0,sy+.42,-.17,0xcfc6b2,{rx:-.03}); cy('fabric',.036,.036,.46,0,sy+.515,-.205,0xcfc6b2,{rz:PI/2}); }
  pop(); }
function stool(x,z){ push(x,0,z,rr(0,6)); cy('wood',.17,.17,.035,0,.5,0,tint(WD.pale),{seg:20}); for(let i=0;i<3;i++){ const a=i*2.094; cy('wood',.02,.022,.5,Math.cos(a)*.11,.25,Math.sin(a)*.11,WD.dark,{rz:Math.cos(a)*.12,rx:-Math.sin(a)*.12}); } pop(); }
function laptop(x,y,z,ry,rect){ push(x,y,z,ry); bx('metal',.32,.014,.22,0,.007,0,0x8d9096); bx('paint',.28,.002,.11,0,.0145,-.03,0x15161a);
  push(0,.014,-.11,0,-.28); bx('metal',.32,.2,.008,0,.1,-.004,0x8d9096); qd('screen',.3,.186,rect,0,.1,.001); pop(); pop(); }
function book(x,y,z,ry,c,spine){ push(x,y,z,ry); bx('paint',.2,.03,.14,0,.015,0,c); bx('paper',.19,.022,.135,.003,.015,0,0xe9e2d0); if(spine) qd('print',.2,.03,spine,0,.015,.0705); pop(); }
function sheet(rect,x,y,z,ry,w=.21,h=.297){ if(rect) qd('print',w,h,rect,x,y,z,{rx:-PI/2,ry}); else bx('paper',w,.001,h,x,y,z,0xf5f2e8,{ry}); }
function ribbon(mat,pts,c){ const pos=[],nor=[],uv=[]; for(let i=0;i<pts.length-1;i++){ const a=pts[i], b=pts[i+1], dx=b[0]-a[0], dz=b[2]-a[2], L=Math.hypot(dx,dz)||1, nx=-dz/L, nz=dx/L, wa=a[3]/2, wb=b[3]/2;
    const A=[a[0]-nx*wa,a[1],a[2]-nz*wa], B=[a[0]+nx*wa,a[1],a[2]+nz*wa], C=[b[0]-nx*wb,b[1],b[2]-nz*wb], D=[b[0]+nx*wb,b[1],b[2]+nz*wb];
    pos.push(...A,...B,...C,...B,...D,...C); for(let k=0;k<6;k++){ nor.push(0,1,0); uv.push(0,0); } }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3)); g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); put(mat,g,0,0,0,c); }

/* ---------------- A: the workshop ---------------- */
push(0,deckY,0);
bx('paint',11.9,.24,7.4,0,-.17,0,0x17120f);
for(let i=0;i<39;i++) bx('wood',12,.045,.185,0,-.0225,-3.75+.096+i*.1925,tint(WD.deck,.14));
bx('wood',12.04,.28,.05,0,-.16,3.76,WD.dark); bx('wood',12.04,.28,.05,0,-.16,-3.76,WD.dark); bx('wood',7.5,.28,.05,6.0,-.16,0,WD.dark,{ry:PI/2}); bx('wood',7.5,.28,.05,-6.0,-.16,0,WD.dark,{ry:PI/2});
for(const [sx,sz,ry] of [[.6,4.05,0],[-3.2,4.05,0],[3.2,-4.05,0],[-6.3,.4,PI/2],[6.3,1,PI/2]]) bx('wood',1.2,.12,.5,sx,-.24,sz,tint(WD.deck),{ry});
for(const [x,z,h] of [[-5.75,-3.5,2.95],[5.75,-3.5,2.95],[-5.75,3.5,3.3],[5.75,3.5,3.3]]){ vb(.16,h,.16,x,h/2,z,WD.dark); bx('wood',.5,.08,.08,x-Math.sign(x)*.22,h-.3,z,WD.dark,{rz:Math.sign(x)*.8}); }
push(0,3.12,0,0,-.05);
  bx('wood',12.3,.14,.12,0,0,3.5,WD.dark); bx('wood',12.3,.14,.12,0,0,-3.5,WD.dark);
  for(let i=0;i<9;i++) bx('wood',7.7,.12,.06,-5.75+i*1.4375,.13,0,tint(WD.dark),{ry:PI/2});
  bx('paint',12.66,.016,7.86,0,.205,0,0x3a281c);      /* closes the gaps between the boards, or the sun draws dots on the floor */
  for(let i=0;i<27;i++) bx('wood',12.7,.025,.288,0,.205,-3.9+.15+i*.2925,tint(0x7a5a3c,.14));
pop();
/* garland along the eaves */
{ const top=z=>3.12+z*.05-.16, spans=[]; for(let i=0;i<3;i++){ spans.push([[-5.75+i*3.833,3.5],[-5.75+(i+1)*3.833,3.5]]); spans.push([[-5.75+i*3.833,-3.5],[-5.75+(i+1)*3.833,-3.5]]); }
  for(let i=0;i<2;i++){ spans.push([[-5.75,-3.5+i*3.5],[-5.75,i*3.5]]); spans.push([[5.75,-3.5+i*3.5],[5.75,i*3.5]]); }
  for(const [a,b] of spans){ const pts=[], L=Math.hypot(b[0]-a[0],b[1]-a[1]), n=Math.round(L/.42); for(let i=0;i<=n;i++){ const t=i/n, x=lerp(a[0],b[0],t), z=lerp(a[1],b[1],t), y=top(z)-Math.sin(t*PI)*.24; pts.push([x,y,z]); if(i>0&&i<n){ sp('ember',.028,x,y-.04,z,0xffe2b4,{seg:8,seg2:6}); GLOWS.push([W(x,y-.04,z),.34,0xffb070]); } } tb('paint',pts,.005,0x101010,{seg:n*2,rs:4}); } }

await flush('deck',true);
makeGlows();
await pause('workshop',.36);
/* 1: the shared table */
push(-.9,0,-.3);
  bx('wood',3.6,.05,.95,0,.755,0,WD.table); bx('wood',3.6,.052,.045,0,.755,.455,0xbb9d78); bx('wood',3.6,.052,.045,0,.755,-.455,0xb79873);
  for(const x of [-1.45,1.45]){ vb(.07,.73,.07,x,.365,-.36,WD.dark,{rx:.0}); vb(.07,.73,.07,x,.365,.36,WD.dark); bx('wood',.07,.07,.8,x,.2,0,WD.dark); } bx('wood',2.9,.07,.05,0,.2,0,WD.dark);
  const seats=[[-1.2,-.85,0],[0,-.95,0,0x46525c],[1.2,-1.1,0],[-1.2,.9,PI,0x2f4a66],[0,1.15,PI],[1.25,.88,PI],[-2.3,.05,PI/2,0xa8853a],[2.35,-.1,-PI/2]];
  for(const s of seats) chair(s[0],s[1],s[2],{jacket:s[3]});
  const T=.78;
  bx('paint',.14,.006,.09,-.15,T+.003,.02,0x1d5236,{ry:.3}); for(let i=0;i<4;i++) bx('paint',.022,.007,.022,-.19+i*.03,T+.009,.02+i*.012,0x101012,{ry:.3}); bx('metal',.05,.012,.008,-.11,T+.011,.055,0xc9c9c9,{ry:.3});
  bx('paint',.165,.01,.055,.12,T+.005,-.13,0xe6e2d6,{ry:-.2});
  tb('paint',[[-.1,T+.01,.03],[0,T+.05,-.04],[.09,T+.012,-.12]],.0025,0xb3261e); tb('paint',[[-.12,T+.01,.0],[-.02,T+.04,-.1],[.11,T+.012,-.14]],.0025,0x2a4f9a); tb('paint',[[-.18,T+.01,.04],[-.3,T+.03,.15],[-.42,T+.006,.1]],.0025,0xd6b23a);
  push(.5,T,.12,.4); bx('paint',.085,.035,.16,0,.0175,0,0xd79a1e); qd('print',.075,.075,UA.meter,0,.0355,.02,{rx:-PI/2}); pop();
  tb('paint',[[.46,T+.02,.04],[.3,T+.05,.0],[.05,T+.012,.05],[-.08,T+.012,.04]],.003,0xb3261e); tb('paint',[[.5,T+.02,.03],[.4,T+.04,-.1],[.2,T+.012,-.1]],.003,0x111111);
  cy('paint',.009,.009,.12,.85,T+.03,-.2,0x24509a,{rz:1.35,ry:.5}); cy('metal',.003,.002,.08,.76,T+.045,-.15,0xb0b0b0,{rz:1.35,ry:.5}); cy('metal',.03,.03,.012,.9,T+.006,-.22,0x555);
  cy('paint',.035,.035,.04,-.55,T+.02,-.25,0xb5651d); cy('paint',.02,.02,.045,-.55,T+.022,-.25,0x222);
  bx('paint',.31,.006,.215,-.85,T+.003,.12,0x26303e,{ry:.15}); sheet(UA.hwA,-.925,T+.008,.108,.15,.148,.21); sheet(UA.hwA,-.775,T+.008,.131,.15,.148,.21);
  cy('paint',.004,.004,.17,-.7,T+.012,.13,0xd6b23a,{rz:PI/2,ry:.9});
  sheet(UA.hwB,1.0,T+.002,-.18,-.3,.148,.21); sheet(UA.hwC,.95,T+.002,.22,.5,.148,.21); cy('paint',.004,.004,.15,1.12,T+.006,-.2,0x2a2a2a,{rz:PI/2,ry:-.4});
  mug(-1.25,T,-.3,0x9aa7b4); mug(-.1,T,-.32,0xd9d2c4); mug(1.15,T,-.33,0x7a2f2a); mug(-1.2,T,.3,0xd9d2c4); mug(.56,T,-.36,0x4a5d4a,{level:.035,steam:false,tea:0x4a2f1a}); mug(1.3,T,.28,0xc9a25a); mug(-1.65,T,.02,0x9aa7b4); mug(1.62,T,-.05,0xd9d2c4);
  sp('fabric',1,.62,T+.02,.3,0x8a3a2e,{sx:.05,sy:.022,sz:.085,ry:.4}); sp('fabric',1,.72,T+.022,.27,0x8a3a2e,{sx:.05,sy:.022,sz:.085,ry:-.3}); sp('fabric',1,.585,T+.02,.26,0x8a3a2e,{sx:.02,sy:.016,sz:.035});
  cy('paint',.008,.008,.11,-.42,T+.008,-.3,0xb3261e,{rz:PI/2,ry:.2}); cy('metal',.003,.003,.1,-.52,T+.008,-.32,0xb0b0b0,{rz:PI/2,ry:.2});
  sp('fabric',1,1.7,.24,.62,0x39424e,{sx:.17,sy:.24,sz:.12}); sp('fabric',1,1.7,.18,.74,0x2f3742,{sx:.12,sy:.12,sz:.05}); tr('fabric',.11,.015,1.7,.3,.52,0x23292f,{ry:PI/2,sy:1.4});
  anchor('table',-.42,.78,.31,.3,-.24);
  reg('table',{cam:[1.7,2.45,3.9],look:[0,.6,-.1],m:[0,1.3,0],box:[0,.7,0,4.6,1.4,2.4]});
  /* 2: a phone face up on the table, one unread message */
  push(.03,T,.21,-.22); bx('paint',.082,.009,.168,0,.0045,0,0x07080c); bx('ember',.074,.0012,.158,0,.0096,0,0x0b1330); bx('ember',.04,.0012,.011,0,.0104,-.045,0xc9d2ee); bx('ember',.024,.0012,.003,0,.0104,-.057,0x5d6a94); bx('ember',.064,.0012,.02,0,.0104,.038,0x3a4877); bx('ember',.01,.0012,.01,-.024,.0112,.038,0x5aa0ff); bx('ember',.03,.0012,.0025,.004,.0112,.034,0xe6ecff); bx('ember',.036,.0012,.0025,.007,.0112,.041,0xaab6da); pop();
  anchor('detective',.17,T,.12,-.12,-.24,.13);
  reg('detective',{cam:[.3,1.27,.8],look:[.085,.78,.165],m:[.03,.95,.21],box:[.06,.82,.2,.3,.12,.26]});
  /* 3: two conference badges with their cords */
  for(const [x,z,ry,c,c2] of [[1.33,.02,.35,0x2f6fb0,0xe9e6dc],[1.47,.1,-.2,0xb23a35,0xf2efe6]]){ push(x,T,z,ry);
    bx('paper',.086,.0024,.124,0,.0014+(x>1.4?.003:0),0,c2); bx('paint',.086,.0026,.026,0,.0018+(x>1.4?.003:0),-.049,c); bx('paint',.05,.0026,.006,0,.0018+(x>1.4?.003:0),-.006,0x33363d); bx('paint',.034,.0026,.004,0,.0018+(x>1.4?.003:0),.01,0x8a8d94); bx('metal',.014,.004,.008,0,.003,-.066,0xb8bcc2);
    tb('fabric',[[0,.004,-.07],[.05,.005,-.12],[.13,.004,-.13],[.15,.004,-.05],[.09,.006,.0],[.02,.005,-.08]],.0034,c,{seg:40}); pop(); }
  anchor('badges',1.2,T,.16,.1,-.24,.13);
  reg('badges',{cam:[1.95,1.46,.92],look:[1.4,.78,.02],m:[1.4,.96,.04],box:[1.4,.82,.05,.42,.12,.34]});
pop();
/* pendant lamp over the table */
cy('paint',.006,.006,.75,-.9,2.72,-.3,0x111); lt('metal',[[.03,.1],[.07,.08],[.2,0]],-.9,2.25,-.3,0x2d3a34); sp('ember',.04,-.9,2.27,-.3,0xffd9a0);

await flush('table',true); await pause('workshop',.42);
/* 2: fusor station (table along the west edge; local +z looks into the workshop) */
push(-5.25,0,.3,PI/2);
{ bx('wood',1.9,.045,.8,0,.74,0,WD.pale); for(const [x,z] of [[-.88,-.33],[.88,-.33],[-.88,.33],[.88,.33]]) vb(.06,.72,.06,x,.36,z,WD.dark); bx('wood',1.76,.05,.04,0,.3,-.33,WD.dark);
  const T=.7625;
  /* microwave shell, cover off, transformer gone */
  push(-.62,T,-.08); const mc=0xcfcabd; bx('paint',.46,.012,.34,0,.006,0,mc); bx('paint',.012,.27,.34,-.224,.135,0,mc); bx('paint',.012,.27,.34,.224,.135,0,mc); bx('paint',.46,.27,.012,0,.135,-.164,mc); bx('paint',.11,.27,.012,.17,.135,.164,0x2a2c30);
    bx('paint',.012,.25,.3,.1,.135,0,0xb9b4a6); bx('metal',.07,.07,.07,.165,.16,-.08,0x8a8f98); for(let i=0;i<5;i++) bx('metal',.09,.003,.07,.165,.125+i*.016,-.08,0xa9adb3);
    tb('paint',[[.16,.03,.05],[.13,.06,.1],[.15,.1,.12]],.003,0xb3261e,{seg:6}); tb('paint',[[.19,.03,.04],[.2,.07,.09]],.003,0x2a4f9a,{seg:4});
    push(-.23,0,.17,-2.0); bx('paint',.34,.26,.02,.17,.135,0,mc); bx('paint',.24,.16,.022,.17,.14,0,0x15171a); pop();
  pop();
  /* the transformer that came out of it */
  /* the high-voltage supply: a grey box with a black tube and red lamps */
  push(-.18,T,-.24,.1); bx('paint',.24,.05,.12,0,.025,0,0xbfc2c6); cy('paint',.03,.03,.18,0,.08,-.01,0x141416,{rz:PI/2,seg:16}); for(const x of [-.06,-.02]) sp('ember',.006,x,.051,.045,0xff3b30,{seg:8,seg2:6}); cy('paint',.012,.012,.008,.06,.054,.04,0x222222,{seg:10}); pop();
  push(-.2,T,.12,.3); bx('metal',.11,.095,.085,0,.0475,0,0x33363c); bx('metal',.075,.065,.125,0,.0475,0,0xb87333); bx('paint',.03,.03,.126,.0,.0475,0,0xcbb26a); pop();
  /* chamber */
  /* chamber, as it really is: a dark steel cylinder lying on its side, clamped between a plywood plate with a rough
     round hole (glass behind it) and a white plastic plate, on four threaded rods; the hole is turned to the visitor */
  const cx=.25, cz=-.05, PORT=.58, CY=.19;
  push(cx,T,cz,PORT);
    put('metal',new THREE.CylinderGeometry(.13,.13,.22,40,1,true),0,CY,0,0x2a2c31,{rx:PI/2});
    put('ember',new THREE.CylinderGeometry(.125,.125,.215,32,1,true),0,CY,0,0x2b1646,{rx:PI/2}); put('ember',new THREE.CircleGeometry(.125,28),0,CY,-.107,0x1c0e30);   /* inside it is lit violet by the discharge */
    bx('glass',.3,.3,.008,0,CY,.115,0x1c2a28);                                              /* glass plate */
    { const sh=new THREE.Shape(); sh.moveTo(-.19,-.19); sh.lineTo(.19,-.19); sh.lineTo(.19,.19); sh.lineTo(-.19,.19); sh.closePath();
      const hole=new THREE.Path(); for(let k=0;k<22;k++){ const a=-k/22*2*PI, r=.056+(k%2?.006:0)+Math.sin(k*7.3)*.003; if(k) hole.lineTo(Math.cos(a)*r,Math.sin(a)*r); else hole.moveTo(Math.cos(a)*r,Math.sin(a)*r); } hole.closePath(); sh.holes.push(hole);
      put('wood',new THREE.ExtrudeGeometry(sh,{depth:.016,bevelEnabled:false,curveSegments:4}),0,CY,.121,0xc79a5a,{uv:[2.2,2.2,.5,.5]}); }
    bx('paper',.38,.38,.01,0,CY,-.118,0xe9e7e0);                                             /* white plastic plate */
    for(const [x,y] of [[-.16,-.16],[.16,-.16],[-.16,.16],[.16,.16]]){ cy('metal',.006,.006,.36,x,CY+y,.005,0x8d9197,{rx:PI/2,seg:8}); for(const z of [.143,-.128]) cy('metal',.014,.014,.01,x,CY+y,z,0xb0b3b8,{rx:PI/2,seg:6}); }
    /* brass fitting on top, sealed with glue */
    cy('metal',.016,.016,.022,0,CY+.139,.02,0xb8923a,{seg:6}); cy('metal',.009,.009,.03,0,CY+.16,.02,0xb8923a,{seg:10}); sp('gloss',1,0,CY+.13,.02,0xe8eef0,{sx:.026,sy:.008,sz:.026});
    /* the wire comes in at the white plate, held with black tape; a spark at the rim */
    bx('fabric',.07,.02,.012,-.11,CY+.13,-.108,0x0c0c0e,{rz:.5}); bx('ember',.05,.004,.004,-.07,CY+.085,-.108,0xe9dcff,{rz:-.35}); GLOWS.push([W(-.075,CY+.085,-.105),.16,0xb99cff]);
    /* the inner grid: seen through the hole it is a dark star */
    for(let k=0;k<10;k++){ const a=k/10*2*PI+.2, L=k%2?.05:.078; bx('paint',.006,L,.006,Math.cos(a)*L/2,CY+Math.sin(a)*L/2,0,0x141416,{rz:a-PI/2}); }
    sp('paint',.01,0,CY,0,0x141416,{seg:8,seg2:6});
    /* glass on both sides */
    for(const x of [-.17,.17]) bx('glass',.008,.3,.25,x,CY,.0,0xe6f2ee);
    /* a heart drawn on the steel in white marker */
    { const hs=new THREE.Shape(), ho=new THREE.Path(), heart=(P,k)=>{ P.moveTo(0,-.03*k); P.bezierCurveTo(-.048*k,0,-.034*k,.034*k,0,.016*k); P.bezierCurveTo(.034*k,.034*k,.048*k,0,0,-.03*k); };
      heart(hs,1); heart(ho,.78); hs.holes.push(ho); const g=new THREE.ShapeGeometry(hs,10), P=g.attributes.position, N=g.attributes.normal, R=.1318, a0=1.15;
      for(let i=0;i<P.count;i++){ const a=a0+P.getX(i)/R, z=-P.getY(i); P.setXYZ(i,Math.cos(a)*R,CY+Math.sin(a)*R,z); N.setXYZ(i,Math.cos(a),Math.sin(a),0); }
      put('paper',g,0,0,0,0xf0f0ee); }
  pop();
  tb('paint',[[-.2,T+.1,.12],[-.1,T+.42,.02],[.04,T+.4,-.14],[.1,T+.33,-.2]],.004,0x2a4f9a);
  tb('paint',[[-.17,T+.02,.17],[0,T+.012,.22],[.14,T+.012,.1]],.003,0x111111);
  /* gauge, needle near 150 */
  push(.66,T,-.2,-.25); cy('metal',.012,.012,.07,0,.035,0,0x8a8f98); cy('paint',.06,.06,.035,0,.115,0,0x18191b,{rx:PI/2,seg:24}); qd('print',.108,.108,UA.gauge,0,.115,.0185); pop();
  /* rotary vane pump on a drip tray, oil under it */
  tb('clear',[[cx+.012,T+CY+.17,cz+.017],[cx+.04,T+.52,cz+.02],[cx+.3,T+.5,cz],[.78,T+.12,-.06],[1.02,T-.15,-.02],[1.22,.24,.08]],.009,0xe8f2f4,{seg:40,rs:8});   /* clear vacuum hose to the pump */
  bx('metal',.52,.012,.38,1.32,.006,.1,0x7b8088); bx('metal',.52,.03,.012,1.32,.02,.29,0x7b8088); bx('metal',.52,.03,.012,1.32,.02,-.09,0x7b8088); bx('metal',.012,.03,.38,1.06,.02,.1,0x7b8088); bx('metal',.012,.03,.38,1.58,.02,.1,0x7b8088);
  cy('gloss',.1,.1,.002,1.43,.0135,.2,0x0b0907,{sz:.6}); cy('gloss',.05,.05,.002,1.22,.0135,.02,0x0b0907);
  cy('paint',.085,.085,.24,1.2,.115,.1,0x2f6fb8,{rz:PI/2,seg:20}); bx('paint',.15,.16,.14,1.42,.1,.1,0xd8dbe0);   /* the blue vacuum pump */ cy('gloss',.02,.02,.01,1.42,.09,.172,0xb9822a,{rx:PI/2}); cy('metal',.018,.018,.07,1.45,.215,.1,0x8a8f98); tr('metal',.05,.008,1.3,.21,.1,0x33363c,{arc:PI});
  stool(-.25,.86); stool(.52,.92);
  /* two pairs of goggles, two pairs of gloves */
  for(const [gx,gz,r] of [[-.1,.3,.3],[.52,.31,-.4]]){ push(gx,T,gz,r); for(const s of [-1,1]){ cy('clear',.022,.022,.016,s*.027,.024,0,0xdfe8ff,{rx:PI/2}); tr('paint',.023,.004,s*.027,.024,.008,0x1c1c1e); } tr('fabric',.07,.006,0,.022,-.055,0x1c1c1e,{rx:PI/2,sy:.8}); pop(); }
  for(const [gx,gz,r] of [[.07,.31,.2],[.76,.3,-.5]]){ push(gx,T,gz,r); for(const s of [0,1]){ sp('fabric',1,s*.06,.016+s*.012,s*.02,0xb08a55,{sx:.045,sy:.016,sz:.085,ry:s*.5}); sp('fabric',1,s*.06-.045,.016+s*.012,s*.02-.02,0xb08a55,{sx:.018,sy:.013,sz:.035,ry:.6}); } pop(); }
  /* a small elephant by the chamber */
  push(.5,T,.02,-.6); const ec=0x8d93a0; sp('gloss',1,0,.04,0,ec,{sx:.036,sy:.028,sz:.024}); sp('gloss',.02,.04,.052,0,ec); tb('gloss',[[.055,.052,0],[.07,.035,0],[.068,.012,0]],.006,ec,{seg:6}); sp('gloss',1,.036,.056,.02,ec,{sx:.012,sy:.018,sz:.005}); sp('gloss',1,.036,.056,-.02,ec,{sx:.012,sy:.018,sz:.005});
    for(const [lx,lz] of [[-.02,.013],[.02,.013],[-.02,-.013],[.02,-.013]]) cy('gloss',.008,.008,.026,lx,.013,lz,ec); pop();
  anchor('fusor',-.38,T,.3,.25,-.24);
  reg('fusor',{cam:[1.2,1.22,1.45],look:[.3,.93,0],m:[cx,1.28,cz],box:[.15,.95,0,1.1,.9,2.2]});
}
const FUS=W(.25,.7625+.19,-.05);
pop();

/* WASYS */
let LEDW;
{
  /* the device itself, on a crate at the corner of the deck, its hose in a bucket: a clear container with an Arduino, a small pump and the chamber the sample is pumped into */
  push(-4.95,0,2.35,.95);
    bx('wood',.5,.34,.36,0,.17,0,tint(WD.pale)); bx('paint',.46,.008,.3,0,.344,0,0x9aa0a8); bx('clear',.46,.2,.3,0,.448,0,0xdfe8f0);
    for(const sx of [-1,1]) for(const sz of [-1,1]) bx('gloss',.007,.2,.007,sx*.23,.448,sz*.15,0xcfd8e0); for(const y of [.351,.547]){ for(const sz of [-1,1]) bx('gloss',.467,.007,.007,0,y,sz*.15,0xcfd8e0); for(const sx of [-1,1]) bx('gloss',.007,.007,.3,sx*.23,y,0,0xcfd8e0); }      /* thin edges: a clear box is seen by them */
    for(const [x,z] of [[-.23,-.15],[.23,-.15],[-.23,.15],[.23,.15]]) bx('paint',.008,.2,.008,x,.448,z,0xcfd6dc);
    /* Arduino */
    bx('paint',.11,.005,.08,-.14,.351,.03,0x0f6b75); bx('paint',.085,.01,.006,-.135,.359,.066,0x111214); bx('paint',.085,.01,.006,-.135,.359,-.006,0x111214);
    bx('metal',.02,.014,.018,-.188,.361,.048,0xc9c9c9); bx('paint',.016,.012,.016,-.188,.36,.008,0x15171a); bx('paint',.05,.006,.012,-.125,.357,.03,0x15171a);
    /* pump and its wires */
    bx('paint',.075,.008,.06,.02,.352,-.005,0x33363c); cy('paint',.03,.03,.035,.02,.386,.02,0x2f3338,{rx:PI/2}); cy('metal',.024,.024,.06,.02,.386,-.03,0x8a8f98,{rx:PI/2});
    tb('paint',[[-.095,.36,.0],[-.05,.395,-.03],[.0,.39,-.058]],.002,0xb3261e,{seg:6}); tb('paint',[[-.095,.36,.012],[-.045,.385,-.02],[.04,.39,-.058]],.002,0x111111,{seg:6});
    /* sample chamber, half full */
    cy('clear',.05,.05,.15,.15,.425,0,0xdfe8f0,{seg:24}); cy('water',.046,.046,.07,.15,.386,0,0x3a4a5e,{seg:20}); cy('paint',.052,.052,.012,.15,.506,0,0x2a4f9a,{seg:24});
    tb('gloss',[[.02,.386,.04],[.05,.45,.07],[.11,.53,.04],[.15,.512,0]],.004,0xe8e2d2);
    tb('gloss',[[.035,.4,.03],[.1,.47,.09],[.2,.42,.11],[.27,.36,.12],[.45,.4,.17],[.62,.32,.24],[.674,.1,.255]],.004,0xe8e2d2);
    push(.674,0,.255); cy('metal',.13,.1,.24,0,.12,0,0x8d9298,{seg:24,open:true}); cy('metal',.1,.1,.006,0,.004,0,0x8d9298,{seg:24}); cy('water',.118,.118,.004,0,.16,0,0x3a4a5e,{seg:24}); tr('metal',.13,.005,0,.24,0,0xaab0b6,{rx:PI/2,seg:24}); pop();
    LEDW=W(-.105,.357,.05); anchor('wasys',0,.06,.185,0,0,.16);
  pop();
  /* cooler bag of sample tubes; the tag on the lid still has a blank */
  push(-5.45,0,2.95,.95);
    bx('fabric',.42,.26,.28,0,.13,0,0x3d566e); bx('paint',.38,.01,.24,0,.262,0,0x14171b);
    push(0,.26,-.14,0,-1.15); bx('fabric',.42,.04,.28,0,.02,-.14,0x3d566e); qd('print',.2,.1,UA.tag,.02,.0415,-.14,{rx:-PI/2}); pop();
    for(let i=0;i<10;i++){ const x=-.14+(i%5)*.07, z=-.035+Math.floor(i/5)*.07; cy('clear',.011,.011,.09,x,.275,z,0xdfe8f0); cy('paint',.0125,.0125,.016,x,.328,z,0x2a4f9a); cy('paper',.0116,.0116,.03,x,.29,z,0xf2efe6,{open:true}); }
    tb('fabric',[[-.21,.2,0],[-.3,.36,0],[0,.5,.05],[.3,.36,0],[.21,.2,0]],.012,0x23292f);
  pop();
  reg('wasys',{cam:[-3.45,1.4,3.45],look:[-4.85,.4,2.35],m:[-4.95,1.05,2.35],box:[-4.95,.4,2.45,1.7,1,1.5]});
}
await flush('fusor',true); await pause('workshop',.48);
/* 3: the salvage shelf */
push(-4.3,0,-3.25);
{ for(const [x,z] of [[-.87,-.2],[.87,-.2],[-.87,.2],[.87,.2]]) bx('metal',.035,1.95,.035,x,.975,z,0x4a4d52);
  for(const y of [.12,.72,1.28,1.82]) bx('wood',1.76,.03,.45,0,y,0,tint(WD.pale));
  /* jet engine, as in the photo: a silver can with a propane valve, riding on a blue toy car */
  push(0,.735,.02);
    const TB=0x49b3d6; bx('paint',.3,.02,.13,0,.05,0,TB); bx('paint',.12,.03,.1,.02,.075,0,TB); bx('paint',.04,.025,.13,-.13,.07,0,TB);
    for(const [x,z] of [[-.1,-.075],[.1,-.075],[-.1,.075],[.1,.075]]){ cy('paint',.042,.042,.035,x,.042,z,0x18181a,{rx:PI/2,seg:18}); cy('paint',.026,.026,.037,x,.042,z,0xc7262e,{rx:PI/2,seg:14}); }
    for(const x of [-.06,.06]) cy('metal',.006,.006,.06,x,.115,0,0xb0b3b8,{seg:8});
    cy('metal',.048,.048,.2,0,.17,0,0xc8ccd2,{rz:PI/2,seg:28}); for(const x of [-.07,.06]) cy('metal',.05,.05,.012,x,.17,0,0x9a9ea4,{rz:PI/2,seg:28});
    cy('metal',.048,.034,.04,.12,.17,0,0x7b7f86,{rz:PI/2,seg:24,open:true}); cy('paint',.034,.034,.002,.139,.17,0,0x0c0c0e,{rz:PI/2,seg:20});
    cy('paint',.03,.03,.002,-.101,.17,0,0x2a2c30,{rz:PI/2,seg:20});
    cy('metal',.012,.012,.03,-.07,.225,0,0xb8923a,{seg:10}); cy('paint',.018,.018,.02,-.07,.247,0,0xf2c418,{seg:14});
    tb('paint',[[-.13,.06,.05],[-.17,.08,.08],[-.19,.03,.09]],.003,0xb3261e,{seg:5}); tb('paint',[[-.13,.06,.06],[-.18,.07,.1],[-.2,.02,.1]],.003,0x111111,{seg:5});
    push(-.3,0,.02,.3); bx('paint',.08,.04,.06,0,.02,0,0x1b1b1d); bx('paint',.06,.012,.045,0,.046,0,0xf2c418); pop();   /* the drill battery */
  pop();
  /* a small drone frame with an ESP32 board */
  push(.3,1.295,.04,.6); bx('paint',.3,.012,.025,0,.03,0,0x1b1b1d,{ry:PI/4}); bx('paint',.3,.012,.025,0,.03,0,0x1b1b1d,{ry:-PI/4}); for(const [a,b] of [[1,1],[1,-1],[-1,1],[-1,-1]]){ cy('metal',.014,.014,.022,a*.106,.045,b*.106,0x8a8f98); cy('clear',.055,.055,.002,a*.106,.058,b*.106,0xdfe8ff); cy('paint',.004,.004,.03,a*.106,.015,b*.106,0x1b1b1d); }
    bx('paint',.05,.008,.028,0,.042,0,0x6b3fa8); bx('metal',.016,.004,.014,-.012,.048,0,0xc9c9c9); bx('paint',.03,.004,.03,-.03,.05,.035,0x2f6db5); bx('paint',.018,.004,.018,-.03,.054,.035,0xc9b78a); sp('ember',.003,.02,.05,-.01,0xff3b30,{seg:6,seg2:4}); bx('paint',.045,.014,.024,0,.017,0,0x2f4a66); tb('paint',[[.02,.04,0],[.05,.05,.02],[.09,.046,.09]],.0015,0xb3261e,{seg:5}); pop();
  bx('paint',.3,.18,.16,-.45,1.385,0,0x4d4a3f); cy('paint',.05,.05,.004,-.5,1.39,.082,0x1b1b1d,{rx:PI/2}); bx('paint',.1,.03,.004,-.38,1.42,.082,0xc9c2ad);
  tr('paint',.09,.02,-.1,1.31,.03,0x1b1b1d,{rx:PI/2}); cy('clear',.04,.04,.1,.62,1.345,-.05,0xdfe8ff); cy('metal',.036,.036,.04,.62,1.315,-.05,0x7b7f86);
  tr('paint',.07,.016,-.3,1.851,0,0x23292f,{rx:PI/2}); cy('metal',.03,.03,.05,-.3,1.86,0,0x8a8f98);   /* top shelf: a coil of cable, a spare motor */
  bx('wood',.36,.2,.3,.45,1.935,0,tint(WD.pale)); bx('paint',.22,.12,.2,.05,1.895,-.05,0x5d6b4a);
  cy('metal',.07,.07,.1,.6,.785,0,0x6b6f76,{rz:PI/2}); cy('metal',.03,.03,.14,.6,.785,0,0x8a8f98,{rz:PI/2}); bx('paint',.15,.085,.14,.36,.777,-.05,0x8d9096);
  /* open toolbox, half of the tools taken */
  push(-.28,.135,.02,.08); const tc=0x8a2f25; bx('paint',.48,.012,.22,0,.006,0,tc); bx('paint',.48,.15,.012,0,.075,.104,tc); bx('paint',.48,.15,.012,0,.075,-.104,tc); bx('paint',.012,.15,.22,-.234,.075,0,tc); bx('paint',.012,.15,.22,.234,.075,0,tc);
    push(0,.15,-.11,0,-1.9); bx('paint',.48,.012,.22,0,0,.11,tc); pop();
    bx('paint',.45,.01,.19,0,.12,0,0x1a1b1e); for(let i=0;i<6;i++) bx('paint',.055,.004,.15,-.185+i*.074,.126,0,0x3a3c42);
    cy('metal',.008,.008,.15,-.185,.134,0,0xb0b3b8,{rx:PI/2}); bx('metal',.025,.01,.03,-.185,.134,.07,0xb0b3b8); cy('paint',.011,.011,.07,.037,.136,-.03,0xd79a1e,{rx:PI/2}); cy('metal',.003,.003,.08,.037,.136,.04,0xb0b3b8,{rx:PI/2});
  pop();
  bx('wood',.4,.24,.3,.5,.255,0,tint(WD.dark)); tr('paint',.1,.022,.5,.4,.02,0x23292f,{rx:PI/2});
  anchor('jet',.55,.735,.12,-.15,-.2,.13);
  reg('jet',{cam:[.55,1.25,1.95],look:[0,.84,0],m:[0,1.02,.2],box:[0,.86,0,.8,.3,.5]});
  anchor('drone',.02,1.295,.15,-.1,-.2,.11); anchor('toolbox',.1,.135,.17,.1,-.2,.12);
  reg('drone',{cam:[.72,1.55,.78],look:[.3,1.34,.04],m:[.3,1.5,.1],box:[.3,1.36,.04,.42,.2,.42]});
  reg('toolbox',{cam:[.45,1.1,1.7],look:[-.28,.28,0],m:[-.28,.5,.2],box:[-.28,.3,0,.62,.4,.5]});
}
pop();

await flush('shelf',true); await pause('workshop',.52);
/* 4: blackboard, past papers, the carpenter's bench */
push(1.3,0,-3.2);
{ bx('board',2.4,1.2,.02,0,1.5,0,0xffffff); bx('wood',2.5,.05,.04,0,2.125,0,WD.pale); bx('wood',2.5,.05,.04,0,.875,0,WD.pale); vb(.05,1.3,.04,-1.225,1.5,0,WD.pale); vb(.05,1.3,.04,1.225,1.5,0,WD.pale);
  for(const s of [-1,1]){ vb(.06,2.15,.05,s*1.1,1.075,-.04,WD.dark); bx('wood',.6,.05,.06,s*1.1,.025,-.02,WD.dark,{ry:PI/2}); }
  bx('wood',2.3,.02,.07,0,.86,.05,WD.pale); for(const [x,l] of [[-.5,.07],[-.38,.04],[.6,.08]]) cy('paper',.006,.006,l,x,.877,.05,0xf4f4f0,{rz:PI/2,ry:rr(-.3,.3)}); bx('fabric',.12,.03,.05,.2,.885,.05,0x2a2a2e); bx('wood',.12,.012,.05,.2,.905,.05,WD.pale);
  push(1.75,0,.25); bx('wood',.62,.03,.5,0,.7,0,WD.pale); for(const [x,z] of [[-.27,-.21],[.27,-.21],[-.27,.21],[.27,.21]]) vb(.04,.69,.04,x,.345,z,WD.dark);
    bx('paper',.21,.07,.297,-.08,.75,0,0xefece2,{ry:.1}); sheet(UA.past,-.08,.786,0,.1); sheet(UA.past,.18,.717,.06,-.35); cy('paint',.005,.005,.14,.2,.724,-.12,0xb3261e,{rz:PI/2,ry:.7}); pop();
  anchor('alevels',1.98,.717,.4,-.3,-.24);
  reg('alevels',{cam:[.1,1.6,3.9],look:[-.12,1.3,0],m:[0,2.3,.05],box:[.3,1.3,.1,3.6,1.7,.7]});
}
pop();
push(4.75,0,-3.05);
{ const bc=0xa58560; bx('wood',1.5,.09,.55,0,.84,0,bc); for(const [x,z] of [[-.62,-.2],[.62,-.2],[-.62,.2],[.62,.2]]) vb(.09,.8,.09,x,.4,z,tint(bc)); bx('wood',1.24,.08,.04,0,.25,-.2,bc); bx('wood',1.24,.08,.04,0,.25,.2,bc); bx('wood',1.4,.12,.03,0,.74,.262,bc);
  bx('wood',.2,.14,.06,-.55,.8,.33,tint(bc)); cy('metal',.012,.012,.2,-.55,.78,.4,0x55595f,{rx:PI/2}); cy('wood',.01,.01,.18,-.55,.78,.5,WD.dark);
  push(.1,.885,.02,.3); bx('wood',.24,.055,.06,0,.0275,0,0x8a5a34); bx('metal',.004,.075,.045,.02,.062,0,0x9a9da4,{rz:-.7}); bx('wood',.03,.07,.03,-.08,.085,0,0x7a4a2a,{rz:.2}); bx('wood',.035,.035,.03,.08,.07,0,0x7a4a2a); pop();
  for(let i=0;i<16;i++){ const on=i<9; tr('wood',rr(.012,.022),.0035,on?rr(-.3,.5):rr(-.5,.8),on?.893:.012,on?rr(-.18,.2):rr(.35,.75),tint(0xe2c9a0),{arc:rr(3.5,5.6),rx:PI/2+rr(-.5,.5),ry:rr(0,6),sy:rr(.6,1),seg:12}); }
  tr('metal',.012,.003,.3,.74,.28,0x7b7f86,{arc:PI,rz:PI}); cy('paint',.004,.004,.16,.3,.75,.283,0xc8a23a,{rz:1.25});
  bx('paper',.148,.004,.105,-.4,.887,.06,0xf3f0e6,{ry:.2}); bx('paper',.148,.002,.1,-.4,.892,.058,0xf7f4ea,{ry:.2,rx:.05});
  bx('wood',.09,.07,.14,.5,.92,-.12,0x8a5a34); cy('wood',.014,.014,.26,.5,.92,.06,0x9a7650,{rx:PI/2}); bx('metal',.2,.003,.03,-.1,.887,-.18,0x9a9da4); bx('wood',.03,.012,.12,-.19,.891,-.13,0x7a4a2a);
  cy('wood',.011,.011,.1,.12,.895,.19,0x7a4a2a,{rz:PI/2}); bx('metal',.11,.003,.016,.22,.895,.19,0xb0b3b8);
  anchor('carpenter',-.62,.885,-.14,.3,-.2);
  reg('carpenter',{cam:[-.95,1.65,1.95],look:[0,.88,0],m:[0,1.0,0],box:[0,.6,0,1.7,1.3,.9]});
}
pop();

await flush('study',true); await pause('workshop',.57);
/* the workshop is built; the first frame goes out as soon as the shaders are ready, and the far zones keep being built meanwhile */
/* ---------------- spring: cherry trees, grass, tulips, fallen petals ----------------
   All of it is drawn with the INST shader that is already there, one draw call for each kind, so it adds nothing to compile. */
const FALL=[];      /* where petals come down from */
withSeed(20270401,()=>{
  /* a picture with four different sprays of blossom */
  const [bc,bg]=cv(512,512); bg.lineCap='round';
  const flower=(x,y,r,h,l)=>{ const a0=rr(0,6.3), sq=rr(.6,1); bg.save(); bg.translate(x,y); bg.rotate(rr(0,6.3)); bg.scale(1,sq);
    for(let k=0;k<5;k++){ const a=a0+k*2*PI/5; bg.fillStyle=`hsl(${h+rr(-4,4)},${rr(68,88)}%,${l+rr(-4,4)}%)`; bg.beginPath(); bg.ellipse(Math.cos(a)*r*.55,Math.sin(a)*r*.55,r*.52,r*.4,a,0,2*PI); bg.fill(); }
    bg.fillStyle=`hsl(${h-6},75%,${l-24}%)`; bg.beginPath(); bg.arc(0,0,r*.2,0,2*PI); bg.fill(); bg.restore(); };
  for(let q=0;q<4;q++){ const ox=(q%2)*256+128, oy=(q>>1)*256+128, base=[80,85,76,88][q];
    bg.strokeStyle='#5a3a34'; for(let i=0;i<6;i++){ const a=rr(0,6.3), r=rr(50,96); bg.lineWidth=rr(2,4); bg.beginPath(); bg.moveTo(ox,oy); bg.quadraticCurveTo(ox+Math.cos(a+.4)*r*.5,oy+Math.sin(a+.4)*r*.5,ox+Math.cos(a)*r,oy+Math.sin(a)*r); bg.stroke(); }
    for(let i=0;i<150;i++){ const a=rr(0,6.3), r=Math.sqrt(rng())*104*(.8+.2*Math.sin(a*3+q*2)), k=i/150; flower(ox+Math.cos(a)*r,oy+Math.sin(a)*r,rr(9,15),rr(338,347),base-14+k*16); }
    for(let i=0;i<7;i++){ const a=rr(0,6.3), r=rr(60,108); bg.fillStyle=`hsl(${rr(18,60)},45%,${rr(38,50)}%)`; bg.beginPath(); bg.ellipse(ox+Math.cos(a)*r,oy+Math.sin(a)*r,8,3.4,a,0,2*PI); bg.fill(); } }
  const blossomT=cutTex(bc,240,176,196);

  /* one tree: tapered branches and a list of points where the blossom sits */
  const bark=[], tips=[];
  const limb=(p,d,len,r,depth)=>{ let a=p.clone(), dir=d.clone(); const n=depth===0?3:2;
    for(let i=0;i<n;i++){ const b=a.clone().addScaledVector(dir,len/n), r0=r*(1-.35*i/n), r1=r*(1-.35*(i+1)/n), g=new THREE.CylinderGeometry(r1,r0,len/n*1.06,depth<2?8:5,1,true);
      g.applyMatrix4(new THREE.Matrix4().compose(a.clone().lerp(b,.5),new THREE.Quaternion().setFromUnitVectors(new V3(0,1,0),dir),new V3(1,1,1))); bark.push(g);
      if(depth>=2) tips.push([b.clone(),depth]); a=b; dir.add(new V3(rr(-.22,.22),depth<2?rr(0,.12):rr(-.1,.1),rr(-.22,.22))).normalize(); }
    if(depth===4) return;
    const kids=depth===0?4:depth===1?3:2, a0=rr(0,6.3);
    for(let k=0;k<kids;k++){ const an=a0+k*2*PI/kids+rr(-.35,.35), side=new V3(Math.cos(an),0,Math.sin(an)), sp=depth===0?.95:.75, nd=dir.clone().multiplyScalar(depth===0?.75:.8).addScaledVector(side,sp).add(new V3(0,depth<2?.1:-.03,0)).normalize();
      limb(a,nd,len*(depth===0?.98:rr(.62,.78)),r*(depth===0?.62:depth===1?.55:.45),depth+1); } };
  limb(new V3(0,-.15,0),new V3(.1,1,.05).normalize(),1.75,.2,0);
  { const g=new THREE.CylinderGeometry(.19,.34,.4,9,1,true); g.translate(0,.05,0); bark.push(g); }
  const barkG=mergeGeometries(bark.map(g=>{ const u=g.attributes.uv; for(let i=0;i<u.count;i++) u.setXY(i,u.getY(i)*.6,u.getX(i)*.5); return g; }));

  /* the crown: small cards turned every way; their light comes from the shape of the whole crown, so it looks soft */
  const P=[],N=[],U=[],I=[], mid=new V3(0,2.6,0); tips.forEach(t=>mid.add(t[0])); mid.set(mid.x/(tips.length+1),2.7,mid.z/(tips.length+1));
  const qq=new THREE.Quaternion(), ee=new THREE.Euler(), v=new V3(), nn=new V3(), jt=new V3(); let top=0; tips.forEach(t=>{ top=Math.max(top,t[0].y); });
  for(const [c,dep] of tips){ const m=dep===4?4:3; for(let k=0;k<m;k++){ const size=rr(.5,.86), o=P.length/3, q=Math.floor(rng()*4); jt.set(rr(-.42,.42),rr(-.26,.34),rr(-.42,.42)).add(c); qq.setFromEuler(ee.set(rr(0,6.3),rr(0,6.3),rr(0,6.3)));
      for(let w=0;w<4;w++){ const cx=w===1||w===2?1:0, cy=w>1?1:0; v.set((cx-.5)*size,(cy-.5)*size,0).applyQuaternion(qq).add(jt); nn.copy(v).sub(mid); nn.y=nn.y*1.3+.5; nn.normalize(); P.push(v.x,v.y,v.z); N.push(nn.x,nn.y,nn.z); U.push(((q%2)+cx)*.5,((q>>1)+cy)*.5); }
      I.push(o,o+1,o+2,o,o+2,o+3,o,o+2,o+1,o,o+3,o+2); } }
  const crownG=new THREE.BufferGeometry(); crownG.setAttribute('position',new THREE.Float32BufferAttribute(P,3)); crownG.setAttribute('normal',new THREE.Float32BufferAttribute(N,3)); crownG.setAttribute('uv',new THREE.Float32BufferAttribute(U,2)); crownG.setIndex(I);

  const NS=SAKURA.length, trunk=new THREE.InstancedMesh(barkG,INST({map:woodT,roughness:.95}),NS), crown=new THREE.InstancedMesh(crownG,INST({map:blossomT,roughness:1,emissive:0x4a1c28}),NS), c=new THREE.Color();
  const base=SAKURA.map(([x,z,s],i)=>{ const ry=i*2.4+.6; trunk.setColorAt(i,c.set(0x5c4038)); crown.setColorAt(i,c.setHSL(.945+(i%3)*.008,.75,.94-(i%2)*.04)); for(let k=0;k<(i<3?3:1);k++) FALL.push([x,z,s]); return [x,H(x,z),z,ry,s]; });
  const set=t=>{ base.forEach((b,i)=>{ const m=mat4(b[0],b[1],b[2],b[3],Math.sin(t*.7+i*1.9)*.005,Math.sin(t*.9+i*2.7)*.006,b[4],b[4],b[4]); trunk.setMatrixAt(i,m); crown.setMatrixAt(i,m); }); trunk.instanceMatrix.needsUpdate=crown.instanceMatrix.needsUpdate=true; };
  set(0); TICK.push(set); for(const m of [trunk,crown]){ m.castShadow=true; m.receiveShadow=m===trunk; m.frustumCulled=false; scene.add(m); } NOAO.push(crown);

  /* grass and tulips on one picture: two tufts, two kinds of flowers */
  const [gc,gg]=cv(512,512); gg.lineCap='round';
  const blade=(x,y0,h,b,w,col)=>{ gg.fillStyle=col; gg.beginPath(); gg.moveTo(x-w,y0); gg.quadraticCurveTo(x-w+b*.3,y0-h*.6,x+b,y0-h); gg.quadraticCurveTo(x+w+b*.3,y0-h*.55,x+w,y0); gg.fill(); };
  for(let q=0;q<4;q++){ const ox=(q%2)*256, oy=(q>>1)*256, tuft=q<2; gg.save(); gg.beginPath(); gg.rect(ox+2,oy,252,256); gg.clip();
    for(let i=0;i<(tuft?64:20);i++){ const x=ox+128+(rng()-.5)*(tuft?170:120), k=1-Math.abs(x-ox-128)/150; blade(x,oy+256,(tuft?rr(90,235):rr(60,130))*k,rr(-46,46),rr(3,6),`hsl(${rr(68,92)},${rr(42,58)}%,${rr(30,50)}%)`); }
    if(!tuft) for(let i=0;i<3;i++){ const x=ox+56+i*70+rr(-10,10), h=rr(120,180), b=rr(-14,14), X=x+b, Y=oy+256-h; gg.strokeStyle='#5d7f35'; gg.lineWidth=5; gg.beginPath(); gg.moveTo(x,oy+256); gg.quadraticCurveTo(x,Y+50,X,Y); gg.stroke();
      if(q===2){ gg.save(); gg.translate(X,Y); gg.scale(1.75,1.75); gg.translate(-X,-Y); for(const [dx,l] of [[-9,44],[9,48],[0,56]]){ gg.fillStyle=`hsl(${rr(2,12)},86%,${l}%)`; gg.beginPath(); gg.moveTo(X+dx*.2,Y+16); gg.bezierCurveTo(X+dx*2.4-8,Y+8,X+dx*1.8-6,Y-22,X+dx*1.3,Y-34); gg.bezierCurveTo(X+dx*1.8+6,Y-22,X+dx*2.4+8,Y+8,X+dx*.2,Y+16); gg.fill(); } gg.fillStyle='#f0b63a'; gg.beginPath(); gg.ellipse(X,Y+10,7,5,0,0,2*PI); gg.fill(); gg.restore(); }
      else { for(let k=0;k<9;k++){ const a=k*2*PI/9; gg.fillStyle='#fffaf0'; gg.beginPath(); gg.ellipse(X+Math.cos(a)*21,Y+Math.sin(a)*18,15,8,a,0,2*PI); gg.fill(); } gg.fillStyle='#f2bd3c'; gg.beginPath(); gg.arc(X,Y,11,0,2*PI); gg.fill(); } }
    gg.restore(); }
  const floraT=cutTex(gc,96,128,48);
  const cards=qs=>{ const P=[],N=[],U=[],I=[]; qs.forEach((q,k)=>{ const a=k*PI/qs.length+.3, cx=Math.cos(a)*.5, sz=Math.sin(a)*.5, b=P.length/3, u=(q%2)*.5, vv=q<2?.5:0; P.push(-cx,0,-sz,cx,0,sz,cx,1,sz,-cx,1,-sz); for(let i=0;i<4;i++) N.push(0,1,0); U.push(u,vv,u+.5,vv,u+.5,vv+.5,u,vv+.5); I.push(b,b+1,b+2,b,b+2,b+3,b,b+2,b+1,b,b+3,b+2); });
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(P,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3)); g.setAttribute('uv',new THREE.Float32BufferAttribute(U,2)); g.setIndex(I); return g; };
  const floraM=INST({map:floraT,alphaTest:.4,roughness:1}), walkPts=[]; for(const k in PATHS) sample(PATHS[k],.6).forEach(p=>walkPts.push(p));
  const free=(x,z,gap)=>{ if(Math.abs(x)<6.5&&Math.abs(z)<4.25) return false; if(season(x,z)<.8) return false; if(Math.hypot(x-ZONE.yurt[0],z-ZONE.yurt[1])<3.5||Math.hypot(x+13.2,z-.6)<2.6) return false; if(Math.hypot(x-ZONE.circle[0],z-ZONE.circle[1])<3.6) return false; for(const p of walkPts) if(Math.abs(p.x-x)<gap&&Math.abs(p.z-z)<gap) return false; return true; };
  const sow=(geo,n,place,look)=>{ const im=new THREE.InstancedMesh(geo,floraM,n); let k=0, guard=0; while(k<n&&guard++<n*6){ const [x,z]=place(); if(!free(x,z,.75)) continue; const [w,h]=look(c,x,z); im.setMatrixAt(k,mat4(x,H(x,z)-.03,z,rr(0,PI),0,0,w,h,w)); im.setColorAt(k++,c); }
    im.userData.full=k; im.count=k; im.receiveShadow=true; im.frustumCulled=false; scene.add(im); NOAO.push(im); return im; };
  /* the grass is counted apart: a phone has less of it, but every flower stands in the same place everywhere */
  const flowerSeed=_seed; GRASS=sow(cards([0,1]),TIERS[MOBILE?'med':'high'].grass,()=>{ const a=rr(0,6.3), r=4+Math.pow(rng(),.9)*32; return [Math.cos(a)*r-2,Math.sin(a)*r+4]; },(c,x,z)=>{ const h=rr(.12,.34)*(.6+fbm(x*.15,z*.15,2)); c.setHSL(rr(.14,.2),rr(.25,.5),rr(.66,.9)); return [h*rr(1.2,2.2),h]; });
  GRASS.count=Math.min(GRASS.userData.full,TIERS[tier].grass);
  _seed=flowerSeed+77;
  /* daisies and tulips by turns; the first beds are placed by hand, near the workshop and the path */
  const beds=[[2.6,10.5,1.7],[6.2,7.8,1.5],[-6.2,10.2,1.5],[-13,6.8,2.1],[.6,15.5,1.8],[-4,13.6,1.3],[-13.8,1.8,1.4],[4.6,13.4,1.3]]; while(beds.length<22){ const a=rr(0,6.3), r=rr(8,27), x=Math.cos(a)*r-2, z=Math.sin(a)*r+4; if(free(x,z,1.2)) beds.push([x,z,rr(.8,2.2)]); }
  for(const q of [2,3]) sow(cards([q,q]),q===2?300:170,()=>{ const b=beds[(Math.floor(rng()*11)*2+q)%22], a=rr(0,6.3), r=Math.sqrt(rng())*b[2]; return [b[0]+Math.cos(a)*r,b[1]+Math.sin(a)*r]; },c=>{ const h=rr(.24,.4); c.setHSL(.1,.2,rr(.92,1)); return [h,h]; });
  /* flat stones along the trails, up to where the snow begins */
  const keepM=M4; M4=new THREE.Matrix4();
  for(const k in PATHS) sample(PATHS[k],.78).forEach((p,i)=>{ if(season(p.x,p.z)<.7||(Math.abs(p.x)<6.4&&Math.abs(p.z)<4.4)||Math.hypot(p.x-ZONE.yurt[0],p.z-ZONE.yurt[1])<3.6) return; const s=(i%2?1:-1)*.16, x=p.x+rr(-.06,.06)+s, z=p.z+rr(-.05,.05)+s*.4, n=gnormal(x,z);
    cy('paint',.27,.3,.07,x,H(x,z)+.006,z,tint(0x8d857a,.16),{seg:7,sx:rr(.8,1.15),sz:rr(.65,.95),rx:n.z,rz:-n.x}); });
  M4=keepM;
});
await flush('spring',false);

const firstP=firstFrame();
await pause('corner',.6);
/* 5: the psychology corner */
push(2.9,0,1.7);
{ cy('wood',.6,.6,.04,0,.74,0,WD.table,{seg:36,uv:[1,1]}); cy('wood',.05,.06,.7,0,.37,0,WD.dark); cy('wood',.3,.32,.03,0,.015,0,WD.dark,{seg:24});
  const T=.76, ch=[[.69,.69,{k:.82,bear:true}],[-.7,.72,{}],[-.72,-.68,{}],[.7,-.66,{jacket:0x4a5d4a}]];
  for(const c of ch) chair(c[0]*1.05,c[1]*1.05,Math.atan2(-c[0],-c[1]),c[2]);
  /* a candle in a glass and a box of tissues */
  cy('clear',.035,.03,.07,0,T+.035,.02,0xdfe8f0,{seg:20}); cy('paper',.027,.025,.035,0,T+.02,.02,0xefe6d2,{seg:16}); sp('ember',1,0,T+.05,.02,0xffc070,{sx:.006,sy:.014,sz:.006}); GLOWS.push([W(0,T+.052,.02),.22,0xffb070]);
  bx('paint',.2,.07,.11,-.27,T+.035,.22,0x8fa6b4,{ry:.5}); sp('paper',1,-.27,T+.085,.22,0xf6f3ea,{sx:.035,sy:.03,sz:.02,ry:.5});
  mug(.33,T,.27,0xd9d2c4); mug(-.38,T,.02,0x9aa7b4); mug(.2,T,-.36,0x7a2f2a); mug(-.12,T,-.44,0xc9a25a);
  sp('gloss',1,.38,T+.07,.0,0x56707c,{sx:.085,sy:.07,sz:.085}); cy('gloss',.03,.035,.02,.38,T+.14,.0,0x56707c); tb('gloss',[[.45,T+.07,.0],[.51,T+.09,.01],[.53,T+.13,.015]],.012,0x56707c,{seg:6}); tr('gloss',.045,.008,.29,T+.08,-.01,0x56707c,{arc:PI,rz:PI/2}); STEAM.push(W(.53,T+.15,.015));
  sheet(UA.hwC,.36,T+.002,.42,-.75,.148,.21); cy('paint',.004,.004,.15,.47,T+.008,.35,0x3a3a3a,{rz:PI/2,ry:.9});
  sheet(UA.hwB,-.05,T+.002,-.4,.2,.148,.21); bx('paint',.15,.012,.21,-.3,T+.006,-.25,0x3a3228,{ry:-.4}); sheet(UA.hwA,-.3,T+.0125,-.25,-.4,.146,.205); cy('paint',.004,.004,.14,-.2,T+.018,-.2,0x27408a,{rz:PI/2,ry:.8});
  book(.02,T,-.5,2.5,0x3c4c5c); book(.04,T+.03,-.49,2.7,0x6a4a2f);
  anchor('psych',.22,T,-.4,.15,-.22,.13);
  reg('psych',{cam:[.12,1.9,2.2],look:[0,.8,0],m:[0,1.25,0],box:[0,.85,0,1.25,.4,1.25]});
  anchor('blanket',.08,T,.44,.3,-.22,.11);
  reg('blanket',{cam:[1.8,1.25,1.72],look:[.76,.64,.76],m:[.86,1.0,.86],box:[.84,.6,.84,.55,.75,.55]});
}
pop();

await flush('corner',true); await pause('corner',.64);
/* stove, firewood */
push(5.15,0,2.8);
{ cy('metal',.27,.27,.62,0,.47,0,0x1b1b1e,{seg:24}); cy('metal',.29,.29,.03,0,.795,0,0x222226,{seg:24}); cy('metal',.28,.28,.03,0,.175,0,0x222226,{seg:24});
  for(let i=0;i<3;i++){ const a=i*2.094+.5; cy('metal',.02,.02,.17,Math.cos(a)*.2,.085,Math.sin(a)*.2,0x1b1b1e); }
  push(0,.42,0,-2.75); bx('metal',.2,.18,.02,0,0,.265,0x26262a); for(const y of [-.045,0,.045]) bx('ember',.15,.022,.006,0,y,.277,0xffa648); cy('metal',.008,.008,.06,.08,0,.29,0x8a8f98); GLOWS.push([W(0,0,.3),.9,0xff8a3a]); pop();
  cy('metal',.07,.07,3.0,0,2.3,-.08,0x26262a,{seg:14}); lt('metal',[[.07,0],[.13,.03],[0,.12]],0,3.8,-.08,0x26262a);
  sp('metal',1,.05,.885,.06,0x8a8f98,{sx:.09,sy:.075,sz:.09}); tb('metal',[[.12,.88,.06],[.17,.9,.06],[.19,.94,.06]],.009,0x8a8f98,{seg:5}); tr('metal',.055,.005,.05,.95,.06,0x33363c,{arc:PI}); STEAM.push(W(.19,.96,.06));
  for(let r=0;r<3;r++) for(let i=0;i<4-r;i++) cy('wood',.055,.055,.4,.42+r*.03,.065+r*.1,.42-i*.115-r*.057,tint(0x9a7b55,.15),{rx:PI/2,ry:.4,seg:10});
}
const STOVE=W(-.15,.5,-.45), SMOKE=W(0,3.95,-.08);
pop();

/* 10: armchair, books, two manuscripts */
push(5.0,0,1.0,-PI/2);
{ const fc=0x5b4a3c; bx('fabric',.78,.3,.74,0,.23,0,fc); sp('fabric',1,0,.42,.05,0x6a5646,{sx:.3,sy:.08,sz:.3}); bx('fabric',.78,.64,.18,0,.66,-.3,fc,{rx:-.08}); for(const s of [-1,1]){ bx('fabric',.14,.3,.7,s*.34,.5,.0,fc); cy('fabric',.075,.075,.7,s*.34,.65,0,fc,{rx:PI/2}); }
  for(const [x,z] of [[-.33,-.3],[.33,-.3],[-.33,.3],[.33,.3]]) cy('wood',.025,.02,.08,x,.04,z,WD.dark);
  const pc=0x9a9282; bx('fabric',.6,.5,.03,.06,.78,-.2,pc,{rx:-.08}); cy('fabric',.035,.035,.6,.06,1.01,-.3,pc,{rz:PI/2}); bx('fabric',.6,.4,.03,.06,.82,-.42,pc,{rx:-.06}); for(const y of [.62,.78,.92]) bx('fabric',.602,.03,.032,.06,y,-.2+ (y-.78)*.08,0x5a5348,{rx:-.08});
  [0x5d2727,0x27384f,0x33342f,0x55431f].forEach((c,i)=>book(-.34,.725+i*.031,.08,rr(-.12,.12),c,UA['sp'+i]));
  bx('paint',.15,.036,.21,.34,.743,.05,0x232325,{ry:.25}); bx('paper',.142,.03,.205,.343,.743,.05,0xe9e2d0,{ry:.25}); bx('fabric',.008,.038,.212,.39,.743,.04,0x7a2f2a,{ry:.25});
  /* a manuscript left open on the seat */
  bx('paper',.148,.018,.21,-.076,.505,.1,0xefece2,{ry:.1}); bx('paper',.148,.01,.21,.076,.5,.086,0xefece2,{ry:.1}); sheet(UA.hwA,-.076,.5145,.1,.1,.146,.208); sheet(UA.hwA,.076,.5055,.086,.1,.146,.208);
  /* crate with the other one; its last page is empty */
  push(-.78,0,.38,.15); for(let i=0;i<4;i++){ bx('wood',.46,.085,.02,0,.05+i*.1,.2,tint(WD.pale)); bx('wood',.46,.085,.02,0,.05+i*.1,-.2,tint(WD.pale)); bx('wood',.38,.085,.02,.22,.05+i*.1,0,tint(WD.pale),{ry:PI/2}); bx('wood',.38,.085,.02,-.22,.05+i*.1,0,tint(WD.pale),{ry:PI/2}); }
    bx('wood',.48,.02,.44,0,.405,0,WD.pale);
    bx('paper',.148,.03,.21,-.076,.43,0,0xefece2); bx('paper',.148,.004,.21,.076,.417,0,0xf6f3ea); sheet(UA.hwA,-.076,.4455,0,0,.146,.208);
    cy('paint',.0045,.0045,.14,.11,.424,.03,0x1c1c1e,{rz:PI/2,ry:.5}); pop();
  anchor('page',-.78,.415,.2,.3,-.2,.13);
  reg('page',{cam:[-1.4,1.42,1.5],look:[-.42,.52,.25],m:[-.78,.72,.38],box:[-.35,.6,.2,1.5,1.2,1.4]});
}
pop();

pop();
await flush('hearth',true); await pause('yurt',.68);

/* ---------------- C: the yurt ---------------- */
let HOLO=null;
{ const [yx,yz]=ZONE.yurt, y0=H(yx,yz); push(yx,y0,yz);
  const ts=PI/2+.19, tl=2*PI-.38, cylA=(r,h)=>new THREE.CylinderGeometry(r,r,h,56,1,true,ts,tl);
  cy('felt',2.96,2.96,.05,0,.025,0,0x7b3b30,{seg:40}); cy('felt',1.7,1.7,.055,0,.03,0,0x9a7b4a,{seg:32}); cy('felt',1.0,1.0,.06,0,.033,0,0x6a2f2a,{seg:28});
  put('felt',cylA(3,1.7),0,.85,0,0xcfc6b6,{uv:[6,1]});
  { /* the lattice is a cut-out card like the spruces, so it shares their shader; it is seen from inside only */
    const g=cylA(2.94,1.62).toNonIndexed(), p=g.attributes.position, nn=g.attributes.normal, u=g.attributes.uv;
    for(let i=0;i<p.count;i+=3){ for(const a of [p,nn,u]){ const s=a.itemSize, t=a.array.slice((i+1)*s,(i+2)*s); a.array.copyWithin((i+1)*s,(i+2)*s,(i+3)*s); a.array.set(t,(i+2)*s); } }
    for(let i=0;i<nn.count;i++){ nn.setXYZ(i,-nn.getX(i),-nn.getY(i),-nn.getZ(i)); u.setXY(i,u.getX(i)*26,u.getY(i)*2.4); }
    g.applyMatrix4(mat4(0,.83,0).premultiply(M4));
    const im=new THREE.InstancedMesh(g,INST({map:latticeT,alphaTest:.5,roughness:.85}),1); im.setMatrixAt(0,new THREE.Matrix4()); im.setColorAt(0,new THREE.Color(1,1,1)); im.frustumCulled=false; scene.add(im); }
  put('fabric',cylA(3.02,.2),0,1.58,0,0x7a2f2a); put('fabric',cylA(3.015,.07),0,1.0,0,0x3a3f5a); put('fabric',cylA(3.015,.07),0,.45,0,0x3a3f5a);
  lt('felt',[[3.12,1.66],[2.5,2.2],[1.6,2.72],[.7,3.08]],0,0,0,0xd6cdbd,{seg:56,uv:[6,1]});
  tr('wood',.68,.05,0,3.1,0,0x7a2f2a,{rx:PI/2,seg:28}); for(const s of [-.14,.14]){ tb('wood',[[-.66,3.1,s],[0,3.3,s],[.66,3.1,s]],.018,0x7a2f2a,{seg:8}); tb('wood',[[s,3.1,-.66],[s,3.3,0],[s,3.1,.66]],.018,0x7a2f2a,{seg:8}); }
  cy('ember',.64,.64,.01,0,3.05,0,0xb5733a,{seg:24});
  for(let i=0;i<30;i++){ const a=i/30*2*PI, c=Math.cos(a), s=Math.sin(a); tb('wood',[[c*2.95,1.68,s*2.95],[c*1.9,2.5,s*1.9],[c*.68,3.07,s*.68]],.02,0x8c3a2c,{seg:4,rs:5}); }
  for(let i=0;i<8;i++){ const a=i/8*2*PI+.4, c=Math.cos(a), s=Math.sin(a); tb('fabric',[[c*3.14,1.62,s*3.14],[c*2.52,2.21,s*2.52],[c*1.62,2.74,s*1.62],[c*.74,3.1,s*.74]],.012,0x3d342b,{seg:6,rs:4}); }
  for(const s of [-1,1]) vb(.09,1.72,.1,3.0,.86,s*.55,0x7a3a26); bx('wood',.1,.1,1.2,3.0,1.74,0,0x7a3a26); bx('wood',.12,.05,1.1,3.0,.025,0,0x7a3a26);
  push(3.04,0,.52,-2.05); bx('wood',.035,1.55,.5,0,.84,-.25,0x7a3226); bx('wood',.04,.5,.3,0,1.15,-.25,0x8c4030); bx('wood',.04,.5,.3,0,.5,-.25,0x8c4030); pop();
  push(3.04,0,-.52,2.05); bx('wood',.035,1.55,.5,0,.84,.25,0x7a3226); bx('wood',.04,.5,.3,0,1.15,.25,0x8c4030); bx('wood',.04,.5,.3,0,.5,.25,0x8c4030); pop();
  cy('felt',.09,.09,1.15,3.08,1.86,0,0xcfc6b6,{rx:PI/2});
  /* low desks with tablets, cushions */
  const desks=[[-.7,-1.0,PI/2+.3,UE.pend],[.5,1.15,PI/2-.35,UE.ar],[-1.2,.75,PI/2-.1,null],[.75,-1.2,PI/2+.5,null]];
  for(const d of desks){ push(d[0],.05,d[1],d[2]); bx('wood',.75,.03,.42,0,.32,0,tint(WD.pale)); for(const [x,z] of [[-.33,-.17],[.33,-.17],[-.33,.17],[.33,.17]]) vb(.04,.31,.04,x,.155,z,WD.dark);
    if(d[3]){ push(0,.335,-.04,0,-.45); bx('paint',.25,.17,.008,0,.085,-.004,0x15161a); qd('screen',.236,.158,d[3],0,.085,.001); pop(); bx('wood',.1,.08,.02,0,.37,-.1,WD.dark,{rx:.5}); }
    else { bx('paint',.25,.008,.17,-.1,.339,.02,0x15161a,{ry:.3}); sheet(UA.hwC,.2,.337,.03,-.2,.148,.21); }
    cy('paint',.004,.004,.14,.26,.34,.12,0xd6b23a,{rz:PI/2,ry:rr(0,3)});
    for(const s of [-.2,.22]) sp('fabric',1,s,.05,.48,[0x7a2f2a,0x2f4a66,0xa8853a,0x4a5d4a][Math.floor(rr(0,4))],{sx:.2,sy:.06,sz:.2}); pop(); }
  bx('wood',1.3,.5,.5,-2.3,.3,0,0x6a2a22,{ry:PI/2}); for(let i=0;i<4;i++) bx('fabric',.48,.09,1.2,-2.3,.6+i*.09,0,[0x7a2f2a,0x2f4a66,0xa8853a,0x8a8577][i]);
  /* shoes left at the door: many small pairs, one adult pair */
  bx('fabric',.7,.02,2.4,3.75,.01,1.9,0x4a4036);
  const sc=[0x7a2f2a,0x2f4a66,0x3a3a3a,0xa8853a,0x4a5d4a,0x8a5a6a,0x2a2a2e,0x5a6a7a,0x7a5a3a];
  const shoeG=mergeGeometries([new THREE.BoxGeometry(.095,.02,.27).translate(0,.01,0),new THREE.SphereGeometry(.05,10,8).scale(.95,.9,2.3).translate(0,.055,-.015),new THREE.CylinderGeometry(.042,.046,.08,10).translate(0,.1,-.07)]);
  const shoe=(x,z,ry,s,c)=>put('paint',shoeG.clone(),x,.02,z,c,{ry,sx:s,sy:s,sz:s});
  for(let i=0;i<9;i++){ const z=.95+i*.22+rr(-.02,.02), x=3.72+rr(-.06,.06), r=PI/2+rr(-.2,.2), s=rr(.62,.74); for(const o of [-.045,.045]) shoe(x,z+o,r+rr(-.08,.08),s,sc[i]); }
  for(const o of [-.06,.06]) shoe(3.74,3.0+o,PI/2+rr(-.05,.05),1.05,0x3a2d22);
  shoeG.dispose();
  /* a hologram projector in the middle; the hologram itself is built with the things that move */
  cy('metal',.3,.34,.08,0,.04,0,0x2a2c31,{seg:32}); tr('metal',.3,.012,0,.08,0,0x55595f,{rx:PI/2,seg:32}); cy('ember',.24,.24,.006,0,.083,0,0x5fe0ff,{seg:32});
  HOLO=W(0,0,0);
  anchor('yurt',-2.72,1.15,-.95,PI/2,0,.34);
  reg('yurt',{cam:[2.4,1.42,-.05],look:[0,1.0,0],m:[3.1,2.45,0],box:[0,1.6,0,6.6,3.3,6.6]});
  pop(); }

await flush('yurt',false); await pause('circle',.74);
/* ---------------- D: the circle ---------------- */
{ const [cx,cz]=ZONE.circle; push(cx,H(cx,cz),cz);
  vb(.5,1.05,.4,0,.525,0,WD.dark); bx('wood',.58,.03,.48,0,1.075,.0,WD.pale,{rx:.2}); bx('wood',.58,.03,.03,0,1.04,.24,WD.pale);
  qd('print',.48,.6,UA.ksma,0,.64,.203);   /* our green club flag hangs on the podium */
  const bn=[[-1.9,-1.75,.12],[1.9,-1.75,-.12],[-1.9,1.75,-.12],[1.9,1.75,.12]];
  for(const b of bn){ push(b[0],0,b[1],b[2]); bx('wood',1.8,.05,.36,0,.44,0,tint(WD.pale)); for(const s of [-.7,.7]) bx('wood',.06,.42,.32,s,.21,0,WD.dark); pop(); }
  const T=.466;
  push(bn[0][0],T,bn[0][1],bn[0][2]); sheet(UA.hwA,-.5,.002,0,.2,.148,.21); sheet(UA.hwB,-.2,.002,.03,-.3,.148,.21); cy('metal',.03,.03,.012,.3,.006,.02,0xc9c9c9); qd('print',.052,.052,UA.stop,.3,.0125,.02,{rx:-PI/2}); cy('metal',.006,.006,.012,.3,.008,-.016,0xc9c9c9);
    qd('print',.09,.068,UA.badge,.62,.003,.03,{rx:-PI/2,ry:.3}); tr('fabric',.07,.004,.62,.004,-.07,0x2f4a66,{rx:PI/2,sy:1.3}); pop();
  push(bn[1][0],T,bn[1][1],bn[1][2]); sheet(UA.hwC,.3,.002,0,.4,.148,.21); sheet(UA.hwB,0,.002,-.02,-.1,.148,.21); sheet(UA.hwB,.05,.004,.01,.25,.148,.21); qd('print',.09,.068,UA.badge,-.5,.003,.02,{rx:-PI/2,ry:-.5}); tr('fabric',.07,.004,-.56,.004,.1,0x7a2f2a,{rx:PI/2,sy:1.3}); cy('paint',.004,.004,.14,.5,.006,.08,0x2a4f9a,{rz:PI/2,ry:.6}); pop();
  /* a tall stack of name cards for the beginners */
  push(bn[2][0],T,bn[2][1],bn[2][2]); for(let p=0;p<3;p++) for(let i=0;i<22;i++) bx('paper',.09,.004,.055,-.45+p*.16+rr(-.004,.004),.003+i*.0042,rr(-.004,.004),_col.set(0xf2efe6).multiplyScalar(1+.05*Math.sin(i*12.9+p*4.1)).getHex(),{ry:rr(-.12,.12)}); sheet(UA.hwA,.4,.002,0,-.2,.148,.21); qd('print',.09,.068,UA.badge,.1,.003,.05,{rx:-PI/2,ry:.2}); pop();
  push(bn[3][0],T,bn[3][1],bn[3][2]); sheet(UA.hwB,-.3,.002,0,.3,.148,.21); sheet(UA.hwC,.2,.002,.02,-.4,.148,.21); sp('fabric',1,.6,.03,0,0x4a5d4a,{sx:.06,sy:.03,sz:.1}); sp('fabric',1,.7,.03,.03,0x4a5d4a,{sx:.06,sy:.03,sz:.1,ry:.6}); pop();
  /* MUN country placards leaning by a bench, text unreadable */
  push(3.05,0,1.2,-.9); bx('wood',.5,.3,.34,0,.15,0,tint(WD.pale)); for(let i=0;i<5;i++){ push(-.15+i*.07,.3,.02+i*.012,rr(-.1,.1),-.28); bx('paint',.3,.11,.005,0,.055,0,0xf4f2ec); qd('print',.29,.1,UA.plac,0,.055,.003); pop(); } pop();
  anchor('circle',0,1.085,.06,0,-PI/2+.2,.16);
  reg('circle',{cam:[-5.2,3.0,5.4],look:[0,.4,0],m:[0,1.7,0],box:[0,.6,0,5.8,1.3,4.6]});
  pop(); }

await flush('circle',false); await pause('pipe',.79);
await pause('slope',.84);
/* ---------------- F: the slope, the lift, Shumkar ---------------- */
const LIFT={};
{ const S=new V3(ZONE.lift[0],0,ZONE.lift[1]), Tp=new V3(30,0,-150), d=Tp.clone().sub(S).normalize(), l=new V3(-d.z,0,d.x), phi=-Math.atan2(l.z,l.x);
  const at=t=>S.clone().lerp(Tp,t), ts=[0,.07,.26,.46,.66,.86,1], up=[], dn=[];
  ts.forEach((t,i)=>{ const p=at(t), g=H(p.x,p.z), h=(i===0||i===ts.length-1)?3.3:6.6;
    up.push(new V3(p.x+l.x*1.1,g+h,p.z+l.z*1.1)); dn.push(new V3(p.x-l.x*1.1,g+h,p.z-l.z*1.1));
    push(p.x,g,p.z,phi); if(i===0||i===ts.length-1){ cy('metal',.14,.18,3.3,0,1.65,0,0x3d4148); tr('metal',1.1,.05,0,3.3,0,0x55595f,{rx:PI/2,seg:28}); for(let k=0;k<3;k++) bx('metal',2.2,.04,.06,0,3.3,0,0x55595f,{ry:k*1.047}); bx('paint',1.0,.8,1.2,0,.4,-1.1,0x2f4a3e); bx('paint',1.2,.3,1.6,0,.15,0,0x7d7f7c); sp('snow',1,0,.85,-1.1,0xe9eef8,{sx:.6,sy:.1,sz:.7}); }
    else { cy('metal',.11,.16,6.7,0,3.35,0,0x3d4148,{seg:12}); bx('metal',2.7,.14,.14,0,6.7,0,0x3d4148); for(const s of [-1.1,1.1]) bx('metal',.1,.12,.7,s,6.62,0,0x55595f); } pop(); });
  for(const line of [up,dn]) put('paint',new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line,false,'catmullrom',.01),60,.016,4,false),0,0,0,0x141416);
  LIFT.up=up; LIFT.dn=dn; LIFT.phi=phi;
  /* ski rack, bench, tea for two, kurut, the phone with the slope map */
  const rx0=9.4, rz0=-14.9, ry0=H(rx0,rz0); push(rx0,ry0,rz0,.45);
    for(const s of [-1,1]){ vb(.05,1.15,.05,s*.95,.56,-.2,WD.dark,{rx:.0}); vb(.05,1.15,.05,s*.95,.56,.2,WD.dark); bx('wood',.05,.05,.5,s*.95,.03,0,WD.dark); } bx('wood',2.0,.05,.05,0,1.12,0,WD.dark); bx('wood',2.0,.04,.04,0,.5,0,WD.dark);
    const skis=[[1.75,0x9b2a22],[1.62,0x2f4a66],[1.7,0x23292f],[1.22,0xa8853a],[1.02,0x4a7d6a]];
    skis.forEach((s,i)=>{ const x=-.72+i*.34; for(const o of [0,.09]){ bx('paint',.072,s[0],.012,x+o,s[0]/2+.02,.12+o*.2,s[1],{rx:-.085}); bx('paint',.072,.1,.012,x+o,s[0]+.06,.045+o*.2-s[0]*.085*.5+ .03,s[1],{rx:-.5}); } });
    for(const x of [-.86,.2,.86]){ cy('metal',.007,.007,1.2,x,.62,-.13,0x9a9da4,{rx:.09}); cy('paint',.03,.03,.004,x,.08,-.18,0x1b1b1d); cy('paint',.012,.012,.12,x,1.16,-.08,0x1b1b1d,{rx:.09}); }
    vb(.05,1.42,.05,1.25,.71,0,WD.dark); bx('paint',.09,.02,.03,1.25,1.25,.04,0x1b1b1d); bx('paint',.075,.155,.009,1.25,1.335,.045,0x101114,{rx:-.12}); qd('screen',.068,.142,UE.phone,1.25,1.335,.0505,{rx:-.12});
    LIFT.sos=W(1.25+.009,1.335+.012,.0525);
    push(.35,0,.95,-.15); bx('wood',1.5,.05,.36,0,.45,0,tint(WD.pale)); for(const s of [-.6,.6]) bx('wood',.06,.44,.32,s,.22,0,WD.dark);
      cy('paint',.042,.042,.26,-.45,.605,0,0x2f5a48); cy('metal',.044,.04,.05,-.45,.76,0,0xb0b3b8);
      for(const x of [-.2,.02]){ put('gloss',new THREE.SphereGeometry(.062,18,8,0,2*PI,PI*.52,PI*.48),x,.537,.03,0xe9e4d6); cy('gloss',.025,.03,.012,x,.481,.03,0xe9e4d6); cy('gloss',.052,.052,.002,x,.522,.03,0xc7a57c); STEAM.push(W(x,.55,.03)); }
      sp('fabric',1,.35,.51,.0,0xb8a98a,{sx:.095,sy:.05,sz:.085}); cy('paint',.06,.06,.003,.35,.552,0,0x3a3228,{sz:.8}); for(let i=0;i<9;i++) sp('paper',.014,.35+rr(-.04,.04),.562,rr(-.035,.035),0xf2efe6); sp('paper',.014,.47,.489,.06,0xf2efe6); sp('paper',.014,.5,.489,-.02,0xf2efe6);
      sp('fabric',1,-.62,.5,.05,0x7a2f2a,{sx:.09,sy:.04,sz:.09}); anchor('shumkar',-.3,.475,-.09,.2,-.22,.14); pop();
    reg('shumkar',{cam:[2.0,1.75,2.45],look:[.95,.95,.4],m:[1.25,1.62,.05],box:[.2,.8,.5,3.2,1.8,2.6]});
  pop();
  /* a sled of tied rubbish bags by the trail */
  const sx=7.6, sz=-8.6, sy=H(sx,sz); push(sx,sy,sz,.9);
    for(const s of [-.2,.2]){ bx('wood',1.05,.03,.03,0,.02,s,WD.dark); tr('wood',.12,.015,.52,.14,s,WD.dark,{arc:PI/2,rz:-PI/2}); for(const x of [-.35,.25]) vb(.03,.16,.03,x,.11,s,WD.dark); }
    for(let i=0;i<5;i++) bx('wood',.95,.015,.07,-.03,.2,-.2+i*.1,tint(WD.pale));
    for(const [x,z,c,k] of [[-.25,.0,0x15171a,1],[.18,-.03,0x1a1d22,.9],[-.02,.02,0x2c3b4f,.8]]){ const y=k<.85?.56:.36; sp('gloss',1,x,y,z,c,{sx:.2*k,sy:.17*k,sz:.19*k}); cy('gloss',.02,.05,.07,x,y+.18*k,z,c); tr('paint',.022,.004,x,y+.16*k,z,0xd9d4c8,{rx:PI/2}); }
    tb('fabric',[[.52,.14,.2],[.9,.05,.3],[1.3,.02,.1]],.006,0xb8a98a);
    anchor('sled',.35,.0,.5,0,-.25,.2);
    reg('sled',{cam:[-1.3,1.35,2.2],look:[0,.32,0],m:[0,1.0,0],box:[0,.4,0,1.5,1,1.3]});
  pop(); }

await flush('slope',false); await pause('fork',.89);
await flush('fork',false); await pause('traces',.93);
/* ---------- footprints ---------- */
const SNOWP=0x8d9bc2, DECKP=0x54402f;
function walk(pts,kind,o={}){ const c=curveOf(pts), L=c.getLength(), stride=(o.stride||.68)*(o.size||1), n=Math.floor(L*(o.t1||1)/stride), side=o.side||0;
  for(let i=Math.floor(L*(o.t0||0)/stride);i<n;i++){ const t=Math.min(1,i*stride/L), p=c.getPointAt(t), tg=c.getTangentAt(t), d=o.back?-1:1, lr=(i%2?1:-1)*.1*(o.size||1)+side;
    const x=p.x-tg.z*lr+rr(-.03,.03), z=p.z+tg.x*lr+rr(-.03,.03); PR[kind].push({x,z,yaw:Math.atan2(-tg.x*d,-tg.z*d)+rr(-.12,.12),s:o.size||1,deck:!!o.deck,a:(o.deck?.5:1)*(o.fade?1-sstep(.5,1,t):1)}); } }
/* Taalai walks every trail; almost everywhere someone walks beside him */
walk(PATHS.yurt,'T',{side:-.28}); walk(PATHS.yurt,'O',{side:.3,size:.95}); walk(PATHS.yurt,'T',{side:.05,back:true}); for(let i=0;i<7;i++) walk(PATHS.yurt,'K',{side:rr(-.9,.9),size:rr(.6,.72),stride:.5,back:i%2===0});
walk(PATHS.circle,'T',{side:-.3}); walk(PATHS.circle,'O',{side:.25}); walk(PATHS.circle,'O',{side:.6,size:.9,back:true}); walk(PATHS.circle,'K',{side:-.7,size:.82,back:true});
walk(PATHS.lift,'T',{side:-.25}); walk(PATHS.lift,'O',{side:.28,size:1.02}); walk(PATHS.lift,'K',{side:.65,size:.8}); walk(PATHS.lift,'T',{side:.0,back:true});
walk(PATHS.fork,'T',{side:-.22}); walk(PATHS.fork,'O',{side:.3,t1:.8});
walk([[2,34],[2.2,40],[2.5,48],[2.6,58],[2.4,70]],'T',{fade:true});            /* past the signpost, straight on */
{ const [yx,yz]=ZONE.yurt; for(let i=0;i<70;i++){ const a=rr(-1.2,1.2), r=rr(3.5,6.2); PR.K.push({x:yx+Math.cos(a)*r,z:yz+Math.sin(a)*r,yaw:rr(0,6.3),s:rr(.6,.72),a:1}); }
  const [cx,cz]=ZONE.circle; for(let i=0;i<110;i++){ const a=rr(0,6.3), r=rr(.6,3.9), k=rng(); PR[k<.3?'T':k<.85?'O':'K'].push({x:cx+Math.cos(a)*r,z:cz+Math.sin(a)*r,yaw:rr(0,6.3),s:k<.85?rr(.88,1.05):.8,a:1}); }
  for(let i=0;i<40;i++){ const a=rr(0,6.3), r=rr(.3,2.4), k=rng(); PR[k<.5?'T':k<.8?'O':'K'].push({x:9.4+Math.cos(a)*r,z:-14.2+Math.sin(a)*r,yaw:rr(0,6.3),s:k<.8?1:.8,a:1}); } }
/* damp prints on the deck: every trail ends at the shared table; a smaller pair goes to the low chair */
for(const [a,b] of [[[-5.9,.4],[-3.6,-.1]],[[5.9,1],[1.7,-.2]],[[-3.2,3.6],[-2.2,.9]],[[3.2,-3.6],[1.2,-1.6]],[[.6,3.6],[-.2,1.3]]]){ walk([a,[(a[0]+b[0])/2+rr(-.2,.2),(a[1]+b[1])/2],b],'T',{deck:true,fade:true}); walk([a,[(a[0]+b[0])/2+.3,(a[1]+b[1])/2+.2],b],'O',{deck:true,fade:true,side:.3,size:.95}); }
walk([[.9,3.6],[2.6,3.3],[3.9,3.0]],'O',{deck:true,size:.8,stride:.6}); walk([[.7,3.6],[1.6,3.2],[2.3,2.9]],'T',{deck:true,side:-.25});
/* each kind of sole is one plain mesh (four vertices a print) drawn with the see-through shader */
{ const up=new V3(0,1,0), qa=new THREE.Quaternion(), qb=new THREE.Quaternion(), c=new THREE.Color(), c2=new THREE.Color(), m4=new THREE.Matrix4(), v=new V3(), sc=new V3(), ps=new V3();
  const QP=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]], QU=[[0,1],[1,1],[1,0],[0,0]];
  for(let i=0;i<66;i++) rng();                       /* keeps the random layout of the prints the same as before */
  for(const k of ['T','O','K']){ const list=PR[k].filter(p=>p.deck||season(p.x,p.z)<.3); if(!list.length) continue; const t=printTex(k), n4=list.length*4;
    const m=std({map:t.map,normalMap:t.nrm,normalScale:new THREE.Vector2(1.6,1.6),transparent:true,depthWrite:false,roughness:.75,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});
    const pos=new Float32Array(n4*3), nor=new Float32Array(n4*3), col=new Float32Array(n4*3), uv=new Float32Array(n4*2), idx=new Uint16Array(list.length*6);
    list.forEach((p,i)=>{ let y, n; if(p.deck){ y=deckY+.004; n=up; } else { y=H(p.x,p.z)+.012; n=gnormal(p.x,p.z); }
      qa.setFromUnitVectors(up,n); qb.setFromAxisAngle(up,p.yaw); qa.multiply(qb); m4.compose(ps.set(p.x,y,p.z),qa,sc.set(.115*p.s,1,.3*p.s));
      c.set(p.deck?DECKP:SNOWP); if(p.a<1) c.lerp(c2.set(p.deck?0x6b4c32:0xe6ecf8),1-p.a);
      for(let q=0;q<4;q++){ const o=i*4+q; v.set(QP[q][0],0,QP[q][1]).applyMatrix4(m4); pos[o*3]=v.x; pos[o*3+1]=v.y; pos[o*3+2]=v.z; nor[o*3]=n.x; nor[o*3+1]=n.y; nor[o*3+2]=n.z; col[o*3]=c.r; col[o*3+1]=c.g; col[o*3+2]=c.b; uv[o*2]=QU[q][0]; uv[o*2+1]=QU[q][1]; }
      idx.set([i*4,i*4+2,i*4+1,i*4,i*4+3,i*4+2],i*6); });
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(pos,3)); g.setAttribute('normal',new THREE.BufferAttribute(nor,3)); g.setAttribute('color',new THREE.BufferAttribute(col,3)); g.setAttribute('uv',new THREE.BufferAttribute(uv,2)); g.setIndex(new THREE.BufferAttribute(idx,1));
    const me=new THREE.Mesh(g,m); me.renderOrder=1; me.frustumCulled=false; scene.add(me); NOAO.push(me); await pause(); } }

await pause('traces',.97);
/* ============================================================ things that move */
/* fusor: thin violet glow of rarefied air, rare branching discharges */
{ const core=new THREE.Mesh(new THREE.SphereGeometry(.012,10,8),new THREE.MeshBasicMaterial({color:0xf2d6ff})); core.position.copy(FUS); scene.add(core);
  const gg=new THREE.BufferGeometry(); gg.setAttribute('position',new THREE.BufferAttribute(new Float32Array([FUS.x,FUS.y,FUS.z]),3));
  const haze=new THREE.Points(gg,new THREE.PointsMaterial({map:glowT,color:0xb86cf0,size:.34,transparent:true,opacity:.5,blending:THREE.AdditiveBlending,depthWrite:false})); haze.renderOrder=2; scene.add(haze);
  const N=40, arr=new Float32Array(N*6), ag=new THREE.BufferGeometry(); ag.setAttribute('position',new THREE.BufferAttribute(arr,3));
  const arcs=new THREE.LineSegments(ag,new THREE.LineBasicMaterial({color:0xe9c8ff,transparent:true,opacity:.9,blending:THREE.AdditiveBlending,depthWrite:false})); arcs.renderOrder=2; scene.add(arcs);
  function bolt(){ let k=0; const seg=(a,b)=>{ if(k>=N) return; arr.set([a.x,a.y,a.z,b.x,b.y,b.z],k*6); k++; };
    const th=Math.random()*6.283, end=new V3(Math.cos(th)*.1,(Math.random()-.5)*.14,Math.sin(th)*.1).add(FUS); let p=FUS.clone();
    for(let i=1;i<=9;i++){ const q=FUS.clone().lerp(end,i/9).add(new V3((Math.random()-.5)*.03,(Math.random()-.5)*.03,(Math.random()-.5)*.03)); seg(p,q);
      if(Math.random()<.35){ let b=q.clone(); for(let j=0;j<3;j++){ const b2=b.clone().add(new V3((Math.random()-.5)*.05,(Math.random()-.5)*.05,(Math.random()-.5)*.05)); seg(b,b2); b=b2; } } p=q; }
    for(;k<N;k++) arr.fill(0,k*6,k*6+6); ag.attributes.position.needsUpdate=true; }
  bolt(); arcs.visible=REDUCE; let next=1.5, until=0;
  TICK.push(t=>{ if(t>next){ bolt(); until=t+.09+Math.random()*.12; next=t+.9+Math.random()*3.2; } arcs.visible=t<until; const f=.8+.12*Math.sin(t*17)+.08*Math.sin(t*5.3)+(arcs.visible?.5:0); haze.material.opacity=.42*f; }); }
/* steam over cups and kettles, smoke from the chimney */
{ const per=4, n=STEAM.length*per, a=new Float32Array(n*3), ph=new Float32Array(n); for(let i=0;i<n;i++) ph[i]=Math.random();
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(a,3));
  scene.add(new THREE.Points(g,new THREE.PointsMaterial({map:glowT,color:0xdfe4ee,size:.075,transparent:true,opacity:.2,depthWrite:false})));
  const upd=t=>{ for(let i=0;i<n;i++){ const s=STEAM[Math.floor(i/per)], u=(t*.28+ph[i])%1; a[i*3]=s.x+Math.sin(u*5+ph[i]*20)*.018*u; a[i*3+1]=s.y+u*.2; a[i*3+2]=s.z+Math.cos(u*4+ph[i]*13)*.018*u; } g.attributes.position.needsUpdate=true; };
  upd(0); TICK.push(upd);
  const m=14, b=new Float32Array(m*3), g2=new THREE.BufferGeometry(); g2.setAttribute('position',new THREE.BufferAttribute(b,3));
  scene.add(new THREE.Points(g2,new THREE.PointsMaterial({map:glowT,color:0x8d93a6,size:.9,transparent:true,opacity:.16,depthWrite:false})));
  const upd2=t=>{ for(let i=0;i<m;i++){ const u=(t*.06+i/m)%1; b[i*3]=SMOKE.x+u*u*2.6+Math.sin(u*9+i)*.12; b[i*3+1]=SMOKE.y+u*3.6; b[i*3+2]=SMOKE.z+u*.9; } g2.attributes.position.needsUpdate=true; };
  upd2(0); TICK.push(upd2); }
TICK.push(t=>{ LIGHTS.stove.intensity=7*(.82+.12*Math.sin(t*9.1)+.08*Math.sin(t*23.7)); });
/* weather: thin snowfall around the camera, but only on the winter side of the border */
{ const n=TIERS.high.snow, a=new Float32Array(n*3), show=new Float32Array(n*3), R=22; for(let i=0;i<n;i++){ a[i*3]=(Math.random()-.5)*2*R; a[i*3+1]=Math.random()*14; a[i*3+2]=(Math.random()-.5)*2*R; }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(show,3)); const pts=new THREE.Points(g,new THREE.PointsMaterial({map:glowT,color:0xffffff,size:.06,transparent:true,opacity:.8,depthWrite:false})); pts.frustumCulled=false; scene.add(pts); SNOW=pts; g.setDrawRange(0,TIERS[tier].snow);
  TICK.push((t,dt)=>{ const cx=camera.position.x, cz=camera.position.z, base=H(cx,cz)-1; for(let i=0;i<n;i++){ let x=a[i*3]+dt*(.35+.1*Math.sin(i)), y=a[i*3+1]-dt*(.55+.25*((i*7)%5)/5), z=a[i*3+2]+dt*.12;
      if(y<0) y+=14; if(x>R) x-=2*R; if(z>R) z-=2*R; a[i*3]=x; a[i*3+1]=y; a[i*3+2]=z; show[i*3]=x; show[i*3+1]=TR.edge(x+cx,z+cz)<-1.5-(i%7)*.4?y:-999; show[i*3+2]=z; }
    pts.position.set(cx,base,cz); g.attributes.position.needsUpdate=true; }); }
/* petals coming down from the cherry trees with the wind */
{ const [pc,pg]=cv(32,32); pg.fillStyle='#fff'; pg.beginPath(); pg.ellipse(16,16,13,7.5,.6,0,2*PI); pg.fill(); const petalT=tex(pc,true,false);
  const per=22, n=FALL.length*per, a=new Float32Array(n*3), r=[]; for(let i=0;i<n;i++) r.push([Math.random(),Math.random()*2*PI,Math.sqrt(Math.random())*3.2,.045+Math.random()*.04]);
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(a,3)); const pts=new THREE.Points(g,new THREE.PointsMaterial({map:petalT,color:0xffb3c8,size:.075,transparent:true,opacity:.95,depthWrite:false})); pts.frustumCulled=false; scene.add(pts);
  const gy=FALL.map(f=>H(f[0],f[1]));
  const upd=t=>{ for(let i=0;i<n;i++){ const k=Math.floor(i/per), f=FALL[k], q=r[i], u=(t*q[3]+q[0])%1; a[i*3]=f[0]+Math.cos(q[1])*q[2]*f[2]+u*2.4+Math.sin(t*.9+q[1]*3)*.28; a[i*3+1]=gy[k]+(1-u)*4*f[2]+Math.sin(t*1.7+q[1])*.06; a[i*3+2]=f[1]+Math.sin(q[1])*q[2]*f[2]-u*1.1+Math.cos(t*.8+q[1]*2)*.25; } g.attributes.position.needsUpdate=true; };
  upd(3); TICK.push(upd); }
/* the yurt: a hologram of what Flux Lab shows, a solenoid and its magnetic field, turning slowly */
{ const g=new THREE.Group(); g.position.copy(HOLO); scene.add(g); NOAO.push(g);
  const add=THREE.AdditiveBlending, C=1.05;
  const cone=new THREE.Mesh(new THREE.CylinderGeometry(.66,.24,1.8,32,1,true).translate(0,.09+.9,0),new THREE.MeshBasicMaterial({color:0x39c8ff,transparent:true,opacity:.06,blending:add,depthWrite:false,side:THREE.DoubleSide})); g.add(cone);
  const lineM=(c,o)=>new THREE.LineBasicMaterial({color:c,transparent:true,opacity:o,blending:add,depthWrite:false});
  const hp=[]; for(let i=0;i<=420;i++){ const t=i/420, a=t*2*PI*7; hp.push(new V3(Math.cos(a)*.15,C-.28+t*.56,Math.sin(a)*.15)); }
  const coilM=new THREE.MeshBasicMaterial({color:0xd8f6ff,transparent:true,opacity:.8,blending:add,depthWrite:false});
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hp),420,.006,5,false),coilM));
  const fm=lineM(0xff5fd2,.75), loops=[];
  for(let j=0;j<6;j++){ const ph=j/6*2*PI+.3; for(const [c,a,b] of [[.3,.24,.48],[.46,.4,.66]]){ const pts=[]; for(let i=0;i<=96;i++){ const t=i/96*2*PI, r=c+a*Math.cos(t); pts.push(new V3(Math.cos(ph)*r,C+b*Math.sin(t),Math.sin(ph)*r)); } loops.push(pts); g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),fm)); } }
  const NP=loops.length*3, pa=new Float32Array(NP*3), pg=new THREE.BufferGeometry(); pg.setAttribute('position',new THREE.BufferAttribute(pa,3));
  const dots=new THREE.Points(pg,new THREE.PointsMaterial({map:glowT,color:0xfff07a,size:.07,transparent:true,opacity:.95,blending:add,depthWrite:false})); dots.frustumCulled=false; g.add(dots);
  GLOWS.push([HOLO.clone().add(new V3(0,.12,0)),1.1,0x5fe0ff]);
  const upd=t=>{ g.rotation.y=t*.25; for(let i=0;i<NP;i++){ const L=loops[Math.floor(i/3)], u=(t*.11+(i%3)/3)%1, p=L[Math.floor(u*(L.length-1))]; pa[i*3]=p.x; pa[i*3+1]=p.y; pa[i*3+2]=p.z; } pg.attributes.position.needsUpdate=true;
    const f=.84+.1*Math.sin(t*7)+.06*Math.sin(t*23); fm.opacity=.75*f; coilM.opacity=.8*f; cone.material.opacity=.06*f; };
  upd(0); TICK.push(upd); compileFor(g,scene); }
/* WASYS: one LED blinking; Shumkar: one red dot blinking on the phone */
{ const led=new THREE.Mesh(new THREE.SphereGeometry(.004,6,5),new THREE.MeshBasicMaterial({color:0x7dffa0})); led.position.copy(LEDW); scene.add(led);
  const sos=new THREE.Mesh(new THREE.CircleGeometry(.0042,12),new THREE.MeshBasicMaterial({color:0xff3b30})); sos.position.copy(LIFT.sos); sos.rotation.set(-.12,.45,0,'YXZ'); scene.add(sos);
  TICK.push(t=>{ led.visible=(t%1.6)<.25; sos.visible=(t%1.1)<.6; }); }
/* lift chairs, and small figures only far up the slope */
{ const cg=mergeGeometries([new THREE.BoxGeometry(.05,2.3,.05).translate(0,-1.15,0),new THREE.BoxGeometry(1.1,.05,.42).translate(0,-2.3,0),new THREE.BoxGeometry(1.1,.42,.04).translate(0,-2.05,-.2),new THREE.BoxGeometry(.3,.08,.08).translate(0,0,0)]);
  const rg=mergeGeometries([-.25,.25].flatMap(x=>[new THREE.SphereGeometry(.11,8,6).translate(x,-1.45,-.05),new THREE.BoxGeometry(.34,.5,.24).translate(x,-1.86,-.06),new THREE.BoxGeometry(.3,.14,.5).translate(x,-2.2,.16),new THREE.BoxGeometry(.3,.45,.12).translate(x,-2.45,.38)]));
  const NC=14, chairs=new THREE.InstancedMesh(cg,INST({roughness:.6,metalness:.4}),NC), riders=new THREE.InstancedMesh(rg,INST({roughness:.9}),NC);
  { const ca=new THREE.Color(0x2a2c30), cb=new THREE.Color(0x1d2230); for(let i=0;i<NC;i++){ chairs.setColorAt(i,ca); riders.setColorAt(i,cb); } }
  scene.add(chairs,riders);
  const cu=new THREE.CatmullRomCurve3(LIFT.up,false,'catmullrom',.01), cd=new THREE.CatmullRomCurve3(LIFT.dn,false,'catmullrom',.01), p=new V3(), z0=new THREE.Matrix4().makeScale(0,0,0);
  const upd=t=>{ for(let i=0;i<NC;i++){ const u=((i/NC)*2+t*.006)%2, upLine=u<1; (upLine?cu:cd).getPointAt(upLine?u:2-u,p); const m=mat4(p.x,p.y,p.z,LIFT.phi+(upLine?PI:0)+PI/2); chairs.setMatrixAt(i,m);
      riders.setMatrixAt(i,(upLine&&i%3!==0&&Math.hypot(p.x,p.z)>70)?m:z0); } chairs.instanceMatrix.needsUpdate=true; riders.instanceMatrix.needsUpdate=true; };
  upd(0); TICK.push(upd);
  const sg=mergeGeometries([new THREE.CapsuleGeometry(.2,.75,4,8).translate(0,.85,0),new THREE.SphereGeometry(.13,8,6).translate(0,1.55,0),new THREE.BoxGeometry(.3,.03,1.5).translate(0,.02,0)]);
  const NS=7, sk=new THREE.InstancedMesh(sg,INST({roughness:.9}),NS), cc=new THREE.Color(); [0x1d2230,0x4a1f1c,0x1f3340,0x2b2b30,0x3d341f,0x1d2230,0x33202c].forEach((c,i)=>{ cc.set(c); sk.setColorAt(i,cc); }); scene.add(sk);
  const upd3=t=>{ for(let i=0;i<NS;i++){ const u=(t*.035*(1+.2*((i*3)%4)/4)+i/NS)%1, z=-150+u*86, x=19-z*.15+Math.sin(z*.07+i*2.1)*8, s=sstep(0,.06,u)*sstep(1,.93,u); sk.setMatrixAt(i,mat4(x,H(x,z),z,Math.cos(z*.07+i*2.1)*.5,0,0,s,s,s)); } sk.instanceMatrix.needsUpdate=true; };
  upd3(0); TICK.push(upd3); }

/* ============================================================ everything is built */
await firstP;
makeGlows(); buildMarkers(); shadowsDirty();
if(pendingFly) fly(pendingFly);
built=true; perf.warm=0; perf.warmSum=0; if(whenThere) whenThere();
UI.ready('all'); STEPS.push(Math.round(performance.now()-_pt-_gpu)); if(window.__perf) window.__perf.all=Math.round(performance.now());
/* the ambient-occlusion shaders are built last and in the background; AO stays off until they are ready */
let aoP=Promise.resolve();
if(aoPass){ const quads=new THREE.Group(), over=new THREE.Group();
  for(const m of [aoPass.gtaoMaterial,aoPass.pdMaterial,aoPass.depthRenderMaterial,aoPass.copyMaterial,aoPass.blendMaterial]) if(m) quads.add(stub(m));
  over.add(stub(aoPass.normalMaterial),stub(aoPass.normalMaterial,true));
  aoP=Promise.all([compileFor(quads),compileFor(over,scene)]).then(()=>{ learn(); aoWarm=true; camDirty=true; }); }
if(SHOT){ await aoP; setTimeout(()=>{ window.__shot=true; },900); }
