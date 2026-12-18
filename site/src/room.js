// Pulse · Base: cuarto isométrico en pixel art que crece con tu progreso.
// Motor propio: cajas en 3D -> proyección isométrica 2:1 -> z-buffer -> luz por pixel
// (ventana con sombras, monitores, neón, luces) -> haz volumétrico -> posterizado con dithering -> contornos -> bloom.
(function(){
const R = window.PULSE_RPG; if (!R) return;
// Puente temporal de la migración (paso 1): datos y helpers del dashboard (app.ts).
const {D, esc, resolved, show, computeAchievements} = window.PulseApp;
const W = 240, H = 222, OX = 120, OY = 98, RM = 112, RH = 88;
const prj = (x,y,z) => [OX + x - y, OY + (x+y)/2 - z];
const BAY = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5].map(v => v/16 - .5);
const hash2 = (x,y) => { let h = (x*374761393 + y*668265263) | 0; h = Math.imul(h ^ (h>>>13), 1274126177); return ((h ^ (h>>>16)) >>> 0) / 4294967296; };
const RGB = {}; const rgb = h => RGB[h] || (RGB[h] = R.hex2rgb(R.toHex(h)));
const mix = R.mix;
const N3 = (x,y,z) => { const l = Math.hypot(x,y,z) || 1; return [x/l,y/l,z/l]; };
const NORM = [[0,0,1],[1,0,0],[0,1,0]];
const $ = id => document.getElementById(id);
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- desbloqueos de decoración ----------
const DECOR = [
  {id:"plant", lvl:3,  name:"Planta de escritorio"},
  {id:"lights",lvl:5,  name:"Luces de ambiente"},
  {id:"neon",  lvl:8,  name:"Letrero neón </>"},
  {id:"rack",  lvl:12, name:"Rack de servidores"},
  {id:"cat",   lvl:16, name:"Gato hacker"},
  {id:"holo",  lvl:20, name:"Holograma"},
];
const WIN = {x0:24, x1:58, z0:34, z1:74};
const ROOM_KEY = "pulse.room";
const ROOM_OPTS = {
  view:  {label:"Ventana", opts:[{id:"neon",name:"Ciudad neón"},{id:"bosque",name:"Bosque con lluvia",req:{lvl:4}},{id:"matrix",name:"Lluvia de código",req:{puz:3}},{id:"synth",name:"Atardecer synthwave",req:{lvl:6}},{id:"orbita",name:"Estación en órbita",req:{lvl:10}}]},
  wall:  {label:"Pared",   opts:[{id:"ladrillo",name:"Ladrillo"},{id:"panel",name:"Panel liso",req:{lvl:2}},{id:"madera",name:"Madera",req:{ach:5}},{id:"concreto",name:"Concreto",req:{lvl:7}},{id:"circuitos",name:"Circuitos",req:{lvl:11}}]},
  floor: {label:"Piso",    opts:[{id:"madera",name:"Duela"},{id:"alfombra",name:"Alfombra",req:{lvl:2}},{id:"concreto",name:"Concreto pulido",req:{lvl:7}},{id:"datacenter",name:"Piso de data center",req:{lvl:12}}]},
  lamp:  {label:"Lámpara", opts:[{id:"acento",name:"Del tema"},{id:"roja",name:"Roja",req:{ach:3}},{id:"cian",name:"Cian",req:{lvl:5}},{id:"verde",name:"Verde",req:{puz:1}}]},
};
const reqOk = (r, c, won) => !r || (r.lvl ? c.level >= r.lvl : r.ach ? won >= r.ach : c.solved.length >= r.puz);
const reqTxt = r => r.lvl ? `nivel ${r.lvl}` : r.ach ? `${r.ach} logros` : `${r.puz} reto${r.puz>1?"s":""}`;
function roomPrefs(c, won){
  let saved = {}; try { saved = JSON.parse(localStorage.getItem(ROOM_KEY)) || {}; } catch(e){}
  const out = {}; for (const [k,g] of Object.entries(ROOM_OPTS)){ const o = g.opts.find(o => o.id === saved[k]); out[k] = o && reqOk(o.req,c,won) ? o.id : g.opts[0].id; } return out;
}
const WIN_LIGHT = {neon:null, bosque:"#8fa3c8", matrix:"#5dff94", synth:"#ff8fc8", orbita:"#bfe3ff"};
const ACTS = {type:"tecleando", stretch:"estirándose", sip:"tomando café", think:"pensando en el bug", window:"viendo por la ventana", cat:"acariciando al gato", sleep:"dormido en el escritorio"};

// ---------- escena ----------
function buildScene(c, P, L, ach, O){
  const boxes = [], lights = [], hot = [];
  const has = id => c.level >= DECOR.find(d => d.id === id).lvl || (id === "rack" && c.equip.rig && c.equip.rig.rarity === 3);
  const T = s => c.equip[s] ? c.equip[s].rarity : -1;
  const box = (x0,x1,y0,y1,z0,z1,mat,o={}) => { const b = {x0,x1,y0,y1,z0,z1,mat,...o}; boxes.push(b); return b; };
  const flat = col => () => [rgb(col)];
  const tip = (b, html) => { b.tip = html; };

  // paleta
  const wall = mix(mix(P.bg,"#ffffff",.24), P.acc2, .12), wallDk = mix(wall,"#000000",.25), rim = mix(wall,"#ffffff",.35);
  const wood = mix("#8a5a3e", P.bg, .15), woodDk = mix(wood,"#000000",.35);
  const furn = mix("#3a2a2e", P.bg, .2), metal = "#3a4058", dark = "#14151f";
  const skin = R.SKINS[L.skin] || R.SKINS[1], hair = mix(R.HAIRS[L.hair] === "accent" ? P.acc : (R.HAIRS[L.hair] || R.HAIRS[0]), "#8a90b8", .18);
  const shirt = ["#7680a8","#56608c","#6a5470","#34457a"][T("body")] || "#6a7398";

  // cuarto: piso, paredes (con borde superior claro), zoclo
  box(-6,RM,-6,RM,-6,0,(p,f) => {
    if (f) return [rgb(mix(wood,"#000000",.55))];
    if (O.room.floor === "alfombra"){ const cp = mix(mix(P.acc2,P.bg,.72),"#000000",.15); return [rgb(mix(cp,"#000000",hash2(Math.floor(p.x*2),Math.floor(p.y*2))*.14))]; }
    if (O.room.floor === "concreto"){ const cc = mix("#7d818c",P.bg,.45), seam = (p.x % 28) < .5 || (p.y % 28) < .5;
      return [rgb(seam ? mix(cc,"#000000",.3) : mix(cc,"#000000",hash2(Math.floor(p.x*1.5),Math.floor(p.y*1.5))*.1 + hash2(Math.floor(p.x/28),Math.floor(p.y/28))*.06))]; }
    if (O.room.floor === "datacenter"){ const tc = mix("#9aa0b2",P.bg,.5), u = p.x % 14, v = p.y % 14, edge = u < .6 || v < .6, perf = hash2(Math.floor(p.x/14),Math.floor(p.y/14)) > .55 && (u % 2) < .7 && (v % 2) < .7 && u > 2 && v > 2 && u < 12 && v < 12;
      return [rgb(edge ? mix(tc,"#000000",.45) : perf ? mix(tc,"#000000",.35) : tc)]; }
    const plank = Math.floor(p.y/9), seam = (p.y % 9) < .6, off = hash2(plank,3)*30, joint = ((p.x + off) % 34) < .6;
    const v = .88 + hash2(plank, Math.floor((p.x+off)/34))*.24;
    return [rgb(seam||joint ? woodDk : mix(wood, "#000000", 1-v))];
  });
  const wallMat = side => (p,f,b) => {
    if (f === 0) return [rgb(rim)];
    if ((side === "L" && f === 2) || (side === "R" && f === 1)) return [rgb(wallDk)];
    if (p.z < 5) return [rgb(mix(furn,"#000000",.2))];                       // zoclo
    const u = side === "L" ? p.y : p.x, ws = O.room.wall;
    if (ws === "panel"){ const seam = (u % 16) < .5 || Math.abs(p.z - 30) < .4; return [rgb(seam ? mix(wall,"#000000",.18) : (p.z < 30 ? mix(wall,"#000000",.06) : wall))]; }
    if (ws === "madera"){ const ww = mix("#7a5440",P.bg,.25), pl = Math.floor(p.z/4), seam = (p.z % 4) < .45, gr = hash2(pl, Math.floor((u + hash2(pl,1)*20)/22));
      return [rgb(seam ? mix(ww,"#000000",.35) : mix(ww,"#000000",gr*.16))]; }
    if (ws === "concreto"){ const cc = mix("#8a8d96",P.bg,.4), hole = ((u % 14) - 7)**2 + ((p.z % 14) - 7)**2 < 1.1, n = hash2(Math.floor(u*2),Math.floor(p.z*2));
      return [rgb(hole ? mix(cc,"#000000",.45) : mix(cc,"#000000",n*.08 + (Math.floor(p.z/14) % 2 ? .04 : 0)))]; }
    if (ws === "circuitos"){ const cu = Math.floor(u/6), cz = Math.floor(p.z/6), hu = (p.z % 6) < .5 && hash2(cu,cz) > .5, vu = (u % 6) < .5 && hash2(cu+50,cz) > .55, pad = (u % 6) < 1.3 && (p.z % 6) < 1.3 && hash2(cu,cz+9) > .7;
      if (hu || vu || pad) return [rgb(mix(P.acc,"#000000",.35)), rgb(mix(P.acc,"#000000",.78))];
      return [rgb(mix(mix(P.bg,"#ffffff",.1),"#000000",hash2(cu,cz+3)*.05))]; }
    const brick = (Math.floor(p.z/5) % 2 ? 6 : 0);
    const mortar = (p.z % 5) < .5 || ((u + brick) % 12) < .5;
    return [rgb(mortar ? mix(wall,"#000000",.12) : mix(wall,"#000000", hash2(Math.floor((u+brick)/12), Math.floor(p.z/5))*.08))];
  };
  box(-6,0,-6,RM,0,RH,wallMat("L"));
  box(0,RM,-6,0,0,RH,wallMat("R"));

  // tapete
  const rugA = mix(P.acc, P.bg, .55), rugB = mix(P.acc2, P.bg, .45);
  box(28,86,30,98,0,.6,p => {
    const ex = Math.min(p.x-28, 86-p.x), ey = Math.min(p.y-30, 98-p.y), e = Math.min(ex,ey);
    if (e < 2) return [rgb(rugB)];
    if (e < 3) return [rgb(mix(rugB,"#000000",.4))];
    const d = (Math.abs((p.x-57)) + Math.abs(p.y-64)) % 10;
    return [rgb(d < 1.2 ? rugB : mix(rugA,"#000000", (e < 6 ? .15 : 0)))];
  }, {flat:true});

  // ventana con cortinas (pared derecha, y=0)
  box(WIN.x0-2,WIN.x1+2,0,4,WIN.z0-3,WIN.z0,flat(mix(wood,"#ffffff",.1)));                   // repisa
  const frame = flat(mix(furn,"#000000",.2));
  box(WIN.x0-1,WIN.x1+1,0,1.5,WIN.z1,WIN.z1+1.5,frame); box(WIN.x0-1.5,WIN.x0,0,1.5,WIN.z0,WIN.z1,frame); box(WIN.x1,WIN.x1+1.5,0,1.5,WIN.z0,WIN.z1,frame);
  box((WIN.x0+WIN.x1)/2-.75,(WIN.x0+WIN.x1)/2+.75,0,1.5,WIN.z0,WIN.z1,frame);
  box(WIN.x0,WIN.x1,0,.4,WIN.z0,WIN.z1,() => [[8,10,20]],{anim:"window"});
  const curtain = mix(P.acc2,"#000000",.5);
  const curtainMat = p => [rgb(mix(curtain,"#000000", (Math.sin(p.x*1.6)*.5+.5)*.35))];
  box(WIN.x0-9,WIN.x0-2,0,4,WIN.z0-8,WIN.z1+6,curtainMat); box(WIN.x1+2,WIN.x1+9,0,4,WIN.z0-8,WIN.z1+6,curtainMat);
  box(WIN.x0-11,WIN.x1+11,1.5,3,WIN.z1+6,WIN.z1+7.5,flat(woodDk));

  // repisas de trofeos (logros) + librero (retos)
  const SX = [74,83,92,101], SZ = [42,58,74];
  SZ.forEach(z => box(69,106,0,8,z-2,z,flat(mix(wood,"#ffffff",.05))));
  ach.forEach((a,i) => {
    const sx = SX[i%4], sz = SZ[2 - Math.floor(i/4)];
    if (!a.won) return;
    const kind = i % 3, gold = rgb(["#e0af68","#c9ccd6","#e0af68"][kind]), crystal = rgb(P.acc);
    const m = kind === 1 && i > 5 ? () => [crystal] : () => [gold];
    const parts = [box(sx-2.5,sx+2.5,2,6,sz,sz+1.5,flat("#2a2430"))];
    if (kind === 2){ parts.push(box(sx-2.5,sx+2.5,2,3,sz+1.5,sz+9,flat("#2a2430"))); parts.push(box(sx-1.5,sx+1.5,3,3.4,sz+2.5,sz+8,m)); }
    else { parts.push(box(sx-.6,sx+.6,3.4,4.6,sz+1.5,sz+3.5,m)); parts.push(box(sx-2.2,sx+2.2,2.2,5.8,sz+3.5,sz+9,m,{shiny:true,round:1.8})); }
    parts.forEach(b => tip(b, `<b>${esc(a.title)}</b><br>${esc(a.desc)}<br><span style="opacity:.7">logro desbloqueado</span>`));
  });
  const shelfBody = box(69,106,0,13,0,26,(p,f) => {
    if (f !== 2) return [rgb(furn)];
    const u = p.x - 71, v = p.z - 3;
    if (u < 0 || u > 33 || v < 0 || v > 20 || (v > 9.5 && v < 11)) return [rgb(furn)];
    const row = v < 10 ? 1 : 0, k = Math.floor(u / 3.6), idx = row*9 + k;
    if (k > 8 || (u % 3.6) > 3.2) return [rgb(mix(furn,"#000000",.6))];
    if (!c.solved.includes(idx)) return [rgb(mix(furn,"#000000",.6))];
    const cols = [P.acc, P.acc2, "#9ece6a", "#e0af68", "#f7768e", "#7dcfff"], top = (v % 10.5) > 8.6 - hash2(idx,2)*2;
    return [rgb(top ? mix(furn,"#000000",.6) : mix(cols[idx % 6], "#000000", .25))];
  });
  tip(shelfBody, `<b>Librero de retos</b><br>${c.solved.length} de 18 libros · cada reto de terminal resuelto agrega uno`);

  // escritorio contra la pared izquierda (x=0)
  const desk = mix("#4a2f2f", P.bg, .25);
  box(0,24,40,88,27,30,flat(desk)); [[19,22,41,44],[19,22,84,87]].forEach(([a,b2,y0,y1]) => box(a,b2,y0,y1,0,27,flat(mix(desk,"#000000",.3))));
  box(1,5,41,44,0,27,flat(mix(desk,"#000000",.3)));
  const screens = [];
  const screen = (x0,y0,y1,z0,z1) => { const b = box(x0,x0+2,y0,y1,z0,z1,(p,f) => {
      if (f === 1 && p.y > y0+1 && p.y < y1-1 && p.z > z0+1 && p.z < z1-1) return [[0,0,0], null, "screen"];
      return [rgb("#1c1e2b")]; }, {screen:true}); screens.push(b);
    lights.push({x:x0+12, y:(y0+y1)/2, z:(z0+z1)/2, c:rgb(P.acc), i:.9, r:26}); return b; };
  const rig = T("rig");
  let rigName = "Laptop vieja";
  if (rig <= 0){ box(8,17,56,70,30,31,flat("#2a2d3c")); screen(6,56,70,31,41); }
  if (rig === 1){ box(4,8,61,66,30,36,flat(metal)); screen(6,45,83,36,53); }
  if (rig >= 2){ [[42,57],[58,73],[74,87]].forEach(([a,b2],k) => { box(3,7,(a+b2)/2-1.5,(a+b2)/2+1.5,30,35,flat(metal)); screen(6,a,b2,35 + (k===1?2:0),49 + (k===1?2:0)); }); }
  if (c.equip.rig) rigName = c.equip.rig.name;
  screens.forEach(s => tip(s, `<b>${esc(rigName)}</b><br>${lastTicketTip()}`));
  // teclado / mouse / taza
  const hands = T("hands");
  if (hands >= 1){ const kb = box(13,18,56,72,30,31.2,(p,f) => f === 0 && ((p.y % 2) < 1.2) && ((p.x % 2) < 1.2) ? [rgb(hands===3 ? P.acc2 : "#8a90a8"), hands===3 ? rgb(P.acc2) : null] : [rgb(hands===3 ? mix(P.acc2,"#000",.5) : "#1f2230")]);
    tip(kb, `<b>${esc(c.equip.hands.name)}</b><br>de ${esc(c.equip.hands.from)}`); if (hands === 3) lights.push({x:22,y:64,z:34,c:rgb(P.acc2),i:.4,r:10}); }
  else box(13,17,57,71,30,30.8,flat("#4a4e60"));
  box(14,17,75,78,30,31,flat(hands === 0 ? "#c9ccd6" : "#2a2d3c"));
  const acc = T("acc");
  const mugMat = (p,f) => [rgb(acc ? (p.z > (O.pose === "sip" ? 49 : 38) ? "#c9ccd6" : P.acc) : "#d8d8e0")];
  if ((acc === 0 || acc === 1) && O.pose !== "sip"){ const mug = box(17,21,80,84,30,acc ? 41 : 35,(p,f) => [rgb(acc ? (p.z > 38 ? "#c9ccd6" : P.acc) : "#d8d8e0")],{round:2});
    tip(mug, `<b>${esc(c.equip.acc.name)}</b><br>de ${esc(c.equip.acc.from)}`); }
  if (acc === 3){ const k = box(0,1,30,34,48,56,() => [rgb(P.warn), rgb(mix(P.warn,"#000",.4))]); tip(k, `<b>${esc(c.equip.acc.name)}</b><br>acceso root`); lights.push({x:4,y:32,z:52,c:rgb(P.warn),i:.5,r:10}); }

  // lámpara de lava (ilumina de lado al personaje)
  const lava = {acento:mix(P.acc2, P.bad, .35), roja:"#ff4d5e", cian:"#4de8ff", verde:"#5dff7a"}[O.room.lamp];
  box(16,20,83,87,30,32,flat(metal)); box(16.5,19.5,83.5,86.5,32,40,() => [rgb(lava), rgb(lava)],{lava:true,round:1.5}); box(16,20,83,87,40,41.5,flat(metal));
  boxes[boxes.length-2].tip = "<b>Lámpara de lava</b><br>cambia su color en Personalizar cuarto";
  lights.push({x:24,y:86,z:37,c:rgb(lava),i:1.1,r:22});
  // silla
  const chair = mix("#23263a", P.bg, .1);
  box(31,39,60,68,1,3,flat(dark)); box(34,36,63,65,3,16,flat(metal)); box(28,41,57,71,16,20,flat(chair),{round:2}); box(40,42.5,58.5,69.5,21,33,flat(chair),{round:1.2}); box(40.5,42,63,65,18,21,flat(metal));

  // personaje: la pose depende de la actividad
  const S = flat(skin), Hr = flat(hair), Sh = flat(shirt), Pa = flat("#3c4262"), Sho = flat(dark);
  const style = L.style, head = T("head"), pose = O.pose;
  const headAt = (cx, cy, z0, face) => {
    const fx = face === "-x", back = p => fx ? p.x > cx + 1.5 : p.y > cy + 1.5;
    box(cx-2,cx+2,cy-2,cy+2,z0-2,z0,S);                                                           // cuello
    const hb = box(cx-4.25,cx+4.25,cy-4.5,cy+4.5,z0,z0+9.5,(p,f) => {
      if (head === 3 || !(f === 0 || p.z > z0 + 7 || back(p))) return [rgb(skin)];
      return [rgb(style === 2 ? mix(hair,skin,.5) : hair)]; },{round:3.5});
    if (fx) box(cx-1,cx+1,cy+4.5,cy+5.5,z0+3,z0+6,S); else box(cx+4.25,cx+5.25,cy-1,cy+1,z0+3,z0+6,S);   // oreja
    if (style === 1 && head !== 3) fx ? box(cx+2,cx+6,cy-6,cy+6,z0-10,z0+9,Hr) : box(cx-6,cx+6,cy+2,cy+6,z0-10,z0+9,Hr);
    if (style !== 2 && head !== 3 && head !== 0) fx ? box(cx-3.75,cx+4.75,cy-5,cy+5,z0+8,z0+11,Hr,{round:3.8}) : box(cx-5,cx+5,cy-3.75,cy+4.75,z0+8,z0+11,Hr,{round:3.8});
    if (head === 0){ const red = flat("#a83a41"), brim = flat("#6e2229");
      if (fx){ box(cx-4.5,cx+5.5,cy-5.5,cy+5.5,z0+8,z0+12,red); box(cx-8.5,cx-4.5,cy-5,cy+5,z0+8,z0+9,brim); }
      else { box(cx-5.5,cx+5.5,cy-4.5,cy+5.5,z0+8,z0+12,red); box(cx-5,cx+5,cy-8.5,cy-4.5,z0+8,z0+9,brim); } }
    if (head === 1){ const led = (p,f) => (fx ? f === 2 : f === 1) && p.z > z0+4 && p.z < z0+5.5 ? [rgb(P.acc),rgb(P.acc)] : [rgb(dark)];
      if (fx){ box(cx-1.5,cx+1.5,cy-6,cy+6,z0+10,z0+12.5,flat(dark)); box(cx-2.5,cx+2.5,cy+5,cy+7,z0+1,z0+8,led); box(cx-2.5,cx+2.5,cy-7,cy-5,z0+1,z0+8,flat(dark)); }
      else { box(cx-6,cx+6,cy-1.5,cy+1.5,z0+10,z0+12.5,flat(dark)); box(cx+5,cx+7,cy-2.5,cy+2.5,z0+1,z0+8,led); box(cx-7,cx-5,cy-2.5,cy+2.5,z0+1,z0+8,flat(dark)); } }
    if (head === 2){ const vis = () => [rgb(P.acc2), rgb(P.acc2)];
      fx ? box(cx-6.25,cx-3.75,cy-6,cy+6,z0+3,z0+6.5,vis) : box(cx-6,cx+6,cy-6.25,cy-3.75,z0+3,z0+6.5,vis);
      lights.push({x: fx ? cx-9 : cx, y: fx ? cy : cy-9, z:z0+5, c:rgb(P.acc2), i:.5, r:10}); }
    if (head === 3){ const stripe = p => fx ? Math.abs(p.y-cy) < .6 : Math.abs(p.x-cx) < .6;
      box(cx-5,cx+5.5,cy-6,cy+6,z0+2,z0+13,(p,f) => f === 0 && stripe(p) ? [rgb(P.acc),rgb(P.acc)] : [rgb(metal)],{shiny:true}); }
    return hb;
  };
  let headB;
  const seated = ["type","stretch","sip","think"].includes(pose);
  if (seated || pose === "sleep"){
    box(14,22,60,68,0,3,Sho); box(18,22,60,68,3,20,Pa); box(20,36,59,69,20,25,Pa);                // piernas
  }
  if (seated){
    box(29,38,57,71,25,40,Sh,{round:3});
    headB = headAt(32.75,64,42,"-x");
    // brazo izquierdo (lejano): siempre al teclado salvo al estirarse
    if (pose === "stretch"){ box(30,34,56,59.5,38,52,Sh,{round:1.4}); box(30.5,33.5,56.5,59,52,54.5,S); box(30,34,68.5,72,38,52,Sh,{round:1.4}); box(30.5,33.5,69,71.5,52,54.5,S); }
    else { box(27,34,56,59.5,30,40,Sh,{round:1.5}); box(17,28,58.5,62,30,33,Sh,{round:1.4}); box(27,34,68.5,72,30,40,Sh,{round:1.5}); }
    if (pose === "type") box(17,28,66,69.5,30,33,Sh,{round:1.4});
    if (pose === "sip"){ box(25,29,67,70.5,33,44,Sh,{round:1.4}); const m = box(23,27,65.5,69.5,42,T("acc") === 1 ? 52 : 47,mugMat,{round:1.5}); tip(m, `<b>${esc(c.equip.acc ? c.equip.acc.name : "Café")}</b><br>pausa de café`); }
    if (pose === "think"){ box(26,30,66,69.5,33,43,Sh,{round:1.4}); box(26,29,63.5,66.5,42,44.5,S); }
  } else if (pose === "sleep"){
    box(24,36,57,71,25,37,Sh,{round:3}); box(11,27,58,70,30,33.5,Sh,{round:2});
    headB = headAt(21,64,33,"-x");
  } else {
    const cat = pose === "cat", cx = cat ? 88 : 42, cy = cat ? 22 : 15;
    box(cx-3.5,cx-.5,cy-2,cy+3,0,2,Sho); box(cx+.5,cx+3.5,cy-2,cy+3,0,2,Sho);                       // zapatos
    box(cx-3,cx-.5,cy-2,cy+2,2,22,Pa); box(cx+.5,cx+3,cy-2,cy+2,2,22,Pa);                            // piernas
    box(cx-4.5,cx+4.5,cy-4,cy+4,22,38,Sh,{round:3});                                                // torso
    box(cx-6.5,cx-4.5,cy-3,cy+3,24,37,Sh,{round:1}); box(cx-6.5,cx-4.5,cy-2,cy+1,22,24,S);           // brazo izq.
    if (cat){ box(cx+4.5,cx+7,cy-14,cy+2,31,33.5,Sh,{round:1}); box(cx+4.5,cx+7,cy-16,cy-14,31,33,S); }
    else { box(cx+4.5,cx+6.5,cy-3,cy+3,24,37,Sh,{round:1}); box(cx+4.5,cx+6.5,cy-2,cy+1,22,24,S); }
    headB = headAt(cx,cy,40,"-y");
  }
  tip(headB, `<b>${esc(window.PULSE?.user || "Tú")}</b> · nivel ${c.level} · ${ACTS[pose]}<br>${esc(c.title)} · ${c.xp.toLocaleString("es-MX")} XP`);

  // pared izquierda: pósters de títulos
  const posterSlots = [[4,17,66],[20,33,66],[4,17,50],[20,33,50],[4,17,34],[20,33,34],[94,107,66],[94,107,50]];
  R.TITLES.forEach(([lvl, name], i) => {
    if (c.level < lvl) return;
    const [y0,y1,z0] = posterSlots[i], col = [P.acc, P.acc2, "#9ece6a", "#e0af68", "#f7768e", "#7dcfff", P.acc, P.acc2][i];
    const b = box(0,1.2,y0,y1,z0,z0+12,(p,f) => {
      if (f !== 1) return [rgb(furn)];
      const u = p.y - y0, v = p.z - z0;
      if (u < .8 || u > 12.2 || v < .8 || v > 11.2) return [rgb(mix(furn,"#ffffff",.15))];
      const gx = Math.floor((u-.8)/2.3), gy = Math.floor((v-2.2)/1.8), gxx = gx > 2 ? 4-gx : gx;          // identicon simétrico
      if (v > 2.2 && v < 11 && gx >= 0 && gx < 5 && hash2(i*7+gxx, gy) > .45) return [rgb(col), rgb(mix(col,"#000",.55))];
      return [rgb(mix(P.bg,"#000000",.3))];
    });
    tip(b, `<b>Título: ${esc(name)}</b><br>desbloqueado en nivel ${lvl}`);
  });

  // decoración por nivel
  if (has("plant")){ box(5,13,5,13,0,9,flat("#9c5a3c"),{round:4}); const leaf = mix("#3d7a4a", P.bg, .15);
    for (let k=0;k<26;k++){ const lx = 3 + hash2(k,1)*11, ly = 3 + hash2(k,2)*11, lz = 9 + hash2(k,3)*20; box(lx,lx+2.5,ly,ly+2.5,lz,lz+1.4,flat(mix(leaf,"#9ece6a",hash2(k,4)*.4)),{tip:"<b>Planta de escritorio</b><br>desbloqueada en nivel 3"}); } }
  if (has("neon")){ lights.push({x:6,y:64,z:68,c:rgb(P.acc2),i:.85,r:24}); }
  if (has("rack")){ const rk = box(0,12,94,110,0,46,(p,f) => f===1 && (p.z % 4) < .7 ? [rgb("#05060c")] : [rgb("#161a2a")]); tip(rk, "<b>Rack de servidores</b><br>desbloqueado en nivel 12 o con el rig legendario"); lights.push({x:16,y:102,z:24,c:rgb(P.good),i:.35,r:14}); }
  if (has("cat")){ const cat = flat("#15151c");
    [box(84,94,4,10,26,31,cat), box(80,85,5,10,28,34,cat), box(80,81.5,5,6.5,34,36,cat), box(80,81.5,8.5,10,34,36,cat)].forEach(b => tip(b, "<b>Gato hacker</b><br>desbloqueado en nivel 16 · no toca el teclado (casi)")); }
  if (has("holo")){ const pj = box(76,84,38,46,0,3,flat(metal)); tip(pj, "<b>Holograma</b><br>desbloqueado en nivel 20"); lights.push({x:80,y:42,z:18,c:rgb(P.acc2),i:.5,r:20}); }
  if (has("lights")) [[0,10],[0,30],[0,52],[0,74],[0,96],[16,0],[40,0],[64,0],[88,0]].forEach(([x,y]) => lights.push({x:x+3,y:y+3,z:78,c:rgb(P.warn),i:.18,r:16}));

  lights.push({x:56,y:56,z:120,c:rgb(mix(P.acc,"#ffffff",.6)),i:.18,r:200});
  lights.push({x:52,y:92,z:62,c:rgb(mix(P.acc2,"#ffffff",.35)),i:.75,r:30});   // contraluz que separa al personaje   // relleno muy suave
  return {boxes, lights, has, screens, rig, hands, head, room:O.room, pose:O.pose};
}
function lastTicketTip(){
  try { const t = [...resolved].sort((a,b) => b.closed - a.closed)[0]; return t ? `último cierre: ${esc(t.id)}<br><span style="opacity:.7">${esc(t.name.slice(0,60))}</span>` : "aún sin tickets cerrados"; } catch(e){ return ""; }
}

// ---------- render estático ----------
function rasterize(boxes){
  const n = W*H, D = new Float32Array(n).fill(-1e9), PX = new Float32Array(n), PY = new Float32Array(n), PZ = new Float32Array(n), F = new Uint8Array(n), B = new Int16Array(n).fill(-1);
  const NX = new Float32Array(n), NY = new Float32Array(n), NZ = new Float32Array(n);
  const put = (bi,fid,x,y,z,nx,ny,nz) => { const sx = Math.floor(OX + x - y), sy = Math.floor(OY + (x+y)/2 - z);
    if (sx < 0 || sy < 0 || sx >= W || sy >= H) return; const k = sy*W + sx, d = x+y+z;
    if (d > D[k]){ D[k]=d; PX[k]=x; PY[k]=y; PZ[k]=z; F[k]=fid; B[k]=bi; NX[k]=nx; NY[k]=ny; NZ[k]=nz; } };
  const rounded = (b, bi) => {             // caja con aristas verticales redondeadas
    const r = Math.min(b.round, (b.x1-b.x0)/2, (b.y1-b.y0)/2), cx0 = b.x0+r, cx1 = b.x1-r, cy0 = b.y0+r, cy1 = b.y1-r;
    for (let x=b.x0+.25; x<b.x1; x+=.5) for (let y=b.y0+.25; y<b.y1; y+=.5){ const qx = Math.max(cx0,Math.min(cx1,x)), qy = Math.max(cy0,Math.min(cy1,y)); if (Math.hypot(x-qx,y-qy) <= r) put(bi,0,x,y,b.z1,0,0,1); }
    const per = []; const seg = (x0,y0,x1,y1,nx,ny) => { const L = Math.hypot(x1-x0,y1-y0), k = Math.max(1, Math.ceil(L/.4)); for (let i=0;i<k;i++){ const t=(i+.5)/k; per.push([x0+(x1-x0)*t, y0+(y1-y0)*t, nx, ny]); } };
    const arc = (cx,cy,a0) => { const k = Math.max(2, Math.ceil(r*Math.PI/2/.35)); for (let i=0;i<k;i++){ const a = a0 + (i+.5)/k*Math.PI/2; per.push([cx+Math.cos(a)*r, cy+Math.sin(a)*r, Math.cos(a), Math.sin(a)]); } };
    seg(cx0,b.y1,cx1,b.y1,0,1); arc(cx1,cy1,0); seg(b.x1,cy0,b.x1,cy1,1,0); arc(cx1,cy0,-Math.PI/2); arc(cx0,cy1,Math.PI/2);
    for (const [x,y,nx,ny] of per){ if (nx + ny < -.2) continue; const fid = Math.abs(nx) > Math.abs(ny) ? 1 : 2; for (let z=b.z0+.25; z<b.z1; z+=.5) put(bi,fid,x,y,z,nx,ny,0); }
  };
  const face = (bi, fid, fn, a0,a1,b0,b1) => {
    const na = Math.max(1, Math.ceil((a1-a0)/.5)), nb = Math.max(1, Math.ceil((b1-b0)/.5));
    for (let i=0;i<na;i++){ const u = a0 + (i+.5)*(a1-a0)/na;
      for (let j=0;j<nb;j++){ const v = b0 + (j+.5)*(b1-b0)/nb, [x,y,z] = fn(u,v), sx = Math.floor(OX + x - y), sy = Math.floor(OY + (x+y)/2 - z);
        if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
        const k = sy*W + sx, d = x+y+z, nn = NORM[fid]; if (d > D[k]){ D[k]=d; PX[k]=x; PY[k]=y; PZ[k]=z; F[k]=fid; B[k]=bi; NX[k]=nn[0]; NY[k]=nn[1]; NZ[k]=nn[2]; } } } };
  boxes.forEach((b,bi) => {
    if (b.round) return rounded(b, bi);
    face(bi,0,(u,v)=>[u,v,b.z1], b.x0,b.x1,b.y0,b.y1);
    if (!b.flat){ face(bi,1,(u,v)=>[b.x1,u,v], b.y0,b.y1,b.z0,b.z1); face(bi,2,(u,v)=>[u,b.y1,v], b.x0,b.x1,b.z0,b.z1); }
  });
  return {D,PX,PY,PZ,F,B,NX,NY,NZ};
}
function occluded(px,py,pz,qx,qy,qz,solids){
  const dx=qx-px, dy=qy-py, dz=qz-pz;
  for (const b of solids){
    let t0 = .02, t1 = .98;
    for (const [o,d,lo,hi] of [[px,dx,b.x0,b.x1],[py,dy,b.y0,b.y1],[pz,dz,b.z0,b.z1]]){
      if (Math.abs(d) < 1e-9){ if (o < lo || o > hi){ t0 = 2; break; } continue; }
      let a = (lo-o)/d, c = (hi-o)/d; if (a > c){ const s=a; a=c; c=s; }
      if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) break;
    }
    if (t0 <= t1) return true;
  }
  return false;
}
function shade(scene, P){
  const {boxes, lights} = scene, G = rasterize(boxes), {D,PX,PY,PZ,F,B,NX,NY,NZ} = G;
  const img = new ImageData(W,H), d = img.data, em = new ImageData(W,H), e = em.data;
  const Ld = N3(.3,1,-.62), winCol = rgb(WIN_LIGHT[scene.room.view] || mix("#9fb8ff", P.acc, .35)), amb = rgb(mix(mix(P.bg,"#ffffff",.25), P.acc, .15));
  const solids = boxes.filter((b,i) => i > 2 && !b.flat && !(b.y1 <= .5 && b.anim));
  const inShaft = (x,y,z) => { if (y < 0) return false; const t = y/Ld[1], qx = x - Ld[0]*t, qz = z - Ld[2]*t; return qx > WIN.x0 && qx < WIN.x1 && qz > WIN.z0 && qz < WIN.z1; };
  const anim = {window:[], screen:[]}, LV = 15;
  for (let i=0;i<W*H;i++){
    const bi = B[i]; if (bi < 0) continue;
    const b = boxes[bi], x = PX[i], y = PY[i], z = PZ[i], f = F[i], n = [NX[i],NY[i],NZ[i]];
    const [al, emi, an0] = b.mat({x,y,z}, f, b), an = an0 || (f === 2 && b.anim);
    if (an){ anim[an].push(i); continue; }
    let lr = amb[0]/255*.78, lg = amb[1]/255*.78, lb = amb[2]/255*.8;
    if (f === 0) { lr *= 1.12; lg *= 1.12; lb *= 1.12; }
    // ventana: luz con sombras
    const ndl = -(n[0]*Ld[0] + n[1]*Ld[1] + n[2]*Ld[2]);
    if (ndl > 0 && inShaft(x,y,z)){ const t = y/Ld[1]; if (!occluded(x,y,z, x-Ld[0]*t, 0.5, z-Ld[2]*t, solids)){ const k = ndl*.95; lr += winCol[0]/255*k; lg += winCol[1]/255*k; lb += winCol[2]/255*k; } }
    for (const l of lights){ const dx=l.x-x, dy=l.y-y, dz=l.z-z, dist=Math.hypot(dx,dy,dz)||1, nl=(n[0]*dx+n[1]*dy+n[2]*dz)/dist; if (nl <= 0) continue;
      const a = l.i*nl/(1 + (dist*dist)/(l.r*l.r)); lr += l.c[0]/255*a; lg += l.c[1]/255*a; lb += l.c[2]/255*a; }
    let r = al[0]*lr, g = al[1]*lg, bb = al[2]*lb;
    if (b.shiny){ const s = Math.max(0, ndl) * (inShaft(x,y,z) ? 1 : .3); r += 120*s; g += 120*s; bb += 120*s; }
    // haz volumétrico: marcha hacia la cámara
    let haze = 0; for (let s=1.5, k=0; k<60; k++, s+=2.2){ const hx=x+s, hy=y+s, hz=z+s; if (hx>RM||hy>RM||hz>RH) break; if (inShaft(hx,hy,hz)) haze++; }
    if (haze){ const hk = Math.min(.5, haze*.022); r += winCol[0]*hk; g += winCol[1]*hk; bb += winCol[2]*hk; }
    if (emi){ r += emi[0]*.9; g += emi[1]*.9; bb += emi[2]*.9; e[i*4]=emi[0]; e[i*4+1]=emi[1]; e[i*4+2]=emi[2]; e[i*4+3]=255; }
    const dt = BAY[(Math.floor(i/W)%4)*4 + (i%W)%4]*.6, q = v => Math.max(0, Math.min(255, Math.floor(v/255*LV + dt + .5)/LV*255));
    d[i*4] = q(r); d[i*4+1] = q(g); d[i*4+2] = q(bb); d[i*4+3] = 255;
  }
  // contornos: pixel detrás de un borde más cercano se oscurece
  const out = new Uint8ClampedArray(d);
  for (let y=1;y<H-1;y++) for (let x=1;x<W-1;x++){ const i = y*W+x; if (B[i] < 0) continue;
    if (D[i-1] - D[i] > 5 || D[i-W] - D[i] > 5 || D[i+1] - D[i] > 5 || D[i+W] - D[i] > 5 || B[i-1] < 0 || B[i+1] < 0 || B[i-W] < 0 || B[i+W] < 0){ out[i*4]*=.5; out[i*4+1]*=.5; out[i*4+2]*=.58; } }
  d.set(out);
  // neón en la pared (emisivo pintado sobre la pared)
  if (scene.has("neon")){ const glyph = ["..#.....#.....#..",".#.....#.......#.","#.....#.........#",".#...#.........#.","..#.#.........#.."];
    glyph.forEach((row,gy) => [...row].forEach((ch,gx) => { if (ch !== "#") return; const [sx,sy] = prj(.5, 55 + gx*1.6, 72 - gy*1.6); for (let k=0;k<2;k++){ const px = Math.floor(sx) - k, py = Math.floor(sy) + (k?1:0), i = py*W+px; if (B[i] !== 0 && B[i] !== 1) continue; const col = rgb(P.acc2), hi = rgb(mix(P.acc2,"#ffffff",.45)); d[i*4]=hi[0]; d[i*4+1]=hi[1]; d[i*4+2]=hi[2]; e[i*4]=col[0]; e[i*4+1]=col[1]; e[i*4+2]=col[2]; e[i*4+3]=255; } })); }
  return {img, em, G, anim};
}

