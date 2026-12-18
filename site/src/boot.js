// Pulse · logotipo en pixel art + pantalla de carga tipo monitor cardiaco.
// Se carga justo después de <body> para aparecer antes que el dashboard.
(function(){
const prefs = (() => { try { return JSON.parse(localStorage.getItem("pulse.prefs")) || {}; } catch(e){ return {}; } })();
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const colors = () => { const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
  return {acc: prefs.accent || v("--accent") || "#7aa2f7", acc2: v("--accent-2") || "#bb9af7", bg: v("--bg") || "#1a1b26",
          surf: v("--surface-2") || "#24283b", text: v("--text") || "#c0caf5", dim: v("--text-3") || "#565f89", good: v("--good") || "#9ece6a"}; };

// ---------- logotipo: insignia 16x16 con un latido que termina en cursor ----------
const ECG = [[2,9],[4,9],[5,7],[6,9],[7,9],[8,3],[9,13],[10,9],[11,9]];
function line(x0,y0,x1,y1,out){ const dx = Math.abs(x1-x0), dy = -Math.abs(y1-y0), sx = x0<x1?1:-1, sy = y0<y1?1:-1; let e = dx+dy;
  for(;;){ out.push([x0,y0]); if (x0===x1 && y0===y1) break; const e2 = 2*e; if (e2 >= dy){ e += dy; x0 += sx; } if (e2 <= dx){ e += dx; y0 += sy; } } }
const BADGE = (() => {
  const px = [];
  for (let y=0;y<16;y++) for (let x=0;x<16;x++){
    const cx = Math.min(x,15-x), cy = Math.min(y,15-y);
    if (cx + cy < 2) continue;                                   // esquinas redondeadas
    px.push([x,y, (cx === 0 || cy === 0 || cx + cy === 2) ? "o" : "b"]);
  }
  const ln = []; for (let i=0;i<ECG.length-1;i++) line(...ECG[i], ...ECG[i+1], ln);
  ln.forEach(([x,y]) => px.push([x,y,"l"]));
  [[12,12],[13,12],[14,12]].forEach(([x,y]) => px.push([x,y,"c"]));
  return px;
})();
function drawBadge(g, ox, oy, C, reveal = 99){
  const col = {o: C.acc, b: mixHex(C.bg, C.acc, .12), l: "#ffffff", c: C.acc2};
  for (const [x,y,k] of BADGE){ if ((k === "l" || k === "c") && x > reveal) continue; g.fillStyle = col[k]; g.fillRect(ox+x, oy+y, 1, 1); }
  // brillo del latido
  for (const [x,y,k] of BADGE) if (k === "l" && x <= reveal){ g.fillStyle = C.acc; g.globalAlpha = .55; g.fillRect(ox+x, oy+y+1, 1, 1); g.globalAlpha = 1; }
}
const FONT = {
  P:["1111.","1...1","1...1","1111.","1....","1....","1...."],
  U:["1...1","1...1","1...1","1...1","1...1","1...1",".111."],
  L:["1....","1....","1....","1....","1....","1....","11111"],
  S:[".1111","1....","1....",".111.","....1","....1","1111."],
  E:["11111","1....","1....","1111.","1....","1....","11111"],
};
function drawWord(g, ox, oy, col, n = 5, shadow){
  [..."PULSE"].slice(0,n).forEach((ch,i) => FONT[ch].forEach((row,y) => [...row].forEach((b,x) => { if (b !== "1") return;
    if (shadow){ g.fillStyle = shadow; g.fillRect(ox + i*6 + x + 1, oy + y + 1, 1, 1); }
    g.fillStyle = col; g.fillRect(ox + i*6 + x, oy + y, 1, 1); })));
}
function mixHex(a,b,k){ const p = h => { h = h.replace("#",""); if (h.length===3) h=[...h].map(c=>c+c).join(""); const n = parseInt(h,16); return [n>>16,n>>8&255,n&255]; };
  if (!/^#/.test(a) || !/^#/.test(b)) return a; const A = p(a), B = p(b); return "#" + A.map((v,i) => Math.round(v + (B[i]-v)*k).toString(16).padStart(2,"0")).join(""); }

function badgeSVG(C){
  const col = {o: C.acc, b: mixHex(C.bg, C.acc, .12), l: "#ffffff", c: C.acc2};
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">${BADGE.map(([x,y,k]) => `<rect x="${x}" y="${y}" width="1" height="1" fill="${col[k]}"/>`).join("")}</svg>`;
}
function brand(){
  const C = colors();
  let link = document.querySelector('link[rel="icon"]'); if (!link){ link = document.createElement("link"); link.rel = "icon"; document.head.appendChild(link); }
  link.type = "image/svg+xml"; link.href = "data:image/svg+xml," + encodeURIComponent(badgeSVG(C));
  const logo = document.querySelector(".rail .logo");
  if (logo){ let cv = logo.querySelector("canvas"); if (!cv){ logo.textContent = ""; cv = document.createElement("canvas"); cv.width = 16; cv.height = 16; cv.setAttribute("aria-label","Pulse"); logo.appendChild(cv); logo.title = "Pulse"; }
    const g = cv.getContext("2d"); g.clearRect(0,0,16,16); drawBadge(g,0,0,C); }
}
window.PulseLogo = {drawBadge, drawWord, brand};

// ---------- pantalla de carga ----------
const st = document.createElement("style");
st.textContent = `
.rail .logo canvas{width:32px;height:32px;image-rendering:pixelated;display:block}
#boot{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;font-family:ui-monospace,"JetBrains Mono",SFMono-Regular,Menlo,monospace;color:var(--text,#c0caf5)}
#bootFx{position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated}
#boot .boot-in{position:relative;display:flex;flex-direction:column;align-items:center;gap:18px;width:min(92vw,620px);transition:opacity .18s}
#bootMon{width:100%;aspect-ratio:96/40;image-rendering:pixelated}
#boot .boot-row{display:flex;gap:16px;align-items:flex-start;width:100%}
#bootAv{width:96px;height:120px;image-rendering:pixelated;border-radius:6px;opacity:0;transition:opacity .4s;flex:none;background:#0004}
#bootLog{margin:0;flex:1;min-height:120px;font-size:12.5px;line-height:1.65;white-space:pre-wrap;color:var(--text-2,#a9b1d6)}
#bootLog b{color:var(--accent,#7aa2f7);font-weight:600} #bootLog .ok{color:var(--good,#9ece6a)}
#boot .boot-bar{width:100%;height:8px;background:var(--surface-2,#24283b);border-radius:2px;overflow:hidden}
#boot .boot-bar i{display:block;height:100%;width:0;background:repeating-linear-gradient(90deg,var(--accent,#7aa2f7) 0 6px,transparent 6px 8px);transition:width .25s steps(6)}
#boot .boot-skip{font-size:11px;color:var(--text-3,#565f89)}
@media (max-width:560px){#bootAv{width:72px;height:90px}#bootLog{font-size:11px}}`;
document.head.appendChild(st);
brand();
new MutationObserver(brand).observe(document.documentElement, {attributes:true, attributeFilter:["data-theme","style"]});

if (prefs.boot === false) return;
const C = colors();
const boot = document.createElement("div"); boot.id = "boot"; boot.setAttribute("role","status");
boot.innerHTML = `<canvas id="bootFx"></canvas><div class="boot-in"><canvas id="bootMon" width="96" height="40" aria-label="Pulse"></canvas>
  <div class="boot-row"><canvas id="bootAv" width="80" height="100" aria-hidden="true"></canvas><pre id="bootLog"></pre></div>
  <div class="boot-bar"><i></i></div><div class="boot-skip">clic, Enter o Esc para saltar</div></div>`;
document.body.appendChild(boot);
document.documentElement.classList.remove("preboot");   // ver index.html
document.documentElement.style.overflow = "hidden";

// fondo: celdas de 8 px que luego se disuelven con dithering
const fx = boot.querySelector("#bootFx"), CELL = 8;
const sizeFx = () => { fx.width = Math.ceil(innerWidth/CELL); fx.height = Math.ceil(innerHeight/CELL); };
sizeFx();
const BAY8 = (() => { const m = [[0,32,8,40,2,34,10,42],[48,16,56,24,50,18,58,26],[12,44,4,36,14,46,6,38],[60,28,52,20,62,30,54,22],[3,35,11,43,1,33,9,41],[51,19,59,27,49,17,57,25],[15,47,7,39,13,45,5,37],[63,31,55,23,61,29,53,21]]; return (x,y) => m[y%8][x%8]/64; })();
function paintFx(p){        // p: 0 = todo cubierto, 1 = todo descubierto
  const g = fx.getContext("2d"); g.clearRect(0,0,fx.width,fx.height); g.fillStyle = C.bg;
  for (let y=0;y<fx.height;y++) for (let x=0;x<fx.width;x++){ const th = BAY8(x,y)*.8 + ((x*7 + y*13) % 10)/50; if (th >= p) g.fillRect(x,y,1,1); }
}
paintFx(0);

// monitor: línea de latido con persistencia de fósforo
const mon = boot.querySelector("#bootMon"), mg = mon.getContext("2d"), MW = 96, MH = 40, BASE = 24;
const wave = new Array(MW).fill(BASE);
for (let x=0;x<MW;x++){ const p = x % 48;
  if (p >= 14 && p <= 18) wave[x] = BASE - [1,2,2,2,1][p-14];            // onda P
  if (p === 22) wave[x] = BASE + 2; if (p === 23) wave[x] = 4; if (p === 24) wave[x] = 35; if (p === 25) wave[x] = BASE + 3;   // QRS
  if (p >= 30 && p <= 36) wave[x] = BASE - [1,2,3,3,3,2,1][p-30]; }     // onda T
const age = new Float32Array(MW).fill(99);
let head = 0, phase = "scan", phaseT = 0, ready = false, done = false, t0 = performance.now(), glitchUntil = 0;
const LOGO_X = 23, LOGO_Y = 12;

function drawMon(now){
  mg.clearRect(0,0,MW,MH);
  mg.fillStyle = mixHex(C.bg, C.acc, .06);                                // cuadrícula del monitor
  for (let x=4;x<MW;x+=8) for (let y=4;y<MH;y+=4) mg.fillRect(x,y,1,1);
  if (phase === "scan" || phase === "fade"){
    const fade = phase === "fade" ? Math.min(1,(now - phaseT)/260) : 0;
    for (let x=0;x<MW;x++){ const a = Math.max(0, 1 - age[x]/80) * (1 - fade); if (a <= 0) continue;
      const y0 = wave[x], y1 = wave[Math.max(0,x-1)];
      mg.globalAlpha = a; mg.fillStyle = C.acc;
      for (let y=Math.min(y0,y1); y<=Math.max(y0,y1); y++) mg.fillRect(x,y,1,1); }
    if (phase === "scan"){ const hy = wave[Math.floor(head)]; mg.globalAlpha = .35; mg.fillStyle = C.acc; mg.fillRect(Math.floor(head)-1,hy-1,3,3);
      mg.globalAlpha = 1; mg.fillStyle = "#ffffff"; mg.fillRect(Math.floor(head),hy,1,1); }
    mg.globalAlpha = 1;
  }
  if (phase === "logo" || phase === "fade"){
    const k = phase === "logo" ? Math.min(1,(now - phaseT)/520) : 1, glitch = now < glitchUntil;
    mg.save();
    if (glitch){ mg.globalAlpha = .7; drawBadge(mg, LOGO_X + 1, LOGO_Y, {...C, acc: C.acc2}); drawWord(mg, LOGO_X + 22, LOGO_Y + 5, C.acc2, 5); mg.globalAlpha = 1; }
    drawBadge(mg, LOGO_X, LOGO_Y, C, Math.floor(k*16));
    drawWord(mg, LOGO_X + 21, LOGO_Y + 4, C.text, Math.ceil(k*5), mixHex(C.bg, C.acc, .35));
    if (k >= 1 && Math.floor(now/380) % 2 === 0){ mg.fillStyle = C.acc; mg.fillRect(LOGO_X + 21 + 30, LOGO_Y + 10, 4, 1); }   // cursor
    if (glitch){ const gy = LOGO_Y + Math.floor(Math.random()*16); const row = mg.getImageData(0,gy,MW,2); mg.putImageData(row, (Math.random()*4|0) - 2, gy); }
    mg.restore();
  }
}

// bitácora con datos reales del dashboard
const log = boot.querySelector("#bootLog"), bar = boot.querySelector(".boot-bar i"), av = boot.querySelector("#bootAv");
const pad = (k, v) => `<b>›</b> ${k} ${".".repeat(Math.max(2, 16 - k.length))} ${v}`;
let avTimer = null, avT = 1;
const A = () => window.PulseApp || {};   // dashboard (app.ts), puede no estar listo aún
const STEPS = [
  () => `<b>›</b> pulse · arrancando sistema`,
  () => A().D ? pad("usuario", esc2(A().D.user || "dev")) : null,
  () => A().resolved ? pad("tickets", `${A().resolved.length} resueltos · ${A().open.length} abiertos`) : null,
  () => { if (!window.PULSE_RPG) return null; const c = window.PULSE_RPG.compute(); return pad("nivel", `${c.level} · ${esc2(c.title)} · ${c.xp.toLocaleString("es-MX")} XP`); },
  () => { if (typeof A().computeAchievements !== "function") return null; const a = A().computeAchievements(); return pad("logros", `${a.A.filter(x => x.won).length}/${a.A.length} · racha ${a.streak}`); },
  () => { if (!window.drawRoomCrop) return null; window.drawRoomCrop(av, avT); av.style.opacity = 1;
          if (!REDUCED) avTimer = setInterval(() => window.drawRoomCrop(av, ++avT), 200); return pad("base", `amueblada`); },
  () => { const n = (A().D && A().D.user ? A().D.user.split(" ")[0] : "dev"); return `<span class="ok">✓ listo. a romperla, ${esc2(n)}</span>`; },
];
function esc2(s){ return String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])); }
let si = 0, lines = [];
function nextStep(){
  if (done) return;
  const out = si < STEPS.length ? STEPS[si]() : null;
  if (out != null){ lines.push(out); log.innerHTML = lines.join("\n"); si++; bar.style.width = (si/STEPS.length*100) + "%"; }
  if (si >= STEPS.length){ ready = true; return; }
  setTimeout(nextStep, REDUCED ? 0 : 210);
}
setTimeout(nextStep, REDUCED ? 0 : 260);

let raf, last = performance.now();
function loop(now){
  const dt = Math.min(250, now - last); last = now;
  if (phase === "scan"){
    const adv = dt * .1;                                        // ~1 barrido por segundo, sin importar los fps
    for (let x=0;x<MW;x++) age[x] += adv;
    for (let x=Math.floor(head); x<=Math.floor(head+adv) && x < MW; x++) age[x] = 0;
    head += adv;
    if (head >= MW){ head = 0; if (ready && now - t0 > 1500){ phase = "logo"; phaseT = now; glitchUntil = now + 320; } }
  } else if (phase === "logo" && now - phaseT > 1150){ finish(); return; }
  drawMon(now); raf = requestAnimationFrame(loop);
}
function finish(){
  if (done) return; done = true; cancelAnimationFrame(raf); clearInterval(avTimer);
  removeEventListener("keydown", onKey);
  if (phase === "scan"){ phase = "logo"; phaseT = performance.now() - 600; drawMon(performance.now()); }
  const inner = boot.querySelector(".boot-in"); inner.style.opacity = 0;
  let start = performance.now() + 140; const dur = REDUCED ? 1 : 520;
  const step = () => { const p = Math.min(1, (performance.now() - start)/dur); paintFx(p);
    if (p < 1) return setTimeout(step, 16);
    boot.remove(); document.documentElement.style.overflow = "";
    if (typeof A().show === "function") A().show(location.hash.slice(1));      // reinicia las animaciones de entrada del dashboard
  };
  setTimeout(step, 140);
}
function onKey(e){ if (["Enter","Escape"," "].includes(e.key)){ e.preventDefault(); finish(); } }
setTimeout(finish, 6000);                                   // seguro: nunca más de 6 s
addEventListener("keydown", onKey);
boot.addEventListener("click", finish);
addEventListener("resize", () => { if (!done){ sizeFx(); paintFx(0); } });
if (REDUCED){ phase = "logo"; phaseT = performance.now() - 600; const wait = () => ready ? setTimeout(finish, 700) : setTimeout(wait, 50); drawMon(performance.now()); wait(); }
else raf = requestAnimationFrame(loop);
})();
