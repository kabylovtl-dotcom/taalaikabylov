/* ============================================================
   МИР ТААЛАЯ. Рельеф: высота H(x,z) и сборка сетки.
   Один файл для страницы и для воркера (terrain-worker.js).
   Метры, Y вверх, север это -Z (вверх по склону), юг это +Z (долина).
   ============================================================ */
(function(g){
"use strict";
var lerp=function(a,b,t){return a+(b-a)*t;}, clamp=function(v,a,b){return Math.min(b,Math.max(a,v));};
var sstep=function(a,b,x){ var t=clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); };
function hash2(ix,iy){ var h=Math.imul(ix,374761393)+Math.imul(iy,668265263); h=Math.imul(h^(h>>>13),1274126177); return ((h^(h>>>16))>>>0)/4294967295; }
function vnoise(x,y){ var xi=Math.floor(x), yi=Math.floor(y), xf=x-xi, yf=y-yi, u=xf*xf*(3-2*xf), v=yf*yf*(3-2*yf);
  return lerp(lerp(hash2(xi,yi),hash2(xi+1,yi),u),lerp(hash2(xi,yi+1),hash2(xi+1,yi+1),u),v); }
function fbm(x,y,oct){ var a=.5,f=1,s=0,n=0; for(var i=0;i<(oct||4);i++){ s+=a*vnoise(x*f+i*13.7,y*f-i*7.3); n+=a; a*=.5; f*=2; } return s/n; }
function ridged(x,y,oct){ var a=.5,f=1,s=0,n=0; for(var i=0;i<(oct||5);i++){ var v=1-Math.abs(vnoise(x*f+17.3+i*31,y*f-9.1+i*17)*2-1); s+=a*v*v; n+=a; a*=.5; f*=2.03; } return s/n; }

var ZONE={ yurt:[-17,-1], circle:[-2.5,-13], lift:[8.4,-18.5], fork:[2,34] };
var PATHS={
  yurt:[[-6.6,.4],[-9.5,.1],[-12,-.6],[-13.6,-1]],
  circle:[[2.8,-4.5],[1.2,-6.4],[-.5,-8.3],[-1.4,-9.6]],
  lift:[[3.2,-4.4],[4.5,-8],[5.8,-12.6],[7.0,-16.4]],
  fork:[[.6,4.4],[.9,10],[1.6,18],[2,26],[2,33]],
  road:[[2,34.5],[2.2,40],[2.5,48],[2.6,58],[2.4,70]]      /* past the sign there is only one road */
};
/* The valley. South falls away gently (the road goes there). In the north-east a long shoulder rises: the ski slope.
   West of it the meadow stays low and opens the view to the wooded hills; the snowy ranges behind them are a mesh of their own (tex/ranges, js/nature.js) */
function shoulder(x,n){ return sstep(-44-n*.55,12+n*.03,x); }
function rawH(x,z){
  var zc=z<50?z:50+(z-50)*.3, h=-.07*zc*(1-.75*sstep(0,-60,z)), r=Math.hypot(x,z);
  var n=Math.max(0,-z-11), e=shoulder(x-n*.03,n), nn=300*(1-Math.exp(-n/300)); h+=nn*(n/(n+26))*(.205*e-.045*(1-e));
  h-=1.5*Math.exp(-Math.pow((x-(27+.15*z))/3.4,2))*sstep(-4,8,z);
  h+=(fbm(x*.02+3.1,z*.02+7.7,4)-.5)*(3+3.5*sstep(40,120,r))+(fbm(x*.11,z*.11,3)-.5)*.34;
  if(r>130){ var ds=z/r, vf=1-.7*sstep(.45,.95,ds), hill=fbm(x*.0042+11,z*.0042+5,4), big=ridged(x*.00105+3,z*.00105+8,4);
    h+=vf*(sstep(130,760,r)*(hill-.33)*210+sstep(700,2300,r)*(big*330-70)); h-=vf*34*sstep(140,420,r)*(1-sstep(420,900,r))*(1-e); }
  return h;
}
var PADS=[[0,0,8.5,15],[ZONE.yurt[0],ZONE.yurt[1],4.6,8.5],[ZONE.circle[0],ZONE.circle[1],4.4,8],[ZONE.lift[0]-1,ZONE.lift[1]+1,3.6,7],[ZONE.fork[0],ZONE.fork[1],2.6,6]].map(function(p){ return {x:p[0],z:p[1],r0:p[2],r1:p[3],h:rawH(p[0],p[1])}; });
function H(x,z){ var h=rawH(x,z); for(var i=0;i<PADS.length;i++){ var p=PADS[i], d=Math.hypot(x-p.x,z-p.z); if(d<p.r1) h+=(p.h-h)*(1-sstep(p.r0,p.r1,d)); } return h; }

/* Two seasons. 1 is spring (the workshop, the yurt, the circle, the valley), 0 is winter (the lift and the ski slope).
   The border runs diagonally between the workshop and the lift; the further away, the wider and the more ragged it is. */
var EDGE={x:9.2,z:-2,nx:-.990,nz:.140};
function edge(x,z){ return (x-EDGE.x)*EDGE.nx+(Math.max(z,-90)-EDGE.z)*EDGE.nz; }
/* the ski slope itself: no trees here */
function piste(x,z){ return z<-13&&z>-420&&edge(x,z)<1.5&&x<46-z*.12; }
/* the thaw: snow lies longer in hollows and goes first from bumps, so the border breaks into tongues and islands */
function season(x,z){ var r=Math.hypot(x,z), d=edge(x,z), far=Math.max(0,r-22);
  d+=(fbm(x*.13+5,z*.13+1,3)-.5)*(6.5+far*.05)+(fbm(x*.42+2,z*.42+9,2)-.5)*2.6+(fbm(x*.016+2,z*.016+8,3)-.5)*.75*far;
  if(z>12) d+=(z-12)*.75;                                  /* the way down south is all spring */
  var w=1.1+r*.012, s=sstep(-w,w,d);
  if(z<-12&&d>0&&d<75) s=Math.min(s,1-sstep(.575,.645,fbm(x*.05+31,z*.075+4,3))*sstep(12,24,-z)*(1-sstep(40,75,d)));      /* snow still lies in the hollows of the slope */
  return s; }

/* One warped grid: dense near the workshop, sparse out to 3 km. Returns typed arrays. */
/* where the far forest stands, 0..1 */
function wood2(x,z){ var r=Math.hypot(x,z); if(r<95) return 0; var d=edge(x,z), v=sstep(.40,.52,fbm(x*.0062+9,z*.0062+2,4)+.16*sstep(240,700,r)); v*=sstep(95,170,r)*(1-sstep(-6,-26,d)*(1-sstep(330,430,-z))); return v; }
function build(N){
  var warp=function(u){ var a=Math.abs(u); return (u<0?-1:1)*(62*a+2638*Math.pow(a,3.7)); };
  var V=(N+1)*(N+1), pos=new Float32Array(V*3), nor=new Float32Array(V*3), mix=new Float32Array(V*3), uv=new Float32Array(V*2), idx=new Uint32Array(N*N*6), i,j,k;
  for(j=0;j<=N;j++){ var z=warp(j/N*2-1); for(i=0;i<=N;i++){ var x=warp(i/N*2-1); k=j*(N+1)+i; pos[k*3]=x; pos[k*3+1]=H(x,z); pos[k*3+2]=z; uv[k*2]=x/160+.5; uv[k*2+1]=1-(z/160+.5); } }
  var q=0; for(j=0;j<N;j++) for(i=0;i<N;i++){ var a=j*(N+1)+i, b=a+1, c=a+N+1, d=c+1; idx[q++]=a; idx[q++]=c; idx[q++]=b; idx[q++]=b; idx[q++]=c; idx[q++]=d; }
  for(q=0;q<idx.length;q+=3){ var A=idx[q]*3, B=idx[q+1]*3, C=idx[q+2]*3;
    var e1x=pos[B]-pos[A], e1y=pos[B+1]-pos[A+1], e1z=pos[B+2]-pos[A+2], e2x=pos[C]-pos[A], e2y=pos[C+1]-pos[A+1], e2z=pos[C+2]-pos[A+2];
    var nx=e1y*e2z-e1z*e2y, ny=e1z*e2x-e1x*e2z, nz=e1x*e2y-e1y*e2x;
    nor[A]+=nx; nor[A+1]+=ny; nor[A+2]+=nz; nor[B]+=nx; nor[B+1]+=ny; nor[B+2]+=nz; nor[C]+=nx; nor[C+1]+=ny; nor[C+2]+=nz; }
  /* what the ground is made of: spring, bare rock, wood. The colours are mixed in the ground shader (world.js) */
  var y0=H(0,0);
  for(k=0;k<V;k++){ var X=pos[k*3], Y=pos[k*3+1], Z=pos[k*3+2], l=Math.hypot(nor[k*3],nor[k*3+1],nor[k*3+2])||1; nor[k*3]/=l; nor[k*3+1]/=l; nor[k*3+2]/=l;
    var nyy=nor[k*3+1], r=Math.hypot(X,Z);
    mix[k*3]=season(X,Z);
    mix[k*3+1]=sstep(.80,.62,nyy)*sstep(300,900,r);
    mix[k*3+2]=wood2(X,Z); }
  return {pos:pos,nor:nor,mix:mix,uv:uv,idx:idx};
}

/* ---------- surface textures: wood grain, snow ripples, weave, felt, brushed metal ----------
   Plain arrays of pixels (RGBA, row 0 at the bottom), made here so the worker can do it off the main thread.
   They used to be drawn by the GPU, but on a first visit that cost six shader builds, close to a second. */
function fr(x){ return x-Math.floor(x); }
function md(a,b){ return a-b*Math.floor(a/b); }
function th(x,y){ x=fr(x*123.34); y=fr(y*456.21); var d=x*(x+45.32)+y*(y+45.32); return fr((x+d)*(y+d)); }
function tvn(x,y,per){ var ix=Math.floor(x), iy=Math.floor(y), fx=x-ix, fy=y-iy; fx=fx*fx*(3-2*fx); fy=fy*fy*(3-2*fy);
  var x0=md(ix,per), x1=md(ix+1,per), y0=md(iy,per), y1=md(iy+1,per), a=th(x0,y0), b=th(x1,y0), c=th(x0,y1), d=th(x1,y1);
  return (a+(b-a)*fx)+((c+(d-c)*fx)-(a+(b-a)*fx))*fy; }
function tfbm(x,y,per){ var a=.5,s=0,n=0; for(var i=0;i<4;i++){ s+=a*tvn(x+i*17,y+i*17,per); n+=a; a*=.5; x*=2; y*=2; per*=2; } return s/n; }
function snowH(u,v){ return tfbm(u*8,v*16,8)+.22*Math.sin(6.2832*(1-v)*5+5*tfbm(u*4,v*4,4))+.12*tfbm(u*64,v*64,64); }
function weaveH(u,v){ return (.5+.5*Math.sin(u*6.2832*48))*(.5+.5*Math.sin(v*6.2832*48))+.5*tfbm(u*32,v*32,32); }
function field(S,fn){ var h=new Float32Array(S*S); for(var j=0;j<S;j++) for(var i=0;i<S;i++) h[j*S+i]=fn((i+.5)/S,(j+.5)/S); return h; }
function normals(h,S,str){ var o=new Uint8Array(S*S*4);
  for(var j=0;j<S;j++) for(var i=0;i<S;i++){ var l=h[j*S+(i+S-1)%S], r=h[j*S+(i+1)%S], d=h[((j+S-1)%S)*S+i], u=h[((j+1)%S)*S+i];
    var nx=(l-r)*str, ny=(d-u)*str, k=1/Math.sqrt(nx*nx+ny*ny+1), q=(j*S+i)*4; o[q]=(nx*k*.5+.5)*255; o[q+1]=(ny*k*.5+.5)*255; o[q+2]=(k*.5+.5)*255; o[q+3]=255; }
  return o; }
/* part: "snow" or "small"; without it, everything (the fallback when workers are not available) */
function textures(part){
  var S=512, s=256, i, q, out={}, c8=function(v){ return Math.max(0,Math.min(255,Math.round(v*255))); };
  if(!part||part==="snow") out.snowN=normals(field(S,snowH),S,3.2);
  if(!part||part==="small"){ var felt=new Uint8Array(s*s*4), scratch=new Uint8Array(s*s*4);
    for(var j=0;j<s;j++) for(i=0;i<s;i++){ var u=(i+.5)/s, v=(j+.5)/s; q=(j*s+i)*4;
      var f=c8(.8+.2*tfbm(u*32,v*32,32)); felt[q]=felt[q+1]=felt[q+2]=f; felt[q+3]=255;
      var g2=(95+70*tfbm(u*16,v*16,16))/255+(tvn(u*8,v*256,256)-.5)*.16+(tvn(u*200,v*6,200)-.5)*.1; scratch[q]=0; scratch[q+1]=c8(g2); scratch[q+2]=255; scratch[q+3]=255; }
    out.weaveN=normals(field(s,weaveH),s,.7); out.feltT=felt; out.scratchT=scratch;
    /* soft tiling noise for the ground, one size per channel, so the shader reads it instead of computing it on every pixel */
    var nz=new Uint8Array(s*s*4); for(j=0;j<s;j++) for(i=0;i<s;i++){ u=i/s; v=j/s; q=(j*s+i)*4; var st=function(x){ return c8((x-.5)*1.7+.5); };
      nz[q]=st(tfbm(u*8,v*8,8)); nz[q+1]=st(tfbm(u*32+5,v*32+9,32)); nz[q+2]=c8(th(i*.137+.1,j*.211+.3)); nz[q+3]=st(tfbm(u*4+3,v*4+1,4)); }
    out.noiseT=nz; }
  return out;
}
g.TERRAIN={H:H,rawH:rawH,fbm:fbm,ZONE:ZONE,PATHS:PATHS,season:season,edge:edge,piste:piste,wood:wood2,build:build,textures:textures};
})(typeof self!=="undefined"?self:this);