// ---------- animación ----------
const cv0 = document.createElement("canvas"); cv0.width = W; cv0.height = H;
const ev = document.createElement("canvas"); ev.width = W; ev.height = H;
const small = document.createElement("canvas"); small.width = W/4|0; small.height = H/4|0;
const small2 = document.createElement("canvas"); small2.width = W/8|0; small2.height = H/8|0;
const outCv = document.createElement("canvas"); outCv.width = W; outCv.height = H;
let cache = {key:null}, timer = null, frame = 0, hotspots = [];

function city(x, z, t, P){
  const col = Math.floor(x/3.4), h = 8 + hash2(col,5)*22 + (hash2(col,6) > .8 ? 10 : 0), zz = z - WIN.z0;
  const rain = hash2(Math.floor(x*1.5 - zz*.45), Math.floor(zz*.9 + t*1.7)) > .955;
  if (zz < h){
    const wx = Math.floor(x/1.2), wz = Math.floor(zz/1.6), lit = hash2(wx,wz) > .6 && (x % 1.2) > .5 && (zz % 1.6) > .7;
    const blink = hash2(wx, wz + Math.floor(t/30)) > .97;
    let c = rgb(mix(mix(P.bg,"#000000",.2), P.acc2, .12 + hash2(col,9)*.1));
    if (lit && !blink) c = rgb(hash2(wx,wz+9) > .5 ? "#e0af68" : P.acc);
    if (zz > h - .8 && hash2(col,8) > .7) c = rgb(t % 16 < 8 ? P.bad : mix(P.bg,"#000",.35));
    return rain ? c.map(v => v*.7 + 60) : c;
  }
  const k = Math.min(1, (zz - h)/26), sky = rgb(mix(mix(P.acc2, P.bg, .35), mix(P.bg,"#000000",.4), k));
  const mx = WIN.x0 + 26, mz = WIN.z1 - 9, md = Math.hypot(x - mx, z - mz);
  if (md < 3.2) return rgb(md < 2.4 ? "#e8e6f0" : "#9aa0c0");
  return rain ? sky.map(v => v*.6 + 70) : sky;
}

