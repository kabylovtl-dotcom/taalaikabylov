/* ============================================================
   МИР ТААЛАЯ. Общие данные для index.html и text.html.
   Здесь всё, что читает посетитель: тексты, фото, вступление.
   lvr правит только этот файл.
   ============================================================ */
(function(){
"use strict";

/* ---------- ФОТО ----------
   Фото можно дать ЛЮБОМУ предмету. Ключ совпадает с id предмета, у предмета 0, 1 или до 3 фото.

   Самый простой способ: положи файл в папку photos/ и впиши его имя в кавычках:

     fusor: ["photos/fusor-1.jpg"],
     yurt:  ["photos/yurt-1.jpg", "photos/yurt-2.jpg"],

   Годятся jpg, png, webp и короткие ролики mp4 (играют без звука по кругу; рядом нужен кадр
   с тем же именем и .jpg, например photos/alevels-1.mp4 и photos/alevels-1.jpg).
   Первое фото предмета ещё и стоит маленьким отпечатком в самом мире.

   Полная запись, если нужна подпись (обе формы можно смешивать):

   { src: "photos/fusor-1.webp",
     date: "2025",                      // как на снимке; можно не писать
     kind: "screenshot",                // или "cover"; без него это обычное фото
     caption: { ru: "", en: "" },       // коротко, только факт; можно не писать
     alt:     { ru: "", en: "" } }      // что на фото, для скринридера

   Если рядом лежит уменьшенная копия photos/fusor-1-800.webp (её делает tools/photos.mjs),
   сайт возьмёт её на телефоне. Если копии нет, возьмёт само фото. */
var PHOTOS={
  detective:[
    { src:"photos/detective-1.jpg", kind:"screenshot", alt:{ en:"A phone lock screen at 00:13. A message from Timur: Saw your drawing. Really cool. Did you draw it yourself?" } },
    { src:"photos/detective-2.jpg", kind:"screenshot", alt:{ en:"The chat with Timur in the game, with four possible answers. One of them is Stay silent" } }
  ],
  badges:[
    { src:"photos/badges-1.jpg", caption:{ en:"Tokyo" }, date:"2026", alt:{ en:"Me at the workshop table behind a nameplate, Kyrgyz Republic, next to two small Kyrgyz flags" } }
  ],
  table:[
    { src:"photos/table-1.jpg", alt:{ en:"Me at a workbench pointing at the steel fusor chamber, parts spread across the table" } }
  ],
  fusor:[
    { src:"photos/fusor-1.mp4", alt:{ en:"Violet glow and the star-shaped grid seen through the hole in the plywood" } },
    { src:"photos/fusor-2.jpg", alt:{ en:"The fusor: dark steel cylinder, glass plate, brass fitting with a clear hose, a spark at the edge" } },
    { src:"photos/fusor-3.jpg", alt:{ en:"Me and Arafat outside school" } }
  ],
  jet:[
    { src:"photos/jet-1.jpg", alt:{ en:"A silver jet engine on a blue toy car, on a table outside the school" } }
  ],
  drone:[
    { src:"photos/drone-1.jpg", alt:{ en:"ESP32 and a GPS module on a breadboard next to a laptop showing 5 satellites and a 3D fix, coordinates hidden" } }
  ],
  toolbox:[],
  alevels:[],
  carpenter:[],
  psych:[],
  blanket:[],
  yurt:[
    { src:"photos/yurt-1.jpg", kind:"screenshot", alt:{ en:"The Flux Lab app in AR: magnetic field lines of a solenoid over a real desk" } },
    { src:"photos/yurt-2.mp4", alt:{ en:"The Flux Lab app: a beating heart placed in AR on a carpet, its pulse changed with a slider" } }
  ],
  circle:[
    { src:"photos/circle-1.jpg", alt:{ en:"Debating at a table covered with our green club flag" } },
    { src:"photos/circle-2.jpg", caption:{ en:"Union Cup" }, date:"2025", alt:{ en:"Our debate club with the green flag after a tournament" } },
    { src:"photos/circle-3.jpg", caption:{ en:"Probation Cup, Just4All (EU and UNODC)" }, alt:{ en:"Our debate club on stage with the green flag and a cup" } }
  ],
  wasys:[],
  shumkar:[
    { src:"photos/shumkar-1.jpg", alt:{ en:"Me and my dad in the mountains in winter" } }
  ],
  sled:[],
  page:[
    { src:"photos/page-1.jpg", kind:"cover", alt:{ en:"Cover of my manuscript, Mathematical Entanglement" } }
  ]
};

/* ---------- ВСТУПЛЕНИЕ НА ПЕРВОМ ЭКРАНЕ ----------
   Одна предметная строка от первого лица. Пустая строка на экране не показывается. */
var INTRO={ en:"I build things in Kyrgyzstan, from a phone game two classes have played to a physics lab that fits on a desk." };

/* Строка внизу первого экрана: как сделан сайт. */
var CREDIT={
  en:"I built this with AI coding tools. The facts, the photos and the choice of what to show are mine."
};

/* ---------- ТЕКСТЫ ----------
   id: ["Название", ["строка", "строка"], "пометка"]
   Строка со ссылкой пишется так: {t:"строка", link:["текст ссылки","https://..."]}
   Пометка мелким шрифтом не обязательна. */
var TEXT={
 en:{
  ui:{name:"Taalai Kabylov",tagline:"A workshop without walls",
      enter:"Explore in 3D",read:"Read the stories",all:"All stories",allNote:"12 chapters",
      stories:"Stories",overview:"Overview",readShort:"Read",
      hint:"Choose a marker or use Next.",hintMouse:"Drag to look around.",
      next:"Next",prev:"Back",backTo:"Back to",nextIs:"Next:",showStory:"Show story",close:"Close",closeStory:"Close the story",more:"Read more",less:"Show less",
      revisit:"Revisit a story",toWorkshop:"Back to the workshop",
      of:"of",extra:"Extra",alsoHere:"Also here",quick:"Good places to start",
      enlarge:"Enlarge",play:"Play",video:"video",photo:"photo",screenshot:"screenshot",cover:"cover",prevItem:"Previous item",nextItem:"Next item",
      group:"stories",loading:"Preparing the workshop\u2026",readNow:"Read now",
      fail:"The 3D view is not available here. Every story still opens.",lost:"The 3D view stopped. The stories still open.",retry:"Try 3D again",
      slow:"The 3D view is heavy for this device.",lite:"Lighter 3D",liteNote:"fewer plants and shadows",editHint:"photo goes here: PHOTOS.",
      open3d:"Explore in 3D",see3d:"See it in 3D",contents:"Contents",top:"Back to top"},
  items:{
   overview:["The workshop",[]],
   table:["The table",["Everything starts here. Usually in pieces."]],
   detective:["Digital Detective",["It's 00:13. A stranger likes your drawing. Do you reply?","A phone game about one night. Two classes have played it. The voice in the opening is my mother's."]],
   badges:["Two badges",[
     {t:"Tokyo, September 2026. A workshop at the foreign ministry, on stopping extremist groups from recruiting online.",link:["The workshop, on the ministry's site","https://www.mofa.go.jp/fp/is_sc/pagewe_000001_00433.html"]},
     {t:"Samarkand, April 2026. A forum on drugs. WASYS started there.",link:["The forum in Samarkand","https://samarkand.dfca.uz/"]}]],
   wasys:["WASYS",["A clear box, an ESP32 and a tiny pump. Made to sample sewage by district, to see where drug prevention is needed.","It is assembled. Getting into a sewer officially is the hard part. Still looking for a lab, too."],"The box in the scene is a model, not a photo."],
   fusor:["Fusor",["Built with Arafat. The transformer came from a dead microwave.","No neutrons yet."]],
   jet:["Jet engine",["Propane, an oil filter can, and a toy car for wheels. I was fifteen."]],
   drone:["Drone brain",["5 satellites, 3D fix locked. Small wins."]],
   toolbox:["Toolbox",["Half the tools are missing. Science Week, the other teams needed them more."]],
   alevels:["A-Levels",["My school had no A-Level classes. I had past papers and a lot of mistakes."]],
   carpenter:["The carpenter",["One of my letters is from him."]],
   psych:["Psychology corner",["Strong black tea. You don't have to talk."]],
   yurt:["Yurt lab",["Point the camera at a desk and the magnetic field of a coil appears above it.","Delta Yurt and Flux Lab. For schools that only have chalk."]],
   circle:["Debate",["Four teams, one podium. The green flag comes everywhere with us."]],
   shumkar:["The slope",["My dad put me on skis at five, before I could even hold my own mug. Shumkar started with him.","It is an app: where everyone is on the slope, and one SOS button."]],
   page:["The last page",["Poems, and a book about math. The last page is still empty."]]
  }
 }
};

/* Порядок тура. stop: глава из 12, parent: дополнение внутри главы (Next его пропускает).
   sub: короткое уточнение для оглавления. */
var ITEMS=[
 {id:"overview",stop:0},
 {id:"table",stop:1,sub:"where everything starts"},
 {id:"detective",stop:2,sub:"a phone game about one message"},
 {id:"badges",stop:3,sub:"Tokyo and Samarkand"},
 {id:"wasys",stop:4,sub:"a sewage sampler for drug prevention"},
 {id:"fusor",stop:5,sub:"built with Arafat"},
 {id:"jet",stop:6,sub:"propane and a toy car"},{id:"drone",parent:6,sub:"5 satellites"},{id:"toolbox",parent:6,sub:"half empty"},
 {id:"alevels",stop:7,sub:"past papers and mistakes"},{id:"carpenter",parent:7,sub:"one of my letters"},
 {id:"psych",stop:8,sub:"tea, no need to talk"},
 {id:"yurt",stop:9,sub:"Delta Yurt & Flux Lab"},
 {id:"circle",stop:10,sub:"four teams, one podium"},
 {id:"shumkar",stop:11,sub:"Shumkar, and my dad"},
 {id:"page",stop:12,sub:"Mathematical Entanglement"}
];
/* Быстрые входы в оглавлении. */
var QUICK=["detective","yurt","shumkar"];
/* Метки, которые на дальнем плане сливаются в одну: имя и что внутри. */
var GROUPS=[
 ["The table",["table","detective","badges"]],
 ["Workbench",["wasys","fusor"]],
 ["Shelf",["jet","drone","toolbox"]],
 ["Study corner",["alevels","carpenter"]],
 ["Tea corner",["psych","page"]]
];
/* Размеры картинок. Этот кусок пишет tools/build-text.mjs, руками не править. */
var MEDIA=/*build:media*/{"photos/detective-1.jpg":[739,1600,370],"photos/detective-2.jpg":[739,1600,370],"photos/badges-1.jpg":[1170,1040,800],"photos/table-1.jpg":[720,1120,514],"photos/fusor-1.mp4":[464,560],"photos/fusor-2.jpg":[1170,1690,554],"photos/fusor-3.jpg":[1280,960,800],"photos/jet-1.jpg":[1277,642,800],"photos/drone-1.jpg":[1053,590,800],"photos/yurt-1.jpg":[642,560,642],"photos/yurt-2.mp4":[384,848],"photos/circle-1.jpg":[1280,720,800],"photos/circle-2.jpg":[1280,960,800],"photos/circle-3.jpg":[1280,960,800],"photos/shumkar-1.jpg":[960,1280,600],"photos/page-1.jpg":[862,1424,484]}/*end:media*/;

function pickLang(){ return "en"; }   /* the site is in English only */
/* ?debug=1 в адресе; для debug и edit годится и #debug / #edit (так работает внутри встроенных просмотров) */
function flag(name){ var m=new RegExp("[?&]"+name+"=([^&#]*)").exec(location.search); if(m) return decodeURIComponent(m[1]); return location.hash==="#"+name?"1":null; }

/* короткая запись "photos/x.jpg" превращается в полную */
for(var k in PHOTOS) PHOTOS[k]=(PHOTOS[k]||[]).map(function(p){ p=typeof p==="string"?{src:p}:p;
  /* a short clip (.mp4) plays muted in a loop; its still frame lies next to it with the same name and .jpg */
  if(/\.mp4$/i.test(p.src)){ p.video=true; if(!p.poster) p.poster=p.src.replace(/\.mp4$/i,".jpg"); }
  var m=MEDIA[p.src]; if(m&&!p.w){ p.w=m[0]; p.h=m[1]; if(m[2]) p.sw=m[2]; }      /* sw: ширина уменьшенной копии -800 */
  return p; });

window.SITE={TEXT:TEXT,ITEMS:ITEMS,PHOTOS:PHOTOS,INTRO:INTRO,CREDIT:CREDIT,QUICK:QUICK,GROUPS:GROUPS,pickLang:pickLang,flag:flag,
  /* 800-пиксельная версия лежит рядом с тем же именем и суффиксом -800 */
  small:function(src){ return src.replace(/(\.\w+)$/,"-800$1"); },
  srcset:function(p){ return p.sw&&p.w&&p.sw<p.w?this.small(p.src)+" "+p.sw+"w, "+p.src+" "+p.w+"w":""; }};
})();
