// Pulse RPG — tu chamba real convertida en progreso de personaje.
// Todo se calcula a partir de tus tickets (no se puede "farmear"); solo los retos resueltos se guardan en el navegador.
(function(){
"use strict";
// Puente temporal de la migración (paso 1): datos y helpers del dashboard (app.ts).
const {D, esc, resolved, show, computeAchievements, client, dayKey, pts, tagOf} = window.PulseApp;

// ---------- Balance (ajústalo a tu gusto) ----------
const XP_PER_POINT = 100;        // cada punto de producción = 100 XP
const XP_FAST = 50;              // cerrado en menos de 24 h
const XP_URGENT = 100;           // urgente o emergencia
const XP_HIGH = 25;              // prioridad alta
const XP_PUZZLE = 150;           // reto de terminal resuelto
const xpToReach = L => 125 * L * (L - 1);   // XP acumulada para llegar al nivel L (L2=250, L5=2500, L10=11250)

const TITLES = [[1,"Script Kiddie"],[3,"Junior Hacker"],[5,"Code Runner"],[8,"Netrunner"],[12,"Sysadmin"],[16,"Root"],[20,"Kernel Master"],[25,"Arquitecto del Sistema"]];
const titleFor = L => TITLES.filter(([l]) => L >= l).pop()[1];

const RARITY = [
  {id:"common",    name:"Común",      color:"var(--text-2)",  bonus:1},
  {id:"rare",      name:"Raro",       color:"var(--accent)",  bonus:2},
  {id:"epic",      name:"Épico",      color:"var(--accent-2)",bonus:4},
  {id:"legendary", name:"Legendario", color:"var(--warn)",    bonus:7},
];
const SLOTS = [
  {id:"head",  name:"Cabeza",    stat:"INT"},
  {id:"body",  name:"Cuerpo",    stat:"CON"},
  {id:"hands", name:"Manos",     stat:"DES"},
  {id:"acc",   name:"Accesorio", stat:"CAR"},
  {id:"rig",   name:"Equipo",    stat:"FUE"},
];
const ITEMS = { // [rareza][ranura]
  common:    {head:"Gorra vieja",            body:"Playera de conferencia", hands:"Mouse de bolita",     acc:"Taza de café",          rig:"Laptop con stickers"},
  rare:      {head:"Audífonos noise-cancel", body:"Hoodie negra",           hands:"Teclado mecánico",    acc:"Termo de café infinito",rig:"Monitor ultrawide"},
  epic:      {head:"Visor AR",               body:"Gabardina de cuero",     hands:"Guantes hápticos",    acc:"Lentes oscuros",        rig:"Rig de 3 monitores"},
  legendary: {head:"Casco neural",           body:"Exotraje de fibra óptica",hands:"Teclado de cristal", acc:"Llave root dorada",     rig:"Mainframe cuántico"},
};
const STATS = [["FUE","Fuerza","bugs y emergencias"],["INT","Inteligencia","optimización, config y SEO"],["DES","Destreza","quick edits y cierres rápidos"],["CAR","Carisma","clientes distintos atendidos"],["CON","Constitución","constancia: días con cierres"]];

// Retos: se desbloquea uno por nivel. Las respuestas se comparan sin mayúsculas, espacios ni comillas.
const PUZZLES = [
  {lang:"js",  q:'console.log(typeof null)', a:["object"], hint:"Es un bug histórico de JavaScript."},
  {lang:"http",q:'Código HTTP de una redirección permanente', a:["301"], hint:"Lo usas al migrar URLs."},
  {lang:"js",  q:'console.log([1, 2, 3].map(n => n * 2).join("-"))', a:["2-4-6"], hint:"map duplica, join une con guiones."},
  {lang:"php", q:'echo strlen("pulse");', a:["5"], hint:"Cuenta caracteres."},
  {lang:"wp",  q:'Completa el comando para vaciar la caché de objetos:\n$ wp cache ____', a:["flush"], hint:"Mismo verbo que en Redis."},
  {lang:"js",  q:'console.log(0.1 + 0.2 === 0.3)', a:["false"], hint:"Punto flotante."},
  {lang:"js",  q:'console.log("TKT-58448".match(/\\d+/)[0])', a:["58448"], hint:"\\d+ toma la primera secuencia de dígitos."},
  {lang:"js",  q:'console.log("5" + 3, "5" - 3)', a:["53 2","532"], hint:"+ concatena con strings, - convierte a número."},
  {lang:"css", q:'¿Qué selector gana?\n  1) #hero .title\n  2) .page .hero .title\nResponde 1 o 2', a:["1"], hint:"Un ID pesa más que cualquier cantidad de clases."},
  {lang:"php", q:'echo intdiv(17, 5) . "-" . 17 % 5;', a:["3-2"], hint:"División entera y residuo."},
  {lang:"html",q:'Valor de rel para que un link externo no pase autoridad SEO', a:["nofollow"], hint:"Lo pidieron en un ticket de Dieye."},
  {lang:"js",  q:'let a = [1, 2];\nlet b = a;\nb.push(3);\nconsole.log(a.length)', a:["3"], hint:"Los arrays se pasan por referencia."},
  {lang:"js",  q:'console.log([..."hola"].reverse().join(""))', a:["aloh"], hint:"Separa, invierte, une."},
  {lang:"sql", q:"SELECT COUNT(*) FROM wp_posts\nWHERE post_status = '_______';\n-- para contar solo lo publicado", a:["publish"], hint:"El estado que ves en WP-Admin como 'Publicado'."},
  {lang:"js",  q:'console.log(parseInt("101010", 2))', a:["42"], hint:"Binario a decimal."},
  {lang:"js",  q:'console.log(Math.max())', a:["-infinity"], hint:"Sin argumentos, ¿cuál es el máximo neutro?"},
  {lang:"bash",q:'$ echo $(( 2 ** 10 ))', a:["1024"], hint:"Potencia en bash."},
  {lang:"js",  q:'console.log(!!"0", !!0)', a:["true false","truefalse"], hint:'"0" es un string no vacío.'},
];

// ---------- utilidades ----------
const $ = id => document.getElementById(id);
const fnv = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
const norm = s => String(s).toLowerCase().replace(/["'`\s]/g, "");
const LS = { get:(k,d)=>{ try{ return JSON.parse(localStorage.getItem(k)) ?? d; }catch(e){ return d; } }, set:(k,v)=>localStorage.setItem(k, JSON.stringify(v)) };
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

function rollItem(seed, luck){
  const r = fnv(seed);
  const rar = r < 0.03 + 0.01*luck ? 3 : r < 0.12 + 0.02*luck ? 2 : r < 0.40 + 0.02*luck ? 1 : 0;
  const slot = SLOTS[Math.floor(fnv(seed + "#slot") * SLOTS.length)];
  return { rarity: rar, slot: slot.id, name: ITEMS[RARITY[rar].id][slot.id] };
}

// ---------- estado del personaje ----------
function compute(){
  const solved = D.demo ? PUZZLES.map((_, i) => i) : LS.get("pulse.rpg.solved", []);   // demo: todos resueltos
  const fastMs = 24*36e5;
  const loot = [];
  let xp = 0;
  const xpLog = [];
  const st = {FUE:1, INT:1, DES:1, CAR:1, CON:1};
  for (const t of [...resolved].sort((a,b)=>a.closed-b.closed)) {
    const p = pts(t), type = tagOf(t,"tipo-"), fast = t.closed - t.created < fastMs;
    const urgent = t.priority === "urgent" || type === "tipo-emergencia";
    const gain = p*XP_PER_POINT + (fast?XP_FAST:0) + (urgent?XP_URGENT:0) + (t.priority==="high"?XP_HIGH:0);
    xp += gain; xpLog.push({t, gain});
    if (type==="tipo-fix-bug") st.FUE += 2;
    if (urgent) st.FUE += 3;
    if (type==="tipo-optimizacion") st.INT += 3;
    if (type==="tipo-config-setup") st.INT += 2;
    if (tagOf(t,"cat-")==="cat-seo") st.INT += 1;
    if (type==="tipo-quick-edit") st.DES += 1;
    if (fast) st.DES += 1;
    if ((t.tags||[]).includes("cliente-directo")) st.CAR += 1;
    loot.push({...rollItem(t.id, p), from: t.id, at: t.closed});
  }
  st.CAR += 2 * new Set(resolved.map(client)).size;
  const days = new Set(resolved.map(t=>dayKey(t.closed))).size;
  const streak = (typeof computeAchievements === "function") ? computeAchievements().streak : 0;
  st.CON += days + 2*streak;
  solved.forEach(i => {
    xp += XP_PUZZLE;
    const it = rollItem("puzzle-" + i, 6);
    if (it.rarity < 1) it.rarity = 1;                      // reto = mínimo raro
    if ((i+1) % 3 === 0 && it.rarity < 2) it.rarity = 2;   // cada 3er reto = mínimo épico
    it.name = ITEMS[RARITY[it.rarity].id][it.slot];
    loot.push({...it, from: "reto #" + (i+1), at: Infinity});
  });
  let level = 1; while (xp >= xpToReach(level+1)) level++;
  // equipo: lo mejor de cada ranura
  const equip = {};
  loot.forEach(it => { const cur = equip[it.slot]; if (!cur || it.rarity > cur.rarity) equip[it.slot] = it; });
  const manual = LS.get("pulse.rpg.equip", {});
  Object.entries(manual).forEach(([slot,name]) => { const own = loot.filter(it=>it.slot===slot && it.name===name).sort((a,b)=>b.rarity-a.rarity)[0]; if (own) equip[slot] = own; });
  const bonus = {FUE:0, INT:0, DES:0, CAR:0, CON:0};
  SLOTS.forEach(s => { if (equip[s.id]) bonus[s.stat] += RARITY[equip[s.id].rarity].bonus; });
  return { xp, level, title: titleFor(level), cur: xp - xpToReach(level), need: xpToReach(level+1) - xpToReach(level),
           st, bonus, loot, equip, solved, unlocked: Math.min(PUZZLES.length, level - 1), xpLog, streak };
}

// ---------- avatar pixel art 64x64 ----------
// Estilo: chibi, sombreado de 3-4 tonos con hue-shift, contornos de color, rim light con el acento del tema.
const LOOK_KEY = "pulse.rpg.look";
const SKINS = ["#f6d1b1","#e8b48a","#c98e5e","#9a6440","#6b4226"];
const HAIRS = ["#23222b","#5a3825","#a4552c","#e0bf62","#c9ccd6","accent"];
const EYES  = ["#5a3a24","#2f7a55","#3a62a8","#7a7f8c","accent"];
const STYLES = ["Corto","Largo","Rapado"];
const look = () => Object.assign({skin:1, hair:0, style:0, eyes:0}, LS.get(LOOK_KEY, {}));

// --- color ---
const hex2rgb = h => { h = h.replace("#",""); if (h.length===3) h = [...h].map(c=>c+c).join(""); const n = parseInt(h,16); return [n>>16, n>>8&255, n&255]; };
const rgb2hex = (r,g,b) => "#" + [r,g,b].map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,"0")).join("");
const toHex = col => /^#/.test(col) ? col : ((m => m ? rgb2hex(+m[0],+m[1],+m[2]) : "#888888")(String(col).match(/\d+/g)));
function rgb2hsl(r,g,b){ r/=255; g/=255; b/=255; const mx=Math.max(r,g,b), mn=Math.min(r,g,b); let h=0, s=0; const l=(mx+mn)/2;
  if (mx!==mn){ const d=mx-mn; s = l>.5 ? d/(2-mx-mn) : d/(mx+mn); h = mx===r ? (g-b)/d+(g<b?6:0) : mx===g ? (b-r)/d+2 : (r-g)/d+4; h*=60; } return [h,s,l]; }
function hsl2hex(h,s,l){ h=((h%360)+360)%360; s=Math.max(0,Math.min(1,s)); l=Math.max(0,Math.min(1,l));
  const c=(1-Math.abs(2*l-1))*s, x=c*(1-Math.abs((h/60)%2-1)), m=l-c/2;
  const [r,g,b] = h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x]; return rgb2hex((r+m)*255,(g+m)*255,(b+m)*255); }
const TONES = {};
function tones(col){ col = toHex(col); if (TONES[col]) return TONES[col]; const [h,s,l] = rgb2hsl(...hex2rgb(col));
  return TONES[col] = { hi: hsl2hex(h-8, s*.95, Math.min(l+.15,.96)), base: col,
    sh: hsl2hex(h+10, Math.min(s*1.05+.04,1), Math.max(l-.13,.04)), dk: hsl2hex(h+18, Math.min(s*1.1+.06,1), Math.max(l-.24,.03)),
    ol: hsl2hex(h+20, Math.min(s*1.1+.1,1), Math.max(l*.45-.04,.03)) }; }
const mix = (a,b,k) => { const A=hex2rgb(toHex(a)), B=hex2rgb(toHex(b)); return rgb2hex(A[0]+(B[0]-A[0])*k, A[1]+(B[1]-A[1])*k, A[2]+(B[2]-A[2])*k); };

function drawAvatar(cv, c, t){   // el avatar es tu personaje del cuarto (room.js)
  if (window.drawRoomCrop) window.drawRoomCrop(cv, t);
}

let avatarTimer = null;

// ---------- estilos ----------
const css = document.createElement("style");
css.textContent = `
.xpbar{display:flex;align-items:center;gap:10px;font:inherit;font-size:11.5px;color:var(--text-2);background:var(--surface-2);border:1px solid var(--line);border-radius:999px;padding:5px 12px;cursor:pointer}
.xpbar b{color:var(--accent)}
.xpbar .track{width:110px;height:6px;border-radius:999px;background:var(--grid);overflow:hidden}
.xpbar .track i{display:block;height:100%;background:linear-gradient(90deg,var(--accent),var(--accent-2));border-radius:999px;transition:width 1s cubic-bezier(.2,.8,.2,1)}
.hero{position:relative;overflow:hidden;min-height:330px}
.hero #rpgRain{position:absolute;inset:0;width:100%;height:100%;opacity:.22;pointer-events:none}
.hero .inner{position:relative;display:grid;grid-template-columns:auto 1fr;gap:26px;align-items:center}
@media (max-width:700px){.hero .inner{grid-template-columns:1fr}}
.avatar-box{display:flex;flex-direction:column;align-items:center;gap:10px}
.avatar-box canvas{width:256px;height:320px;image-rendering:pixelated;border:1px solid var(--line);border-radius:12px;background:radial-gradient(circle at 50% 60%,color-mix(in srgb,var(--accent) 14%,var(--bg)),var(--bg) 70%)}
.look{display:flex;flex-direction:column;gap:6px;font-size:10.5px;color:var(--text-3);width:256px}
.look .row{display:flex;align-items:center;gap:5px}
.look .row span{width:52px}
.look button{width:16px;height:16px;border-radius:4px;border:1px solid var(--line);cursor:pointer;padding:0}
.look button[aria-pressed=true]{outline:2px solid var(--accent);outline-offset:1px}
.look .sty{width:auto;height:auto;padding:1px 7px;border-radius:999px;background:var(--surface-2);color:var(--text-2);font:inherit;font-size:10.5px}
.it{cursor:pointer}
.it.eq{box-shadow:0 0 0 1px var(--c)}
.it .tag{float:right;font-size:9.5px;color:var(--c);text-transform:uppercase;letter-spacing:.05em}
.avatar{margin:0;font:13px/1.25 var(--font);color:var(--accent);text-shadow:0 0 10px color-mix(in srgb,var(--accent) 60%,transparent);padding:16px 20px;border:1px solid var(--line);border-radius:12px;background:color-mix(in srgb,var(--bg) 70%,transparent)}
.lvl{font-size:12px;color:var(--text-3);text-transform:uppercase;letter-spacing:.08em}
.lvl-num{font-size:54px;font-weight:800;line-height:1;color:var(--text)}
.lvl-num small{font-size:16px;color:var(--text-3);font-weight:500;margin-left:6px}
.rpg-title{font-size:18px;color:var(--accent-2);margin:4px 0 14px}
.xp-big{height:12px;border-radius:999px;background:var(--grid);overflow:hidden;margin:8px 0 4px}
.xp-big i{display:block;height:100%;background:linear-gradient(90deg,var(--accent),var(--accent-2));transform-origin:left;animation:growX 1.1s cubic-bezier(.2,.8,.2,1) both}
.equip{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-top:14px}
@media (max-width:700px){.equip{grid-template-columns:repeat(2,1fr)}}
.slot{border:1px solid var(--line);border-radius:10px;padding:8px;font-size:11px;background:color-mix(in srgb,var(--bg) 60%,transparent)}
.slot .sn{color:var(--text-3);text-transform:uppercase;letter-spacing:.05em;font-size:9.5px}
.slot .in{margin-top:3px;font-weight:600}
.stat-row{display:grid;grid-template-columns:44px 1fr 56px;gap:8px;align-items:center;font-size:12px;margin:7px 0}
.stat-row .b{height:8px;background:var(--grid);border-radius:999px;overflow:hidden;display:flex}
.stat-row .b i{display:block;height:100%;background:var(--accent);transform-origin:left;animation:growX .9s both}
.stat-row .b u{display:block;height:100%;background:var(--warn);text-decoration:none}
.inv{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.it{border:1px solid var(--line);border-left:3px solid var(--c);border-radius:8px;padding:7px 9px;font-size:11.5px;background:var(--surface-2)}
.it .n{color:var(--c);font-weight:600}
.it .m{color:var(--text-3);font-size:10.5px}
.it.new{animation:flash 2.4s ease-out 2}
.legend{display:flex;gap:14px;flex-wrap:wrap;font-size:11px;color:var(--text-3);margin-bottom:10px}
.legend span::before{content:"";display:inline-block;width:9px;height:9px;border-radius:2px;background:var(--c);margin-right:5px;vertical-align:-1px}
.term{background:#0008;border:1px solid var(--line);border-radius:10px;font:12.5px/1.6 var(--font);color:var(--text-2)}
.term .out{padding:12px 14px;height:300px;overflow:auto;white-space:pre-wrap}
.term .out .ok{color:var(--good)} .term .out .err{color:var(--bad)} .term .out .hl{color:var(--accent)} .term .out .dim{color:var(--text-3)} .term .out .code{color:var(--text);display:block;border-left:2px solid var(--accent);padding-left:10px;margin:4px 0}
.term form{display:flex;gap:8px;border-top:1px solid var(--line);padding:8px 14px}
.term form span{color:var(--good)}
.term input{flex:1;background:none;border:0;color:var(--text);font:inherit;outline:none}
.pz-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px;margin-top:12px}
.pz{border:1px solid var(--line);border-radius:8px;padding:7px 9px;font-size:11.5px;background:var(--surface-2);color:var(--text-2);cursor:pointer;text-align:left;font-family:inherit}
.pz.done{border-color:var(--good);color:var(--good)}
.pz.locked{opacity:.45;cursor:not-allowed}
.pz:not(.locked):not(.done):hover{border-color:var(--accent);color:var(--accent)}
.levelup{position:fixed;inset:0;z-index:60;display:grid;place-items:center;background:#000c;opacity:0;pointer-events:none;transition:opacity .3s}
.levelup.on{opacity:1;pointer-events:auto}
.levelup canvas{position:absolute;inset:0;width:100%;height:100%}
.levelup .box{position:relative;text-align:center;font-family:var(--font);color:var(--accent);text-shadow:0 0 18px var(--accent)}
.levelup .box h3{font-size:clamp(34px,7vw,72px);margin:0;letter-spacing:.12em;animation:glitch .5s steps(2) 3}
.levelup .box p{color:var(--text);font-size:16px;margin:8px 0 0}
@keyframes glitch{0%{transform:translate(2px,-1px);clip-path:inset(0 0 55% 0)}50%{transform:translate(-2px,1px);clip-path:inset(45% 0 0 0)}100%{transform:none;clip-path:none}}
`;
document.head.appendChild(css);

// ---------- lluvia de código ----------
function rain(canvas, opts={}){
  if (REDUCED) return () => {};
  const ctx = canvas.getContext("2d"), chars = "01アイウエオカキクケコ<>/{}=;$#".split("");
  let w, h, cols, drops, raf, alive = true;
  const fs = opts.size || 14;
  const resize = () => { w = canvas.width = canvas.offsetWidth; h = canvas.height = canvas.offsetHeight; cols = Math.ceil(w/fs); drops = Array(cols).fill(0).map(()=>Math.random()*-40); };
  resize();
  const color = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#0f6";
  const bg = opts.bg || "rgba(0,0,0,.09)";
  let last = 0;
  const frame = ts => {
    if (!alive) return;
    if (ts - last > (opts.speed || 55)) {
      last = ts;
      ctx.fillStyle = bg; ctx.fillRect(0,0,w,h);
      ctx.fillStyle = color; ctx.font = fs + "px monospace";
      drops.forEach((y,i) => { ctx.fillText(chars[Math.random()*chars.length|0], i*fs, y*fs); drops[i] = (y*fs > h && Math.random() > .975) ? 0 : y + 1; });
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); };
}

// ---------- UI ----------
let stopRain = null;
function xpBar(c){
  let el = $("xpbar");
  if (!el) {
    el = document.createElement("button"); el.id = "xpbar"; el.className = "xpbar"; el.title = "Ver personaje (5)";
    el.onclick = () => location.hash = "personaje";
    document.querySelector(".appbar .actions").prepend(el);
  }
  el.innerHTML = `<b>LV ${c.level}</b> ${esc(c.title)} <span class="track"><i style="width:${c.cur/c.need*100}%"></i></span> ${c.cur}/${c.need} XP`;
}

function radar(c){
  const S = 200, cx = S/2, cy = S/2+6, R = 72, keys = STATS.map(s=>s[0]);
  const total = k => c.st[k] + c.bonus[k];
  const max = Math.max(10, ...keys.map(total));
  const pt = (i, r) => { const a = -Math.PI/2 + i*2*Math.PI/keys.length; return [cx + r*Math.cos(a), cy + r*Math.sin(a)]; };
  let s = `<svg viewBox="0 0 ${S} ${S}" width="100%" style="max-width:240px;display:block;margin:auto" role="img" aria-label="Atributos">`;
  [0.25,.5,.75,1].forEach(f => s += `<polygon points="${keys.map((_,i)=>pt(i,R*f).join(",")).join(" ")}" fill="none" stroke="var(--grid)"/>`);
  keys.forEach((k,i) => { const [x,y] = pt(i,R), [lx,ly] = pt(i,R+16); s += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--grid)"/><text x="${lx}" y="${ly+4}" text-anchor="middle" style="fill:var(--text-2);font-weight:600">${k}</text>`; });
  s += `<polygon points="${keys.map((k,i)=>pt(i,R*total(k)/max).join(",")).join(" ")}" fill="color-mix(in srgb,var(--accent) 28%,transparent)" stroke="var(--accent)" stroke-width="2"/>`;
  keys.forEach((k,i) => { const [x,y] = pt(i,R*total(k)/max); s += `<circle cx="${x}" cy="${y}" r="4" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/>`; });
  return s + `</svg>`;
}

function render(){
  const c = compute(), v = $("v-personaje");
  xpBar(c);
  if (!v) return c;
  const seenItems = LS.get("pulse.rpg.seenItems", null);
  const newKeys = new Set(seenItems ? c.loot.map(it=>it.from).filter(f=>!seenItems.includes(f)) : []);
  const stacks = {};
  c.loot.forEach(it => { const k = it.rarity + "|" + it.name; (stacks[k] = stacks[k] || {...it, n:0, from:[]}); stacks[k].n++; stacks[k].from.push(it.from); });
  const inv = Object.values(stacks).sort((a,b)=>b.rarity-a.rarity || a.name.localeCompare(b.name));
  const next = TITLES.find(([l]) => l > c.level);

  v.innerHTML = `
  <section class="card hero"><canvas id="rpgRain"></canvas><div class="inner">
    <div class="avatar-box"><canvas id="avatarCv" width="80" height="100" role="img" aria-label="Tu personaje trabajando en su escritorio"></canvas>
      <div class="look" id="lookBox"></div></div>
    <div>
      <div class="lvl">${esc(D.user || "dev")} · nivel</div>
      <div class="lvl-num">${c.level}<small>${c.xp.toLocaleString("es-MX")} XP total</small></div>
      <div class="rpg-title">${esc(c.title)}</div>
      <div class="sub">${c.cur.toLocaleString("es-MX")} / ${c.need.toLocaleString("es-MX")} XP para nivel ${c.level+1}${next?` · título "${next[1]}" en nivel ${next[0]}`:""}</div>
      <div class="xp-big"><i style="width:${c.cur/c.need*100}%"></i></div>
      <div class="equip">${SLOTS.map(s => { const it = c.equip[s.id]; return `<div class="slot" title="${it?`+${RARITY[it.rarity].bonus} ${s.stat}`:"vacío"}"><div class="sn">${s.name}</div><div class="in" style="color:${it?RARITY[it.rarity].color:"var(--text-3)"}">${it?esc(it.name):"—"}</div></div>`; }).join("")}</div>
    </div></div>
  </section>

  <section class="grid two row">
    <div class="card"><h2>Atributos</h2>
      <div class="grid" style="grid-template-columns:1fr 1fr;align-items:center">
        <div>${radar(c)}</div>
        <div>${STATS.map(([k,n,d]) => { const b = c.st[k], e = c.bonus[k], mx = Math.max(10, ...Object.keys(c.st).map(x=>c.st[x]+c.bonus[x])); return `<div class="stat-row" title="${n}: ${d}"><b style="color:var(--text)">${k}</b><span class="b"><i style="width:${b/mx*100}%"></i><u style="width:${e/mx*100}%"></u></span><span class="n" style="text-align:right">${b}${e?` <span style="color:var(--warn)">+${e}</span>`:""}</span></div>`; }).join("")}
        <p class="sub" style="margin-top:8px">Azul = ganado con tickets · amarillo = bono de equipo.</p></div>
      </div>
    </div>
    <div class="card"><h2>Cómo ganas XP</h2>
      <table><tr><td>Punto de producción</td><td class="num">+${XP_PER_POINT}</td></tr>
      <tr><td>Cerrado en menos de 24 h</td><td class="num">+${XP_FAST}</td></tr>
      <tr><td>Urgente / emergencia</td><td class="num">+${XP_URGENT}</td></tr>
      <tr><td>Prioridad alta</td><td class="num">+${XP_HIGH}</td></tr>
      <tr><td>Reto de terminal</td><td class="num">+${XP_PUZZLE}</td></tr></table>
      <p class="sub" style="margin-top:10px">Últimos tickets: ${c.xpLog.slice(-4).reverse().map(x=>`<span class="hl">${x.t.id}</span> +${x.gain}`).join(" · ") || "—"}</p>
    </div>
  </section>

  <section class="card row"><h2>Retos de terminal</h2>
    <p class="sub">Desbloqueas un reto por cada nivel. Cada uno da +${XP_PUZZLE} XP y un item raro o mejor. Escribe <code>help</code> para ver comandos.</p>
    <div class="term"><div class="out" id="termOut"></div>
      <form id="termForm" autocomplete="off"><span>root@pulse:~$</span><input id="termIn" aria-label="Terminal" spellcheck="false"></form></div>
    <div class="pz-list" id="pzList"></div>
  </section>

  <section class="card row"><h2>Inventario · ${c.loot.length} items</h2>
    <div class="legend">${RARITY.map(r=>`<span style="--c:${r.color}">${r.name} (+${r.bonus})</span>`).join("")}<span style="--c:transparent">clic en un item para equiparlo</span></div>
    <div class="inv">${inv.map(it => { const isEq = c.equip[it.slot] && c.equip[it.slot].name===it.name && c.equip[it.slot].rarity===it.rarity; return `<div class="it ${isEq?"eq":""} ${it.from.some(f=>newKeys.has(f))?"new":""}" data-slot="${it.slot}" data-name="${esc(it.name)}" style="--c:${RARITY[it.rarity].color}" title="Obtenido con: ${esc(it.from.join(", "))}">${isEq?'<span class="tag">equipado</span>':""}<div class="n">${esc(it.name)}${it.n>1?` ×${it.n}`:""}</div><div class="m">${RARITY[it.rarity].name} · ${SLOTS.find(s=>s.id===it.slot).name} · +${RARITY[it.rarity].bonus} ${SLOTS.find(s=>s.id===it.slot).stat}</div></div>`; }).join("") || `<p class="empty">Resuelve tickets para conseguir botín.</p>`}</div>
  </section>`;
  LS.set("pulse.rpg.seenItems", c.loot.map(it=>it.from));
  v.querySelectorAll(".card").forEach((el,i)=>el.style.setProperty("--i",i));
  if (stopRain) stopRain();
  stopRain = rain($("rpgRain"));
  setupTerminal(c);
  const cv = $("avatarCv"); let t = 1;
  clearInterval(avatarTimer);
  drawAvatar(cv, c, t);
  if (!REDUCED) avatarTimer = setInterval(() => { if (!cv.isConnected) return clearInterval(avatarTimer); if (cv.offsetParent) drawAvatar(cv, c, ++t); }, 200);
  const L = look(), lb = $("lookBox");
  lb.innerHTML = `<div class="row"><span>piel</span>${SKINS.map((col,i)=>`<button data-k="skin" data-v="${i}" style="background:${col}" aria-pressed="${L.skin===i}" aria-label="Piel ${i+1}"></button>`).join("")}</div>
    <div class="row"><span>cabello</span>${HAIRS.map((col,i)=>`<button data-k="hair" data-v="${i}" style="background:${col==="accent"?"var(--accent)":col}" aria-pressed="${L.hair===i}" aria-label="Cabello ${i+1}"></button>`).join("")}</div>
    <div class="row"><span>peinado</span>${STYLES.map((n,i)=>`<button class="sty" data-k="style" data-v="${i}" aria-pressed="${L.style===i}">${n}</button>`).join("")}</div>`;
  lb.querySelectorAll("button").forEach(b => b.onclick = () => { const nl = look(); nl[b.dataset.k] = +b.dataset.v; LS.set(LOOK_KEY, nl);
    lb.querySelectorAll(`button[data-k="${b.dataset.k}"]`).forEach(x=>x.setAttribute("aria-pressed", x===b)); drawAvatar(cv, c, t); });
  v.querySelectorAll(".inv .it").forEach(el => el.onclick = () => {
    const m = LS.get("pulse.rpg.equip", {}), slot = el.dataset.slot, name = el.dataset.name;
    if (m[slot] === name) delete m[slot]; else m[slot] = name;
    LS.set("pulse.rpg.equip", m); render();
  });
  return c;
}

// ---------- terminal ----------
let active = null, tries = 0;
function setupTerminal(c){
  const out = $("termOut"), form = $("termForm"), input = $("termIn");
  const print = html => { out.insertAdjacentHTML("beforeend", html + "\n"); out.scrollTop = out.scrollHeight; };
  const list = () => {
    $("pzList").innerHTML = PUZZLES.map((p,i) => {
      const done = c.solved.includes(i), locked = i >= c.unlocked;
      return `<button class="pz ${done?"done":locked?"locked":""}" data-i="${i}" ${locked?"disabled":""}>${done?"✓":locked?"⊘":"▶"} reto ${String(i+1).padStart(2,"0")}<br><span class="dim">${locked?`nivel ${i+2}`:p.lang}</span></button>`;
    }).join("");
    $("pzList").querySelectorAll(".pz:not(.locked)").forEach(b => b.onclick = () => { open(+b.dataset.i); input.focus(); });
  };
  const open = i => {
    if (i >= c.unlocked) return print(`<span class="err">acceso denegado:</span> el reto ${i+1} se desbloquea en nivel ${i+2}`);
    active = i; tries = 0;
    print(`\n<span class="hl">── reto ${String(i+1).padStart(2,"0")} [${PUZZLES[i].lang}] ──</span>${c.solved.includes(i)?' <span class="ok">(ya resuelto)</span>':""}`);
    print(`<span class="dim">¿qué imprime / cuál es la respuesta?</span>`);
    print(`<span class="code">${esc(PUZZLES[i].q)}</span>`);
  };
  const help = () => print(`<span class="dim">comandos:</span>
  <span class="hl">retos</span>        lista tus retos
  <span class="hl">play N</span>       abre el reto N
  <span class="hl">hint</span>         pista del reto abierto
  <span class="hl">whoami</span>       tu personaje
  <span class="hl">clear</span>        limpia la pantalla
  cualquier otra cosa se toma como respuesta al reto abierto`);
  out.innerHTML = "";
  print(`<span class="ok">Pulse OS</span> <span class="dim">— sesión de ${esc(D.user||"dev")} · nivel ${c.level} · ${c.solved.length}/${c.unlocked} retos disponibles resueltos</span>`);
  const pending = [...Array(c.unlocked).keys()].find(i => !c.solved.includes(i));
  if (pending !== undefined) open(pending); else if (c.unlocked < PUZZLES.length) print(`<span class="dim">no hay retos pendientes. Sube a nivel ${c.unlocked+2} para el siguiente.</span>`); else print(`<span class="ok">resolviste todos los retos.</span>`);
  list();
  form.onsubmit = e => {
    e.preventDefault();
    const raw = input.value.trim(); input.value = ""; if (!raw) return;
    print(`<span class="ok">root@pulse:~$</span> ${esc(raw)}`);
    const [cmd, arg] = raw.split(/\s+/);
    if (cmd === "help") return help();
    if (cmd === "clear") { out.innerHTML = ""; return; }
    if (cmd === "retos" || cmd === "ls") return print(PUZZLES.map((p,i)=>`  ${String(i+1).padStart(2,"0")} ${c.solved.includes(i)?'<span class="ok">✓</span>':i<c.unlocked?'<span class="hl">▶</span>':'<span class="dim">⊘</span>'} ${p.lang}`).join("\n"));
    if (cmd === "play" || cmd === "run") { const n = parseInt(arg,10); return (n>=1 && n<=PUZZLES.length) ? open(n-1) : print(`<span class="err">uso:</span> play N`); }
    if (cmd === "whoami") return print(`${esc(D.user||"dev")} · LV ${c.level} ${esc(c.title)} · ${c.xp} XP · racha ${c.streak} día(s)`);
    if (cmd === "hint") return active==null ? print(`<span class="dim">abre un reto primero</span>`) : print(`<span class="dim">pista:</span> ${esc(PUZZLES[active].hint)}`);
    if (active == null) return print(`<span class="err">comando no encontrado.</span> escribe help`);
    if (c.solved.includes(active)) return print(`<span class="dim">ese ya lo resolviste. play N para otro.</span>`);
    if (PUZZLES[active].a.some(a => norm(a) === norm(raw))) {
      const solved = LS.get("pulse.rpg.solved", []); solved.push(active); LS.set("pulse.rpg.solved", solved);
      print(`<span class="ok">✓ correcto. +${XP_PUZZLE} XP y botín nuevo.</span>`);
      const before = c.level;
      setTimeout(() => { const n = render(); checkLevelUp(n, before); }, 900);
    } else {
      tries++;
      print(`<span class="err">✗ incorrecto.</span>${tries>=2?` <span class="dim">pista:</span> ${esc(PUZZLES[active].hint)}`:` <span class="dim">intenta otra vez o escribe hint</span>`}`);
    }
  };
}

// ---------- subida de nivel ----------
function checkLevelUp(c, prevLevel){
  const stored = prevLevel ?? LS.get("pulse.rpg.level", null);
  LS.set("pulse.rpg.level", c.level);
  if (stored == null || c.level <= stored) return;
  const el = document.createElement("div");
  el.className = "levelup";
  el.innerHTML = `<canvas></canvas><div class="box"><h3>LEVEL UP</h3><p>nivel ${stored} → <b>${c.level}</b> · ${esc(c.title)}</p><p class="sub" style="color:var(--text-2)">${c.level-1 <= PUZZLES.length ? "nuevo reto de terminal desbloqueado" : ""}</p></div>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add("on"));
  const stop = rain(el.querySelector("canvas"), {size:16, speed:40, bg:"rgba(0,0,0,.12)"});
  const close = () => { el.classList.remove("on"); setTimeout(() => { stop(); el.remove(); }, 350); };
  el.onclick = close; setTimeout(close, 3800);
}

// ---------- integración con el dashboard ----------
window.drawRPG = render;
window.PULSE_RPG = {compute, look, SKINS, HAIRS, TITLES, hex2rgb, toHex, mix};
const c0 = render();
checkLevelUp(c0);
if (location.hash === "#personaje") show("personaje");
})();