function windowView(kind, x, z, t, P){
  const zz = z - WIN.z0, Wd = WIN.x1 - WIN.x0, Hh = WIN.z1 - WIN.z0, mid = WIN.x0 + Wd/2;
  if (kind === "bosque"){
    const flash = (t % 150) < 2, rain = hash2(Math.floor(x*1.5 - zz*.35), Math.floor(zz*.8 + t*2)) > .93;
    let c = rgb(mix(flash ? "#c8d0f0" : "#2e3954", "#0b0f1a", Math.min(1, zz/40)));
    const tree = (off, sp, h0, hv, salt) => { const cx = Math.floor((x+off)/sp), dx = ((x+off) % sp) - sp/2, h = h0 + hash2(cx,salt)*hv; return zz < h*(1 - Math.abs(dx)/(sp*.55)); };
    if (tree(2.5, 5, 16, 12, 3)) c = rgb(flash ? "#3a4560" : "#1a2333");
    if (tree(0, 4, 6, 11, 7)) c = rgb("#090c14");
    if (zz < 4 && (Math.floor(t/3) + Math.floor(x)) % 7 === 0 && hash2(Math.floor(x/4),11) > .6) c = rgb("#e0af68");   // ventanita de una cabaña
    return rain ? c.map(v => v*.6 + 75) : c;
  }
  if (kind === "matrix"){
    const ci = Math.floor(x/1.4), sp = .5 + hash2(ci,1)*1.1, len = 8 + hash2(ci,2)*18, hd = (t*sp + hash2(ci,3)*200) % (Hh + len), k = hd - (WIN.z1 - z);
    if (k >= 0 && k < len && hash2(ci, Math.floor(z/1.4) + Math.floor(t/7)) > .3){ const a = 1 - k/len; return k < 1.5 ? [210,255,220] : [0, 50 + 190*a, 30 + 60*a]; }
    return [0, 7, 2];
  }
  if (kind === "synth"){
    const hz = 12;
    if (zz < hz){ const dep = 1/(hz - zz + .7), gz = ((dep*28 - t*.05) % 1 + 1) % 1 < .16, gx = Math.abs(((x - mid) * dep * 2.4) % 1) < .12;
      return (gz || gx) ? rgb("#ff4fd8") : rgb("#1a0b2e"); }
    const sz = zz - (hz + 8), r = Math.hypot(x - mid, sz);
    if (r < 9.5 && !(sz < 1 && ((zz + t*.04) % 2.6) < .9)) return rgb(mix("#ffd25e", "#ff3f8e", Math.min(1, Math.max(0, (9 - sz)/18))));
    const sky = rgb(mix("#ff6fae", "#1c0b3a", Math.min(1, (zz - hz)/24)));
    return hash2(Math.floor(x*1.3), Math.floor(z*1.3)) > .985 && zz > 26 ? [255,230,255] : sky;
  }
  if (kind === "orbita"){
    const cx = WIN.x0 + Wd*.35, cz = WIN.z0 - 32, d = Math.hypot(x - cx, z - cz), R0 = 46;
    if (d < R0){ const band = hash2(Math.floor((z - cz)/2.5), 3)*.35, shadow = Math.max(0, (x - cx)/R0)*.7;
      return rgb(mix(mix("#2b6cb0", "#46c7b0", band + ((t + Math.floor(x*2)) % 200 < 2 ? .5 : 0)), "#05070d", shadow)); }
    if (d < R0 + 1.4) return rgb("#bfe6ff");
    if (d < R0 + 5) return rgb(mix("#3b6fb0", "#04050b", (d - R0)/5));
    const sx = WIN.x0 + ((t*.25) % Wd), sat = Math.abs(x - sx) < .8 && Math.abs(z - (WIN.z1 - 7)) < .6;
    if (sat) return t % 8 < 4 ? [255,90,90] : [230,230,240];
    return hash2(Math.floor(x*1.3), Math.floor(z*1.3)) > .975 ? (hash2(Math.floor(x*1.3), Math.floor(t/5)) > .2 ? [220,225,255] : [90,90,120]) : [4,5,12];
  }
  return city(x, z, t, P);
}

