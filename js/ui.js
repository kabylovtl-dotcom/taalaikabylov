/* ============================================================
   МИР ТААЛАЯ. Интерфейс: вход, истории, оглавление, фото, адреса.
   Карточка с текстом и фото не зависит от 3D: мир догоняет её, когда готов,
   а если видеокарта подвела, все истории всё равно открываются.
   Адрес: / это вход, /#yurt это история. Кнопки браузера «назад» и «вперёд» работают.
   ============================================================ */
(function(){
"use strict";
var ME=document.currentScript, S=window.SITE, L=S.TEXT[S.pickLang()], T=L.ui, ITEMS=S.ITEMS, PHOTOS=S.PHOTOS;
var REDUCE=matchMedia("(prefers-reduced-motion: reduce)"), CON=navigator.connection||{}, SAVE=!!CON.saveData;
var EDIT=S.flag("edit")==="1", SHOT=S.flag("shot")==="1";
var $=function(id){ return document.getElementById(id); }, B=document.body, panel=$("panel");
var byId={}, MAIN=[], LAST=0; ITEMS.forEach(function(i){ byId[i.id]=i; if(i.stop!=null){ if(i.id!=="overview") MAIN.push(i.id); LAST=Math.max(LAST,i.stop); } });
var cur="overview", open=false, entered=false, exp=false, seen="", ready=false, failed=false, all=false;

function two(n){ return (n<10?"0":"")+n; }
function el(tag,text,cls){ var e=document.createElement(tag); if(text!=null) e.textContent=text; if(cls) e.className=cls; return e; }
function btn(text,fn,cls){ var b=el("button",text,cls); b.type="button"; b.addEventListener("click",fn); return b; }
function name(id){ return L.items[id][0]; }
function chapter(id){ var i=byId[id]; return i.stop!=null?i.stop:i.parent; }
function mainOf(id){ return MAIN[chapter(id)-1]; }
function extras(id){ return ITEMS.filter(function(i){ return i.parent!=null&&i.parent===byId[id].stop; }); }
function photosOf(id){ return (PHOTOS[id]||[]).slice(0,3); }
function capOf(p){ var c=(p.caption&&p.caption.en)||"", d=p.date||""; return c&&d?c+" · "+d:(c||d); }
function kind(p){ return p.video?T.video:p.kind==="screenshot"?T.screenshot:p.kind==="cover"?T.cover:T.photo; }
function label(p,i,n){ return (p.video?T.play:T.enlarge)+" "+kind(p)+(n>1?" "+(i+1)+" "+T.of+" "+n:""); }
function where(id){ var i=byId[id]; return i.parent!=null?T.extra+" · "+i.parent+" "+T.of+" "+LAST:two(i.stop)+" / "+two(LAST); }

/* ---------- which of the three forms the screen gets ---------- */
var free=null, mode="";
function measure(){ var w=window.innerWidth, h=window.innerHeight; mode=h<520&&w>h&&w>=560?"low":w>=860&&h>=520?"side":"sheet"; B.setAttribute("data-mode",mode); free=null; }
/* the part of the screen the card and the buttons leave to the world */
function area(){ if(free) return free; var w=window.innerWidth, h=window.innerHeight, a={l:0,t:entered&&!SHOT?56:0,r:w,b:h};
  if(entered&&!SHOT&&!panel.hidden){ var r=panel.getBoundingClientRect(); if(open&&mode!=="sheet") a.r=r.left; else a.b=Math.max(r.top,h*.34); }
  return free=a; }
function moved3d(){ free=null; if(window.__world) window.__world.layout(); }

/* ---------- photos in the card ---------- */
var shot=0, strip=$("strip");
function still(){ return REDUCE.matches||SAVE; }
function renderShots(){
  var list=photosOf(cur), n=list.length; strip.textContent=""; shot=0; $("shots").hidden=!n&&!EDIT; $("flip").hidden=n<2;
  if(!n){ if(EDIT){ var e=el("figure",null,"shot empty"), eb=btn(T.editHint+cur); eb.disabled=true; e.appendChild(eb); strip.appendChild(e); } return; }
  list.forEach(function(p,i){
    var f=el("figure",null,"shot"), b=btn(null,function(){ openLb(cur,i,b); }), m; f.style.setProperty("--r",p.w?(p.w/p.h).toFixed(4):"1.5");
    b.setAttribute("aria-label",label(p,i,n)+((p.alt&&p.alt.en)?". "+p.alt.en:""));
    if(p.video){ m=document.createElement("video"); m.muted=m.loop=m.playsInline=true; m.setAttribute("playsinline",""); m.preload="none"; m.poster=p.poster; m.src=p.src; m.tabIndex=-1; m.setAttribute("aria-hidden","true"); }
    else { m=document.createElement("img"); m.decoding="async"; m.alt=(p.alt&&p.alt.en)||""; if(p.w){ m.width=p.w; m.height=p.h; }
      m.sizes=Math.round(Math.min(360,250*(p.w?p.w/p.h:1.5)))+"px"; var ss=S.srcset(p); if(ss) m.srcset=ss; if(i) m.loading="lazy"; m.src=p.src;
      m.onerror=function(){ if(m.srcset){ m.removeAttribute("srcset"); m.src=p.src; } }; }
    b.appendChild(m); if(p.video) b.appendChild(el("em","\u25B6 "+T.play+" "+T.video)); f.appendChild(b);
    var c=capOf(p); if(c) f.appendChild(el("figcaption",c)); strip.appendChild(f); });
  strip.scrollLeft=0; mark();
}
/* only the picture in view can be focused, and only its video plays */
function mark(){ var n=strip.children.length; $("shn").textContent=(shot+1)+" "+T.of+" "+n;
  Array.prototype.forEach.call(strip.children,function(f,i){ f.inert=i!==shot; }); clips(); }
function clips(){ var run=open&&entered&&!document.hidden&&!$("lb").open&&!$("toc").open&&!still();
  Array.prototype.forEach.call(strip.children,function(f,i){ var v=f.querySelector("video"); if(!v) return; if(run&&i===shot){ var p=v.play(); if(p&&p.catch) p.catch(function(){}); } else v.pause(); }); }
function goShot(i){ var n=strip.children.length; if(!n) return; shot=(i+n)%n; mark(); strip.scrollTo({left:shot*strip.clientWidth,behavior:REDUCE.matches?"auto":"smooth"}); }
var stt=0; strip.addEventListener("scroll",function(){ clearTimeout(stt); stt=setTimeout(function(){ var i=Math.round(strip.scrollLeft/Math.max(1,strip.clientWidth)); if(i!==shot&&strip.children[i]){ shot=i; mark(); } },90); },{passive:true});
$("shl").addEventListener("click",function(){ goShot(shot-1); }); $("shr").addEventListener("click",function(){ goShot(shot+1); });
document.addEventListener("visibilitychange",clips);
/* the first photo of the next chapter, in the size the card will really use; not when the visitor saves data */
function ahead(){ if(SAVE||/2g|3g/.test(CON.effectiveType||"")) return; var p=photosOf(MAIN[chapter(cur)]||"table")[0]; if(!p) return; var im=new Image(); im.decoding="async"; if(p.video){ im.src=p.poster; return; }
  im.sizes=Math.round(Math.min(360,250*(p.w?p.w/p.h:1.5)))+"px"; var ss=S.srcset(p); if(ss) im.srcset=ss; im.src=p.src; }

/* ---------- the card ---------- */
function render(){
  var it=L.items[cur], me=byId[cur], ov=cur==="overview", ex=me.parent!=null, last=cur===MAIN[MAIN.length-1];
  $("count").textContent=ov?"":where(cur); $("count").hidden=ov; $("title").textContent=ov?T.hint:it[0]; $("title").setAttribute("data-more",T.hintMouse);
  var box=$("text"); box.textContent="";
  it[1].forEach(function(t){ var o=typeof t==="string"?{t:t}:t; box.appendChild(el("p",o.t)); if(o.link){ var p=el("p",null,"lnk"), a=el("a",o.link[0]); a.href=o.link[1]; a.target="_blank"; a.rel="noopener"; p.appendChild(a); box.appendChild(p); } });
  if(it[2]) box.appendChild(el("p",it[2],"note"));
  var also=$("also"), xs=ov||ex?[]:extras(cur); also.textContent=""; also.hidden=!xs.length&&!last;
  if(xs.length){ also.appendChild(el("span",T.alsoHere)); xs.forEach(function(x){ also.appendChild(btn(name(x.id),function(){ go(x.id); })); }); }
  if(last) also.appendChild(btn(T.revisit,function(){ openToc(); }));
  /* Back and Next walk the 12 chapters; an extra belongs to its chapter */
  var prev=ex?mainOf(cur):MAIN[me.stop-2], next=ov?(seen&&seen!==MAIN[MAIN.length-1]?MAIN[chapter(seen)]:MAIN[0]):last?"overview":MAIN[chapter(cur)];
  $("prev").hidden=ov||!prev; $("prev").textContent=ex?T.backTo+" "+name(prev):T.prev; $("prev")._to=prev; if(prev&&!ex) $("prev").setAttribute("aria-label",T.prev+": "+name(prev)); else $("prev").removeAttribute("aria-label");
  $("next").textContent=last?T.toWorkshop:ex?T.nextIs+" "+name(next):T.next; $("next")._to=next; if(!last&&!ex) $("next").setAttribute("aria-label",T.nextIs+" "+name(next)); else $("next").removeAttribute("aria-label");
  $("show").textContent=T.showStory; $("close").setAttribute("aria-label",T.closeStory); $("read").href="text.html"+(ov?"":"#"+cur); $("toctext").href=$("read").href;
  document.title=(ov?"":it[0]+" · ")+T.name+": "+T.tagline;
  renderShots(); $("body").scrollTop=0; fold();
}
function fold(){ panel.classList.toggle("shut",!open); panel.classList.toggle("ov",cur==="overview"); $("over").hidden=cur==="overview"&&entered; fit(); clips(); }
/* does the text need more room than the card gives it? */
function fit(){ var b=$("body"); if(mode!=="sheet"||!open) exp=false; panel.classList.toggle("exp",exp);
  var m=$("more"); m.hidden=true; if(open&&mode==="sheet"&&(exp||b.scrollHeight>b.clientHeight+6)) m.hidden=false; m.textContent=exp?T.less:T.more; m.setAttribute("aria-expanded",String(exp));
  if(open&&b.scrollHeight>b.clientHeight+2) b.tabIndex=0; else b.removeAttribute("tabindex");      /* a long text can be scrolled with the keyboard */
  moved3d(); }
$("more").addEventListener("click",function(){ exp=!exp; fit(); if(!exp) $("body").scrollTop=0; });

/* keep the keyboard somewhere sensible when the thing it was on goes away */
function keepFocus(){ var a=document.activeElement; if(!a||a===B||a.hidden||!a.isConnected||(a.offsetParent===null&&a!==$("gl"))) $("title").focus({preventScroll:true}); }

/* show a story (or the overview) without touching the address */
function apply(id,o){ o=o||{}; var same=cur===id&&entered&&!panel.hidden;
  if(!entered) comeIn();
  if(same&&open===(id!=="overview"&&!o.folded)){ if(window.__world&&!o.quiet) window.__world.fly(id); return; }
  var was=cur; cur=id; open=id!=="overview"&&!o.folded; if(!same) exp=false; if(id!=="overview") seen=id;
  if(was===id&&same) fold(); else render();
  if(o.focus) $("title").focus({preventScroll:true}); else keepFocus();
  if(!same||was!==id) $("live").textContent=id==="overview"?T.overview:name(id)+", "+(byId[id].parent!=null?T.extra+", ":"")+chapter(id)+" "+T.of+" "+LAST;
  status(); if(window.__world){ window.__world.setCurrent(id); window.__world.fly(id); }
  if(open) (window.requestIdleCallback||setTimeout)(ahead);
}
/* the visitor chose a story: one entry in the browser history */
function go(id,o){ var home=id==="overview", url=home?location.pathname+location.search:"#"+id;
  if(!entered||cur!==id) history.pushState({v:id},"",url); apply(id,o); }
function comeIn(){ entered=true; B.classList.add("in"); $("top").insertBefore($("iname"),$("top").firstChild); $("intro").classList.add("gone"); $("intro").inert=true; $("stage").inert=false; panel.hidden=false; setTimeout(function(){ if(entered) $("intro").hidden=true; },REDUCE.matches?0:380); boot(); if(window.__world) window.__world.entered(); }
function cover(){ if(!entered) return; entered=false; cur="overview"; open=false; B.classList.remove("in"); $("intro").hidden=false; $("intro").inert=false; $("stage").inert=true; $("intro").classList.remove("gone"); $("intro").querySelector(".in").insertBefore($("iname"),$("itag")); panel.hidden=true; closePick(); document.title=T.name+": "+T.tagline; status(); moved3d(); if(window.__world){ window.__world.setCurrent("overview"); window.__world.fly("overview"); } $("enter").focus({preventScroll:true}); }
function hashId(){ var h=decodeURIComponent(location.hash.slice(1)); return byId[h]&&h!=="overview"?h:null; }
function route(){ var id=hashId(); if($("lb").open) $("lb").close(); if($("toc").open) $("toc").close();
  if(id) return apply(id); if(history.state&&history.state.v==="overview") return apply("overview");
  if(location.hash&&!/^#(debug|edit)$/.test(location.hash)) history.replaceState(null,"",location.pathname+location.search);     /* a story that does not exist */
  cover(); }
window.addEventListener("popstate",route);

$("next").addEventListener("click",function(){ go(this._to); });
$("prev").addEventListener("click",function(){ if(this._to) go(this._to); });
$("show").addEventListener("click",function(){ open=true; fold(); $("title").focus({preventScroll:true}); });
$("close").addEventListener("click",close);
function close(){ if(!open) return; open=false; fold(); $("show").focus({preventScroll:true}); }
$("over").addEventListener("click",function(){ go("overview"); $("stories").focus({preventScroll:true}); });
$("stories").addEventListener("click",function(){ openToc(this); });
$("all").addEventListener("click",function(){ openToc(this); });
$("enter").addEventListener("click",function(){ go(MAIN[0],{focus:true}); });

/* ---------- the list of stories ---------- */
var tocFrom=null;
function buildToc(){ var box=$("toclist"), q=el("div",null,"quick"), ol=el("ol");
  function link(id,num){ var a=el("a"); a.href="#"+id; a.setAttribute("data-id",id); if(num!=null){ a.appendChild(el("span",num)); var w=el("div"); w.appendChild(el("b",name(id))); if(byId[id].sub) w.appendChild(el("small",byId[id].sub)); a.appendChild(w); } else a.textContent=name(id);
    a.addEventListener("click",function(e){ if(e.metaKey||e.ctrlKey||e.shiftKey) return; e.preventDefault(); tocFrom=null; $("toc").close(); go(id,{focus:true}); }); return a; }
  box.appendChild(el("h3",T.quick)); S.QUICK.forEach(function(id){ q.appendChild(link(id)); }); box.appendChild(q);
  MAIN.forEach(function(id){ var li=el("li"); li.appendChild(link(id,two(byId[id].stop))); var xs=extras(id); if(xs.length){ var ul=el("ul"); xs.forEach(function(x){ var l=el("li"); l.appendChild(link(x.id,T.extra)); ul.appendChild(l); }); li.appendChild(ul); } ol.appendChild(li); });
  box.appendChild(ol); $("tocx").setAttribute("aria-label",T.close); $("toctext").textContent=T.read; $("lite").textContent=T.lite; $("lite").title=T.liteNote; $("toccredit").textContent=S.CREDIT.en; }
function openToc(from){ closePick(); tocFrom=from||$("stories"); Array.prototype.forEach.call($("toclist").querySelectorAll("ol a"),function(a){ var on=a.getAttribute("data-id")===cur&&entered; a.setAttribute("aria-current",String(on)); });
  $("toc").showModal(); $("toclist").scrollTop=0; var c=$("toclist").querySelector('[aria-current="true"]'); if(c) c.scrollIntoView({block:"center"}); (c||$("tocx")).focus({preventScroll:true}); rest(); }
$("tocx").addEventListener("click",function(){ $("toc").close(); });
$("toc").addEventListener("close",function(){ if(tocFrom&&tocFrom.offsetParent!==null) tocFrom.focus({preventScroll:true}); tocFrom=null; rest(); });
$("toc").addEventListener("click",function(e){ if(e.target===this) this.close(); });
$("lite").addEventListener("click",function(){ var on=this.getAttribute("aria-pressed")!=="true"; setLite(on); try{ on?localStorage.setItem("mir-lite","1"):localStorage.removeItem("mir-lite"); }catch(e){} });
function setLite(on){ $("lite").setAttribute("aria-pressed",String(on)); if(window.__world) window.__world.lite(on); }
function lite(){ return $("lite").getAttribute("aria-pressed")==="true"; }
/* while a dialog covers the world nothing has to be drawn */
function rest(){ clips(); if(window.__world) window.__world.rest($("lb").open||$("toc").open); }

/* ---------- a group of markers: a short list of names ---------- */
var pickFrom=null;
function openPick(ids,title,from){ closePick(); var p=$("pick"); pickFrom=from; p.textContent=""; p.setAttribute("aria-label",title); p.appendChild(el("b",title));
  ids.forEach(function(id){ var b=btn(null,function(){ closePick(); go(id,{focus:true}); }); b.appendChild(el("span",byId[id].stop!=null?String(byId[id].stop):"+")); b.appendChild(document.createTextNode(name(id))); p.appendChild(b); });
  p.hidden=false; if(from) from.setAttribute("aria-expanded","true"); var r=from?from.getBoundingClientRect():{left:0,right:0,top:0,bottom:0}, A=area(), w=p.offsetWidth, h=p.offsetHeight, x=(r.left+r.right)/2-w/2, y=r.bottom+4; if(y+h>A.b-8) y=r.top-4-h;
  p.style.left=Math.max(8,Math.min(A.r-w-8,x))+"px"; p.style.top=Math.max(8,Math.min(Math.max(A.b,window.innerHeight*.5)-h-8,y))+"px"; p.querySelector("button").focus({preventScroll:true}); }
function closePick(back){ var p=$("pick"); if(p.hidden) return; p.hidden=true; if(pickFrom){ pickFrom.setAttribute("aria-expanded","false"); if(back&&pickFrom.offsetParent!==null) pickFrom.focus({preventScroll:true}); } pickFrom=null; }
document.addEventListener("pointerdown",function(e){ if(!$("pick").hidden&&!$("pick").contains(e.target)&&!(pickFrom&&pickFrom.contains(e.target))) closePick(); },true);

/* ---------- the big photo ---------- */
var lb={id:null,i:0,from:null,y:0};
function lbShow(){ var list=photosOf(lb.id), p=list[lb.i], im=$("lbi"), v=$("lbv"), n=list.length, alt=(p.alt&&p.alt.en)||"", c=capOf(p);
  $("lbt").textContent=name(lb.id)+" · "+kind(p)+(n>1?" "+(lb.i+1)+" "+T.of+" "+n:""); $("lbc").textContent=c?c+(alt?". "+alt:""):alt;
  /* here a clip has its controls and its sound */
  if(p.video){ im.hidden=true; im.removeAttribute("src"); v.hidden=false; v.poster=p.poster; v.src=p.src; v.setAttribute("aria-label",alt); if(!still()){ var pl=v.play(); if(pl&&pl.catch) pl.catch(function(){}); } }
  else { v.pause(); v.removeAttribute("src"); v.load(); v.hidden=true; im.hidden=false; im.src=p.src; im.alt=alt; }
  $("lbp").style.visibility=$("lbn").style.visibility=n<2?"hidden":""; }
function openLb(id,i,from){ lb={id:id,i:i,from:from,y:$("body").scrollTop}; $("lb").showModal(); lbShow(); $("lbx").focus({preventScroll:true}); history.pushState({v:id,lb:1},"",location.href); rest(); }
function lbStep(d){ var n=photosOf(lb.id).length; if(n<2) return; lb.i=(lb.i+d+n)%n; lbShow(); }
$("lb").addEventListener("close",function(){ $("lbv").pause(); $("lbv").removeAttribute("src"); $("lbv").load(); $("lbi").removeAttribute("src");
  if(history.state&&history.state.lb) history.back();
  if(lb.id===cur&&open){ if(lb.i!==shot){ shot=lb.i; strip.scrollTo({left:shot*strip.clientWidth,behavior:"auto"}); mark(); } $("body").scrollTop=lb.y; var b=strip.children[shot]&&strip.children[shot].querySelector("button"); if(b) b.focus({preventScroll:true}); } rest(); });
$("lbx").addEventListener("click",function(){ $("lb").close(); }); $("lbp").addEventListener("click",function(){ lbStep(-1); }); $("lbn").addEventListener("click",function(){ lbStep(1); });
$("lbm").addEventListener("click",function(e){ if(e.target===this) $("lb").close(); });
(function(){ var d=null; $("lbm").addEventListener("pointerdown",function(e){ d=e.isPrimary&&e.target!==$("lbv")?{x:e.clientX,y:e.clientY}:null; }); $("lbm").addEventListener("pointercancel",function(){ d=null; });
  $("lbm").addEventListener("pointerup",function(e){ if(!d) return; var x=e.clientX-d.x, y=e.clientY-d.y; d=null; if(Math.abs(x)>50&&Math.abs(x)>Math.abs(y)*1.6) lbStep(x<0?1:-1); }); })();

/* ---------- keys ---------- */
window.addEventListener("keydown",function(e){
  if(e.altKey||e.ctrlKey||e.metaKey||e.defaultPrevented) return; var t=e.target;
  if($("lb").open){ if(t===$("lbv")) return; if(e.key==="ArrowRight"){ lbStep(1); e.preventDefault(); } else if(e.key==="ArrowLeft"){ lbStep(-1); e.preventDefault(); } return; }
  if($("toc").open||!entered) return;
  if(e.key==="Escape"){ if(!$("pick").hidden) closePick(true); else if(exp){ exp=false; fit(); } else close(); return; }
  if(!$("pick").hidden){ if(e.key==="ArrowDown"||e.key==="ArrowUp"){ var bs=Array.prototype.slice.call($("pick").querySelectorAll("button")), i=bs.indexOf(document.activeElement); bs[(i+(e.key==="ArrowDown"?1:-1)+bs.length)%bs.length].focus(); e.preventDefault(); } return; }
  if($("shots").contains(t)&&strip.children.length>1&&(e.key==="ArrowRight"||e.key==="ArrowLeft")){ goShot(shot+(e.key==="ArrowRight"?1:-1)); var b=strip.children[shot].querySelector("button"); if(t!==$("shl")&&t!==$("shr")) b.focus({preventScroll:true}); e.preventDefault(); return; }
  if(e.key==="ArrowRight"){ go($("next")._to); e.preventDefault(); }
  else if(e.key==="ArrowLeft"){ if(!$("prev").hidden) go($("prev")._to); e.preventDefault(); }
});
window.addEventListener("pointermove",function(e){ if(e.pointerType==="mouse") B.classList.add("mouse"); },{once:true,passive:true});

/* ---------- the 3D world: start, wait, fail ---------- */
var booted=false, slowT=0;
function boot(){ if(booted) return; booted=true; status();
  import(new URL(ME.getAttribute("data-world"),document.baseURI).href).catch(function(e){ if(window.console) console.warn("3D world:",e&&e.message); fail(); }); }
function fail(){ if(failed||all) return; failed=true; B.classList.add("no3d"); $("gl").classList.remove("on"); $("load").classList.add("done"); $("enter").hidden=true; $("totext").style.cssText="background:var(--lamp);border-color:var(--lamp);color:#1b1408;font-weight:600"; status(); }
function status(k){ var n=$("note"), show=null, a=el("a",T.readNow); a.href=$("read").href; var again=btn(T.retry,function(){ location.reload(); });
  if(k==="lost"){ failed=true; $("gl").classList.remove("on"); B.classList.add("no3d"); show=[T.lost,again,a]; }
  else if(failed) show=[B.classList.contains("lost")?T.lost:T.fail,again,a];
  else if(k==="slow") show=[T.slow,btn(T.lite,function(){ setLite(true); n.hidden=true; }),a];
  else if(entered&&!ready) show=[T.loading,a];
  if(k==="lost") B.classList.add("lost");
  n.hidden=!show||(!entered&&!failed); if(!n.hidden){ n.textContent=""; show.forEach(function(x){ n.appendChild(typeof x==="string"?el("span",x):x); }); } }

window.__ui={
  ITEMS:ITEMS, GROUPS:S.GROUPS, EDIT:EDIT, SHOT:SHOT,
  title:name, area:area, chapter:chapter,
  photo:function(id){ return photosOf(id)[0]||null; },
  pick:function(id,focus){ closePick(); go(id,{focus:focus}); },
  group:openPick, closePick:closePick,
  state:function(){ return {cur:cur,open:open,entered:entered,lite:lite()}; },
  stable:function(){ (entered?$("stories"):$("enter")).focus({preventScroll:true}); },
  progress:function(key,frac){ $("bar").style.transform="scaleX("+Math.max(0,Math.min(1,frac)).toFixed(3)+")"; },
  ready:function(k){ if(failed) return; if(k==="first"){ ready=true; $("gl").classList.add("on"); $("load").classList.add("done"); setTimeout(function(){ if(!failed) $("stage").style.background="#cdbfc2"; },700); status(); } else all=true; },
  lost:function(){ status("lost"); }, fail:fail, slow:function(){ if(entered&&!lite()) status("slow"); }
};

/* ---------- start ---------- */
measure(); buildToc(); $("stage").inert=!SHOT;        /* on the entry screen the world is only a picture */
$("stories").textContent=T.stories; $("over").textContent=T.overview; $("read").textContent=T.readShort; $("all").textContent=""; $("all").appendChild(document.createTextNode(T.all)); $("all").appendChild(el("small",T.allNote));
$("enter").textContent=T.enter; $("totext").textContent=T.read; $("iown").textContent=S.INTRO.en; $("iown").hidden=!S.INTRO.en; $("icredit").textContent=S.CREDIT.en;
$("shl").setAttribute("aria-label",T.prevItem); $("shr").setAttribute("aria-label",T.nextItem); $("lbp").setAttribute("aria-label",T.prevItem); $("lbn").setAttribute("aria-label",T.nextItem); $("lbx").setAttribute("aria-label",T.close);
try{ if(localStorage.getItem("mir-lite")) $("lite").setAttribute("aria-pressed","true"); }catch(e){}
window.addEventListener("resize",function(){ measure(); fit(); closePick(); strip.scrollLeft=shot*strip.clientWidth; });
if(window.ResizeObserver) new ResizeObserver(moved3d).observe(panel);
if(SHOT){ B.classList.add("shot"); entered=true; boot(); }
else { if(hashId()){ apply(hashId()); } else if(location.hash) route(); if(!SAVE) boot(); }
})();
