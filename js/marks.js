/* ============================================================
   МИР ТААЛАЯ. Где стоят метки на экране.
   Чистая функция без 3D и без DOM: получает точки на экране, отдаёт кнопки, которые не перекрываются.
   Порядок: тесная группа (стол, полка...) становится одной меткой; остальные чуть раздвигаются;
   если места всё равно нет, соседи честно объединяются в одну метку со списком.
   Проверка: node tools/test/run.mjs marks
   ============================================================ */
(function(g){
"use strict";
var ZONE=44, GAP=6;                 /* кнопка 44 x 44 и свободное место между кнопками, CSS-пиксели */
var NEAR=ZONE+GAP, KEEP=NEAR+12;    /* ближе NEAR метки сливаются, а расходятся только дальше KEEP: так они не мигают */
var SHIFT=26;                       /* дальше от своего предмета метка не отходит */

function gap(a,b){ return Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y)); }
function together(a,b,was){ var i,j; for(i=0;i<a.ids.length;i++) for(j=0;j<b.ids.length;j++) if(was[a.ids[i]]&&was[a.ids[i]]===was[b.ids[j]]) return true; return false; }
function clampIn(n,A){ var m=ZONE/2+2;
  n.x=Math.min(n.ax+SHIFT,Math.max(n.ax-SHIFT,n.x)); n.y=Math.min(n.ay+SHIFT,Math.max(n.ay-SHIFT,n.y));
  n.x=Math.min(A.r-m,Math.max(A.l+m,n.x)); n.y=Math.min(A.b-m,Math.max(A.t+m,n.y)); }

/* pts: [{id,x,y}], area: {l,t,r,b} свободная часть экрана, groups: [[имя,[id,id]]], order: id по порядку,
   prev: прошлый ответ (для устойчивости), cur: открытая история, она не прячется в свою группу,
   far: общий план, каждая группа стоит одной меткой */
function layout(pts,area,groups,order,prev,cur,far){
  var m=ZONE/2+2, by={}, was={}, old={}, nodes=[], used={}, i, j, k;
  (prev||[]).forEach(function(n){ old[n.key]=n; if(n.ids.length>1) n.ids.forEach(function(id){ was[id]=n.key; }); });
  pts.forEach(function(p){ if(p.x>=area.l+m&&p.x<=area.r-m&&p.y>=area.t+m&&p.y<=area.b-m) by[p.id]=p; });
  function node(ids,name){ var ps=ids.map(function(id){ return by[id]; }).filter(Boolean), x=0, y=0; ps.forEach(function(p){ x+=p.x; y+=p.y; }); x/=ps.length; y/=ps.length;
    ids=order.filter(function(id){ return ids.indexOf(id)>=0; }); return {key:ids.join("+"),ids:ids,name:name||null,ax:x,ay:y,x:x,y:y}; }
  /* 1. группы по смыслу */
  groups.forEach(function(gr){ var ids=gr[1].filter(function(id){ return by[id]&&id!==cur; }), tight=!!far&&ids.length>1;
    for(i=0;i<ids.length;i++) for(j=i+1;j<ids.length;j++) if(gap(by[ids[i]],by[ids[j]])<(was[ids[i]]&&was[ids[i]]===was[ids[j]]?KEEP:NEAR)) tight=true;
    if(tight){ nodes.push(node(ids,gr[0])); ids.forEach(function(id){ used[id]=1; }); } });
  order.forEach(function(id){ if(by[id]&&!used[id]) nodes.push(node([id])); });
  /* 2. раздвинуть, а если не вышло, объединить самую близкую пару; и так, пока есть хоть одно касание */
  for(var guard=0;guard<20;guard++){
    nodes.forEach(function(n){ var o=old[n.key]; n.x=n.ax+(o?(o.x-o.ax)*.9:0); n.y=n.ay+(o?(o.y-o.ay)*.9:0); clampIn(n,area); });
    for(k=0;k<40;k++){ var moved=false;
      for(i=0;i<nodes.length;i++) for(j=i+1;j<nodes.length;j++){ var a=nodes[i], b=nodes[j], dx=b.x-a.x, dy=b.y-a.y, ox=NEAR+.5-Math.abs(dx), oy=NEAR+.5-Math.abs(dy); if(ox<=0||oy<=0) continue;
        moved=true; var fa=a.ids[0]===cur?0:b.ids[0]===cur?1:.5, sx=dx<0||(dx===0&&i%2)?-1:1, sy=dy<0?-1:1;
        if(ox<=oy){ a.x-=sx*ox*fa; b.x+=sx*ox*(1-fa); } else { a.y-=sy*oy*fa; b.y+=sy*oy*(1-fa); } clampIn(a,area); clampIn(b,area); }
      if(!moved) break; }
    var best=null, bd=1e9;
    for(i=0;i<nodes.length;i++) for(j=i+1;j<nodes.length;j++){ var A=nodes[i], B=nodes[j], stick=together(A,B,was), d=Math.max(Math.abs(A.ax-B.ax),Math.abs(A.ay-B.ay));
      if(gap(A,B)<NEAR-.01||(stick&&d<KEEP)){ if(d<bd){ bd=d; best=[i,j]; } } }
    if(!best) break;
    var p=nodes[best[0]], q=nodes[best[1]]; nodes.splice(best[1],1); nodes.splice(best[0],1,node(p.ids.concat(q.ids)));
  }
  return nodes.sort(function(a,b){ return order.indexOf(a.ids[0])-order.indexOf(b.ids[0]); });
}
g.MARKS={layout:layout,ZONE:ZONE,GAP:GAP};
})(typeof self!=="undefined"?self:this);