// actividad del personaje: cambia cada ~10 s; de noche se duerme
function activity(t, seatedOnly){
  const hr = new Date().getHours();
  if (hr >= 23 || hr < 6) return "sleep";
  const slot = Math.floor(t / 90); if (slot === 0) return "type";
  const c = cache.c, mug = c && c.equip.acc && c.equip.acc.rarity <= 1;
  const list = [["type",5],["stretch",1],[mug ? "sip" : "think",1.5]];
  if (!seatedOnly){ list.push(["window",1.6]); if (c && c.level >= 16) list.push(["cat",1.2]); }
  let r = hash2(slot, 77) * list.reduce((a,[,w]) => a + w, 0);
  for (const [id,w] of list){ if ((r -= w) <= 0) return id; } return "type";
}

function ensure(){
  const c = R.compute(), L = R.look(), css = getComputedStyle(document.documentElement), cv = n => R.toHex(css.getPropertyValue(n).trim() || "#7aa2f7");
  const P = {acc:cv("--accent"), acc2:cv("--accent-2"), warn:cv("--warn"), good:cv("--good"), bad:cv("--bad"), bg:cv("--bg")};
  const ach = typeof computeAchievements === "function" ? computeAchievements().A : [];
  const won = ach.filter(a => a.won).length, room = roomPrefs(c, won);
  const key = JSON.stringify([L, Object.entries(c.equip).map(([k,x]) => [k,x.rarity]), P, c.level, c.solved, ach.map(a => a.won), room]);
  if (cache.key !== key) cache = {key, P, c, L, ach, won, room, poses:{}};
}
function poseData(pose){
  if (!cache.poses[pose]){ const scene = buildScene(cache.c, cache.P, cache.L, cache.ach, {pose, room:cache.room}); cache.poses[pose] = {scene, ...shade(scene, cache.P)}; }
  return cache.poses[pose];
}
// precalcula las demás poses en ratos libres para que el cambio no se trabe
function warmPoses(){
  const todo = ["stretch","sip","think","window","cat","sleep"].filter(p => !cache.poses[p]);
  if (!todo.length) return;
  const idle = window.requestIdleCallback || (f => setTimeout(f, 60));
  idle(() => { poseData(todo[0]); warmPoses(); });
}
function drawBase(){
  const v = $("v-base"); if (!v) return;
  ensure();
  if (!v.querySelector("#baseCv")) {
    v.innerHTML = `<section class="grid base-grid">
      <div class="card base-card"><h2>mi base</h2><canvas id="baseCv" width="${W}" height="${H}" aria-label="Tu cuarto en pixel art"></canvas>
        <p class="sub"><span id="baseAct"></span> · Pasa el mouse sobre los objetos: tus logros, títulos, retos y equipo aparecen aquí conforme avanzas.</p></div>
      <div class="card"><h2>inventario de la base</h2><div id="baseList"></div></div></section>`;
    const cvs = $("baseCv");
    cvs.addEventListener("mousemove", ev2 => { const r = cvs.getBoundingClientRect(), x = (ev2.clientX - r.left) * W / r.width, y = (ev2.clientY - r.top) * H / r.height;
      const cur = cache.cur, i = Math.floor(y)*W + Math.floor(x), G = cur && cur.G, b = G && G.B[i] >= 0 ? cur.scene.boxes[G.B[i]] : null;
      if (b && b.tip){ showTip(ev2, b.tip); cvs.style.cursor = "help"; } else { hideTip(); cvs.style.cursor = ""; } });
    cvs.addEventListener("mouseleave", () => hideTip());
    $("baseList").addEventListener("click", e2 => { const b = e2.target.closest("button[data-rk]"); if (!b || b.disabled) return;
      let saved = {}; try { saved = JSON.parse(localStorage.getItem(ROOM_KEY)) || {}; } catch(e){}
      saved[b.dataset.rk] = b.dataset.rv; localStorage.setItem(ROOM_KEY, JSON.stringify(saved)); drawBase(); });
  }
  listBase(cache.c, cache.ach, poseData("type").scene);
  paint(activity(frame, false));
  warmPoses();
  clearInterval(timer);
  if (!REDUCED) timer = setInterval(() => { if (!v.classList.contains("active")) { clearInterval(timer); timer = null; return; } frame++; paint(activity(frame, false)); }, 110);
}

function paint(pose = "type"){
  if (!cache.c) return;
  const cur = cache.cur = poseData(pose), {img, em, G, anim, scene} = cur, {P, c} = cache, t = frame, ctx = outCv.getContext("2d");
  const act = $("baseAct"); if (act) act.textContent = `${window.PULSE?.user || "Tu personaje"} está ${ACTS[pose]}`;
  const work = new ImageData(new Uint8ClampedArray(img.data), W, H), d = work.data;
  const emw = new ImageData(new Uint8ClampedArray(em.data), W, H), e = emw.data;
  // ventana: ciudad + lluvia
  for (const i of anim.window){ const col = windowView(scene.room.view, G.PX[i], G.PZ[i], t, P), dt = BAY[(Math.floor(i/W)%4)*4 + (i%W)%4]*14;
    d[i*4]=col[0]+dt; d[i*4+1]=col[1]+dt; d[i*4+2]=col[2]+dt; d[i*4+3]=255; }
  // pantallas: código desplazándose
  const A = rgb(P.acc), A2 = rgb(P.acc2), GD = rgb(P.good), cols = [A, A2, GD, A];
  for (const i of anim.screen){ const b = scene.boxes[G.B[i]], u = G.PY[i] - b.y0 - 1, vz = b.z1 - 1 - G.PZ[i];
    const row = Math.floor(vz/1.6) , on = (vz % 1.6) < .9, ln = 2 + hash2(row + (t>>2), b.y0|0)*((b.y1-b.y0)-6), ind = hash2(row + (t>>2), 7) > .6 ? 2 : 0;
    let col = [6,8,16];
    if (on && u > ind && u < ind + ln){ col = cols[(row + (t>>2)) % 4]; e[i*4]=col[0]; e[i*4+1]=col[1]; e[i*4+2]=col[2]; e[i*4+3]=150; }
    if (row === Math.floor((t/3) % 12) && u < 2 && t % 6 < 3) col = [255,255,255];
    d[i*4]=col[0]*.95; d[i*4+1]=col[1]*.95; d[i*4+2]=col[2]*.95; d[i*4+3]=255; }
  cv0.getContext("2d").putImageData(work,0,0);
  ctx.imageSmoothingEnabled = false; ctx.clearRect(0,0,W,H); ctx.drawImage(cv0,0,0);
  const E = ev.getContext("2d"); E.putImageData(emw,0,0);
  const px = (x,y,col,a=1,glow=true) => { ctx.globalAlpha=a; ctx.fillStyle=col; ctx.fillRect(x,y,1,1); ctx.globalAlpha=1; if (glow){ E.globalAlpha=a; E.fillStyle=col; E.fillRect(x,y,1,1); E.globalAlpha=1; } };
  const at = (x,y,z) => prj(x,y,z).map(Math.floor);
  // manos tecleando
  const skin = mix(R.SKINS[R.look().skin] || R.SKINS[1], P.acc, .25);
  if (pose === "type") [[16,60],[16,66]].forEach(([x,y],k) => { const [sx,sy] = at(x,y,31.5 + ((t + k*2) % 4 < 2 ? .8 : 0)); ctx.fillStyle = skin; ctx.fillRect(sx,sy,2,1); });
  if (pose === "sleep") for (let k=0;k<3;k++){ const ph = ((t*.5 + k*9) % 27)/27, [zx,zy] = at(20, 66 + ph*4, 46 + ph*14); ctx.globalAlpha = 1 - ph; ctx.fillStyle = "#e6e8f5";
    const sz = k === 1 ? 3 : 2; ctx.fillRect(zx,zy,sz,1); ctx.fillRect(zx+sz-1,zy+1,1,1); ctx.fillRect(zx,zy+sz-1,sz,1); if (sz === 3) ctx.fillRect(zx+1,zy+1,1,1); ctx.globalAlpha = 1; }
  // luces de ambiente (guirnalda)
  if (scene.has("lights")){ for (let k=0;k<22;k++){ const s = k/21, onL = s < .5, u = (onL ? s*2 : (s-.5)*2), sag = Math.sin(u*Math.PI*3)*2.5;
      const [sx,sy] = onL ? at(.5, 4 + u*104, 82 - Math.abs(sag)) : at(4 + u*104, .5, 82 - Math.abs(sag));
      const col = (k + (t>>2)) % 5 === 0 ? "#ffffff" : P.warn; px(sx,sy,col,(k*7 + t) % 9 === 0 ? .5 : 1); } }
  // rack: LEDs
  if (scene.has("rack")) for (let z=3; z<44; z+=4) for (let k=0;k<4;k++){ const on = hash2(z*5+k, (t>>1) + k) > .45; if (!on) continue; const [sx,sy] = at(12.2, 97 + k*3, z); px(sx,sy,[P.good,P.acc,P.warn,P.good][(z+k)%4]); }
  // gato: ojos y cola
  if (scene.has("cat")){ if (t % 37 > 1 && pose !== "cat"){ const [ex,ey] = at(80,7,32.5); px(ex,ey,P.good); px(ex+2,ey+1,P.good); }
    const sw = Math.round(Math.sin(t*.25)*2); const [tx,ty] = at(94,8,27); ctx.fillStyle="#15151c"; ctx.fillRect(tx+1,ty-3+sw,1,4); ctx.fillRect(tx+2,ty-4+sw,1,2); }
  // holograma
  if (scene.has("holo")){ const [hx,hy] = at(80,42,4); for (let k=0;k<26;k++){ const a = k/26*Math.PI*2 + t*.12, rr = 6; const x = hx + Math.round(Math.cos(a)*rr), y = hy - 14 + Math.round(Math.sin(a)*rr*.45) + Math.round(Math.sin(a*2+t*.2)*2); px(x,y,P.acc2,.9); }
    ctx.globalAlpha=.12; ctx.fillStyle=P.acc2; ctx.beginPath(); ctx.moveTo(hx-1,hy); ctx.lineTo(hx-7,hy-14); ctx.lineTo(hx+7,hy-14); ctx.lineTo(hx+1,hy); ctx.fill(); ctx.globalAlpha=1; }
  // burbujas de la lámpara
  for (let k=0;k<3;k++){ const ph = ((t*.6 + k*5) % 16)/16, [bx,by] = at(19.6, 86.6 - k, 32.5 + ph*7); px(bx, by, mix(P.acc2,"#ffffff",.6), .9); }
  // polvo en el haz de luz
  for (let k=0;k<10;k++){ const s = (hash2(k,1)*80 + t*.35*(.5+hash2(k,2))) % 80, x = WIN.x0 + 4 + hash2(k,3)*(WIN.x1-WIN.x0-8) + s*.3, y = s, z = WIN.z0 + hash2(k,4)*30 - s*.62;
    if (z < 2) continue; const [sx,sy] = at(x,y,z); if (sx<0||sy<0||sx>=W||sy>=H) continue; const i = sy*W+sx; if (G.D[i] > x+y+z) continue; px(sx,sy,"#ffffff",.35 + .3*((t+k)%3===0),false); }
  // destello del cursor en la última línea
  // bloom: blur barato reduciendo y ampliando
  const s1 = small.getContext("2d"), s2 = small2.getContext("2d");
  s1.clearRect(0,0,small.width,small.height); s1.imageSmoothingEnabled = true; s1.drawImage(ev,0,0,small.width,small.height);
  s2.clearRect(0,0,small2.width,small2.height); s2.imageSmoothingEnabled = true; s2.drawImage(ev,0,0,small2.width,small2.height);
  ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.imageSmoothingEnabled = true; ctx.globalAlpha = .55; ctx.drawImage(small,0,0,W,H); ctx.globalAlpha = .5; ctx.drawImage(small2,0,0,W,H); ctx.restore();
  const vis = $("baseCv"); if (vis){ const g = vis.getContext("2d"); g.imageSmoothingEnabled = false; g.clearRect(0,0,W,H); g.drawImage(outCv,0,0); }
}
// acercamiento al escritorio para la sección Personaje
const CROP = {x:42, y:52, w:80, h:100};
window.drawRoomCrop = (cv, t) => {
  ensure(); frame = t; paint(activity(t, true));
  const g = cv.getContext("2d"); g.imageSmoothingEnabled = false; g.clearRect(0,0,cv.width,cv.height);
  g.drawImage(outCv, CROP.x, CROP.y, CROP.w, CROP.h, 0, 0, cv.width, cv.height);
};

function listBase(c, ach, scene){
  const won0 = ach.filter(a => a.won).length;
  const el = $("baseList"); if (!el) return;
  const won = ach.filter(a => a.won).length, titles = R.TITLES.filter(([l]) => c.level >= l).length;
  const row = (ok, name, how) => `<div class="base-row ${ok ? "ok" : ""}"><span>${ok ? "■" : "□"}</span><b>${esc(name)}</b><em>${esc(how)}</em></div>`;
  el.innerHTML = `<div class="base-kpis"><div><b>${won}</b>/12<span>trofeos</span></div><div><b>${titles}</b>/8<span>pósters</span></div><div><b>${c.solved.length}</b>/18<span>libros</span></div><div><b>${DECOR.filter(d => scene.has(d.id)).length}</b>/${DECOR.length}<span>decoración</span></div></div>
    <h3 class="base-h">Decoración por nivel</h3>${DECOR.map(d => row(scene.has(d.id), d.name, scene.has(d.id) ? "desbloqueado" : `nivel ${d.lvl}` + (d.id==="rack" ? " o rig legendario" : ""))).join("")}
    <h3 class="base-h">Personalizar cuarto</h3>
    ${Object.entries(ROOM_OPTS).map(([k,g]) => `<div class="room-opt"><span>${g.label}</span><div>${g.opts.map(o => { const ok = reqOk(o.req, c, won0);
      return `<button data-rk="${k}" data-rv="${o.id}" ${ok ? "" : "disabled"} aria-pressed="${cache.room[k] === o.id}" title="${ok ? "" : "Se desbloquea con " + reqTxt(o.req)}">${esc(o.name)}${ok ? "" : ` <i>${reqTxt(o.req)}</i>`}</button>`; }).join("")}</div></div>`).join("")}
    <h3 class="base-h">Cómo se llena tu cuarto</h3>
    ${row(true,"Trofeos en la repisa","1 por cada logro")}${row(true,"Pósters en la pared","1 por cada título de nivel")}${row(true,"Libros en el librero","1 por cada reto de terminal")}${row(true,"Tu escritorio","monitores, teclado y taza = tu equipo")}`;
}

const st = document.createElement("style");
st.textContent = `.base-grid{grid-template-columns:minmax(0,2.1fr) minmax(250px,1fr);align-items:start}
@media (max-width:1000px){.base-grid{grid-template-columns:1fr}}
.base-card{background:radial-gradient(120% 90% at 50% 40%, color-mix(in srgb,var(--accent) 7%,var(--surface)) 0%, var(--surface) 70%)}
#baseCv{display:block;width:100%;max-width:${W*3}px;margin:6px auto 4px;aspect-ratio:${W}/${H};image-rendering:pixelated}
.base-kpis{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:14px}
.base-kpis div{background:var(--surface-2);border-radius:calc(var(--radius) - 4px);padding:8px 10px;font-size:12px;color:var(--text-2)}
.base-kpis b{font-size:20px;color:var(--text)} .base-kpis span{display:block;font-size:11px}
.base-h{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--text-2);margin:14px 0 6px}
.base-row{display:grid;grid-template-columns:16px 1fr auto;gap:8px;font-size:12.5px;padding:5px 0;border-bottom:1px dashed var(--line);color:var(--text-2)}
.room-opt{display:grid;grid-template-columns:62px 1fr;gap:8px;align-items:start;margin:6px 0;font-size:12px;color:var(--text-2)}
.room-opt>span{padding-top:5px}.room-opt>div{display:flex;flex-wrap:wrap;gap:5px}
.room-opt button{font:inherit;font-size:11.5px;padding:4px 8px;border-radius:999px;border:1px solid var(--line);background:var(--surface-2);color:var(--text);cursor:pointer}
.room-opt button[aria-pressed="true"]{border-color:var(--accent);color:var(--accent);background:color-mix(in srgb,var(--accent) 12%,var(--surface-2))}
.room-opt button:disabled{opacity:.45;cursor:not-allowed} .room-opt button i{font-style:normal;font-size:10.5px;opacity:.8}
.base-row.ok{color:var(--text)} .base-row.ok span{color:var(--accent)} .base-row em{font-style:normal;font-size:11.5px;opacity:.75}`;
document.head.appendChild(st);

window.drawBase = drawBase;
if (location.hash === "#base") show("base");
if (document.getElementById("avatarCv") && window.drawRPG) window.drawRPG();
// cambio de tema o de acento: redibuja al momento la base y el avatar
let themeRaf = 0;
new MutationObserver(() => { cancelAnimationFrame(themeRaf); themeRaf = requestAnimationFrame(() => {
  if ($("v-base")?.classList.contains("active")) drawBase();
  if ($("v-personaje")?.classList.contains("active") && window.drawRPG) window.drawRPG();
}); }).observe(document.documentElement, {attributes:true, attributeFilter:["data-theme","style","class"]});
})();
