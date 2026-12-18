// Dashboard: datos, vistas, ajustes, sync y logros (antes era el <script> dentro de index.html).
export {};

// ---------- Config editable ----------
const TZ_OFFSET_H = -6;                 // America/Mexico_City
const WEEK_START = 0;                   // 0 = domingo (como tu ClickUp)
const WEEKS_SHOWN = 8;
const POINTS = {                        // "puntos de producción" por tipo (ajústalos a tu gusto)
  "tipo-quick-edit":1, "tipo-fix-bug":2, "tipo-config-setup":2, "tipo-optimizacion":3, "tipo-build":3, "tipo-emergencia":3
};
const TYPE_LABEL = {"tipo-quick-edit":"Quick edit","tipo-fix-bug":"Fix bug","tipo-config-setup":"Config / setup","tipo-optimizacion":"Optimización","tipo-build":"Build","tipo-emergencia":"Emergencia"};
const CAT_LABEL = {"cat-seo":"SEO","cat-content":"Contenido","cat-layout":"Layout","cat-tracking":"Tracking","cat-shortcodes":"Shortcodes"};

// ---------- Datos ----------
const D = window.PULSE || {tickets:[], timedoctor:[]};
const FRESH = new Set(JSON.parse(sessionStorage.getItem("pulse.fresh")||"[]")); sessionStorage.removeItem("pulse.fresh");
const DAY = 864e5;
const local = ms => new Date(ms + TZ_OFFSET_H*36e5);          // fecha "de pared" en MX, leer con getUTC*
const dayKey = ms => local(ms).toISOString().slice(0,10);
function weekStart(ms){ const d=local(ms); d.setUTCHours(0,0,0,0); d.setUTCDate(d.getUTCDate()-((d.getUTCDay()-WEEK_START+7)%7)); return d.getTime()-TZ_OFFSET_H*36e5; }
const fmtDay = ms => local(ms).toLocaleDateString("es-MX",{timeZone:"UTC",day:"numeric",month:"short"});
const tagOf = (t,p) => (t.tags||[]).find(x=>x.startsWith(p));
const pts = t => POINTS[tagOf(t,"tipo-")] || 1;
const client = t => (t.name.split(":")[0]||"").trim();
const url = t => t.url || `https://app.clickup.com/t/${t.id}`;
const esc = s => String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

const resolved = D.tickets.filter(t => t.status_type==="closed" && t.closed);
const open = D.tickets.filter(t => !["closed","done"].includes(t.status_type) && t.status!=="inactive");
const now = Date.now();
const thisWk = weekStart(now), lastWk = thisWk - 7*DAY;
const inWeek = (t,ws) => t.closed>=ws && t.closed<ws+7*DAY;
const daysToClose = t => (t.closed - t.created)/DAY;
const median = a => { if(!a.length) return null; const s=[...a].sort((x,y)=>x-y), m=s.length>>1; return s.length%2?s[m]:(s[m-1]+s[m])/2; };

const weeks = [];
for(let i=WEEKS_SHOWN-1;i>=0;i--){
  const ws = thisWk - i*7*DAY, list = resolved.filter(t=>inWeek(t,ws));
  weeks.push({ws, list, count:list.length, points:list.reduce((a,t)=>a+pts(t),0), current:i===0});
}
const cur = weeks.at(-1), prev = weeks.at(-2);
const past = weeks.slice(0,-1).filter(w=>w.ws>=weekStart(Math.min(...resolved.map(t=>t.closed))));
const avg = past.length ? past.reduce((a,w)=>a+w.count,0)/past.length : 0;

// ---------- Tooltip ----------
const tip = document.getElementById("tip");
function showTip(e,html){ tip.innerHTML=html; tip.style.opacity="1"; tip.style.left=Math.min(e.clientX+12, innerWidth-270)+"px"; tip.style.top=(e.clientY+12)+"px"; }
function hideTip(){ tip.style.opacity="0"; }

// ---------- Header + KPIs ----------
document.getElementById("subtitle").textContent =
  `${D.user?"usuario: "+D.user+" · ":""}Semana del ${fmtDay(thisWk)} al ${fmtDay(thisWk+6*DAY)} · datos de ClickUp actualizados ${new Date(D.synced_at).toLocaleString("es-MX",{dateStyle:"medium",timeStyle:"short"})}`;

function delta(a,b,unit=""){ if(b==null) return ""; const d=a-b; if(d===0) return `igual que la semana pasada`; return `<span class="${d>0?"up":"down"}">${d>0?"▲":"▼"} ${Math.abs(d)}${unit}</span> vs semana pasada (${b})`; }
const med4 = median(resolved.filter(t=>t.closed>=thisWk-28*DAY).map(daysToClose));
const tdWeek = (D.timedoctor||[]).filter(e=>{const ms=Date.parse(e.date+"T12:00:00Z")-TZ_OFFSET_H*36e5; return ms>=thisWk && ms<thisWk+7*DAY;}).reduce((a,e)=>a+e.seconds,0);
const kpis = [
  ["Resueltos esta semana", cur.count, delta(cur.count, prev.count)],
  ["Puntos de producción", cur.points, delta(cur.points, prev.points)],
  ["Promedio semanal", past.length?avg.toFixed(1):"–", past.length?`últimas ${past.length} semanas cerradas`:"aún sin semanas anteriores"],
  ["Días para cerrar (mediana)", med4==null?"–":med4.toFixed(1), "tickets cerrados en las últimas 4 semanas"],
  ["Abiertos en tu bandeja", open.length, `${open.filter(t=>now-t.created>14*DAY).length} con más de 14 días`],
  ["Horas esta semana", (D.timedoctor||[]).length ? (tdWeek/3600).toFixed(1) : "–", (D.timedoctor||[]).length ? "Time Doctor" : "conecta Time Doctor abajo"],
];
document.getElementById("kpis").innerHTML = kpis.map(([l,v,n])=>`<div class="card kpi"><div class="label">${l}</div><div class="value">${v}</div><div class="note">${n}</div></div>`).join("");

// ---------- Weekly bar chart ----------
let metric = "count";
function drawWeekly(){
  const W=640,H=230,m={t:22,r:8,b:26,l:30}, iw=W-m.l-m.r, ih=H-m.t-m.b;
  const max = Math.max(4, ...weeks.map(w=>w[metric]));
  const nice = Math.ceil(max/4)*4, step=nice/4;
  const bw = iw/weeks.length, bar = Math.min(44, bw*0.62);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Tickets resueltos por semana">`;
  for(let v=0; v<=nice; v+=step){ const y=m.t+ih-ih*v/nice; s+=`<line x1="${m.l}" x2="${W-m.r}" y1="${y}" y2="${y}" stroke="var(--grid)"/><text x="${m.l-6}" y="${y+4}" text-anchor="end">${v}</text>`; }
  const goal = +goalInput.value;
  if(metric==="count" && goal){ const y=m.t+ih-ih*Math.min(goal,nice)/nice; s+=`<line x1="${m.l}" x2="${W-m.r}" y1="${y}" y2="${y}" stroke="var(--text-3)" stroke-dasharray="4 4"/><text x="${m.l+4}" y="${y-5}">meta ${goal}</text>`; }
  weeks.forEach((w,i)=>{
    const v=w[metric], h=ih*v/nice, x=m.l+i*bw+(bw-bar)/2, y=m.t+ih-h, r=Math.min(4,h);
    const fill = w.current ? "var(--accent)" : "var(--accent-soft)";
    if(h>0) s+=`<path class="wb" style="--i:${i}" d="M${x},${m.t+ih} V${y+r} Q${x},${y} ${x+r},${y} H${x+bar-r} Q${x+bar},${y} ${x+bar},${y+r} V${m.t+ih} Z" fill="${fill}"/>`;
    if(w.current || i===weeks.length-2 || v===Math.max(...weeks.map(z=>z[metric]))) s+=`<text x="${x+bar/2}" y="${y-6}" text-anchor="middle" style="fill:var(--text);font-weight:600">${v}</text>`;
    s+=`<text x="${x+bar/2}" y="${H-8}" text-anchor="middle">${w.current?"esta sem.":fmtDay(w.ws)}</text>`;
    s+=`<rect x="${m.l+i*bw}" y="${m.t}" width="${bw}" height="${ih}" fill="transparent" data-i="${i}"/>`;
  });
  s+=`<line x1="${m.l}" x2="${W-m.r}" y1="${m.t+ih}" y2="${m.t+ih}" stroke="var(--line)"/></svg>`;
  const el=document.getElementById("weekly"); el.innerHTML=s;
  el.querySelectorAll<SVGRectElement>("rect[data-i]").forEach(r=>{
    const w=weeks[+r.dataset.i];
    r.addEventListener("mousemove",e=>showTip(e,`<b>Semana del ${fmtDay(w.ws)}</b>${w.current?" (en curso)":""}<br>${w.count} tickets · ${w.points} puntos${w.list.length?"<br>"+w.list.slice(0,6).map(t=>t.id).join(", ")+(w.list.length>6?"…":""):""}`));
    r.addEventListener("mouseleave",hideTip);
  });
  document.getElementById("weeklyTable").innerHTML = `<table><tr><th>Semana</th><th class="num">Tickets</th><th class="num">Puntos</th></tr>${weeks.map(w=>`<tr><td>${fmtDay(w.ws)}${w.current?" (en curso)":""}</td><td class="num">${w.count}</td><td class="num">${w.points}</td></tr>`).join("")}</table>`;
}
document.querySelectorAll<HTMLElement>(".seg button").forEach(b=>b.onclick=()=>{metric=b.dataset.metric; document.querySelectorAll<HTMLElement>(".seg button").forEach(x=>x.setAttribute("aria-pressed",String(x===b))); drawWeekly();});

// ---------- Goal + days ----------
const goalInput=document.getElementById("goalInput") as HTMLInputElement;
goalInput.value = localStorage.getItem("pulse.goal") || String(Math.max(5, Math.round(avg)));
function drawGoal(){
  const g=+goalInput.value||1, pct=Math.min(100,Math.round(cur.count/g*100));
  const dow=(local(now).getUTCDay()-WEEK_START+7)%7, workLeft=Math.max(0,[5,4,3,2,1,0,0][dow]);
  const left=Math.max(0,g-cur.count);
  document.getElementById("goalBox").innerHTML = `<div style="font-size:26px;font-weight:650">${cur.count} <span class="sub" style="font-size:14px">de ${g} tickets</span></div>
   <div class="bar"><i style="width:${pct}%"></i></div>
   <div class="sub">${left===0?"Meta cumplida esta semana.":`Te faltan ${left}${workLeft?` · ${workLeft} día(s) hábil(es) restantes`:""}.`}</div>`;
  localStorage.setItem("pulse.goal",String(g)); drawWeekly();
}
goalInput.oninput=drawGoal;
(function drawDays(){
  const names=["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"], c=Array(7).fill(0);
  cur.list.forEach(t=>c[(local(t.closed).getUTCDay()-WEEK_START+7)%7]++);
  const mx=Math.max(1,...c);
  document.getElementById("days").innerHTML = c.map((v,i)=>`<div class="hbar"><span class="t">${names[(i+WEEK_START)%7]}</span><span class="b"><i style="width:${v/mx*100}%"></i></span><span class="n">${v}</span></div>`).join("");
})();

// ---------- Breakdowns (últimas WEEKS_SHOWN semanas) ----------
const windowList = weeks.flatMap(w=>w.list);
function hbars(id, keyFn, labels={}, top=7){
  const c:Record<string,number>={}; windowList.forEach(t=>{const k=keyFn(t)||"Sin etiqueta"; c[k]=(c[k]||0)+1;});
  let e=Object.entries(c).sort((a,b)=>b[1]-a[1]);
  if(e.length>top){ const rest=e.slice(top-1).reduce((a,x)=>a+x[1],0); e=[...e.slice(0,top-1),["Otros",rest]]; }
  const mx=Math.max(1,...e.map(x=>x[1]));
  document.getElementById(id).innerHTML = e.length ? e.map(([k,v])=>`<div class="hbar" title="${esc(labels[k]||k)}: ${v}"><span class="t">${esc(labels[k]||k)}</span><span class="b"><i style="width:${v/mx*100}%"></i></span><span class="n">${v}</span></div>`).join("") + `<div class="sub" style="margin-top:6px">Últimas ${WEEKS_SHOWN} semanas · ${windowList.length} tickets</div>` : `<p class="empty">Sin datos.</p>`;
}
hbars("byType", t=>tagOf(t,"tipo-"), TYPE_LABEL);
hbars("byCat", t=>tagOf(t,"cat-"), CAT_LABEL);
hbars("byClient", client);

// ---------- This week list ----------
document.getElementById("thisWeek").innerHTML = cur.list.length ? `<table><tr><th>Ticket</th><th>Cerrado</th><th class="num">Días</th></tr>${
  [...cur.list].sort((a,b)=>b.closed-a.closed).map(t=>`<tr class="${FRESH.has(t.id)?"fresh":""}"><td><a href="${url(t)}" target="_blank" rel="noopener">${t.id}</a> ${esc(t.name)} <span class="pill">${TYPE_LABEL[tagOf(t,"tipo-")]||"—"}</span></td><td>${local(t.closed).toLocaleDateString("es-MX",{timeZone:"UTC",weekday:"short",day:"numeric"})}</td><td class="num">${daysToClose(t).toFixed(1)}</td></tr>`).join("")}</table>` : `<p class="empty">Aún no cierras tickets esta semana.</p>`;

// ---------- Pipeline ----------
(function(){
  const order=["in progress","q&a","completion review","waiting on client"], g={};
  open.forEach(t=>(g[t.status]=g[t.status]||[]).push(t));
  const keys=Object.keys(g).sort((a,b)=>(order.indexOf(a)+99)%99-(order.indexOf(b)+99)%99);
  document.getElementById("pipeline").innerHTML = keys.map(k=>`<div class="status-group"><h3>${esc(k)} · ${g[k].length}</h3>${
    g[k].sort((a,b)=>a.created-b.created).map(t=>{const age=Math.floor((now-t.created)/DAY); return `<div style="font-size:13px;margin:3px 0"><a href="${url(t)}" target="_blank" rel="noopener">${t.id}</a> ${esc(client(t))} <span class="pill ${age>14?"old":""}">${age} d</span></div>`;}).join("")}</div>`).join("") || `<p class="empty">Bandeja vacía.</p>`;
})();

// ---------- Time Doctor ----------
(function(){
  const E=D.timedoctor||[], el=document.getElementById("td");
  if(!E.length){ el.innerHTML=`<p class="empty">Todavía no hay datos. En Time Doctor exporta un reporte de horas a CSV, guárdalo en <code>data/timedoctor/</code> y corre <code>python3 pulse.py td</code>. Si el nombre de la tarea incluye <code>TKT-12345</code>, Pulse calcula las horas por ticket.</p><div class="btns" style="margin-top:10px"><button class="btn-primary" onclick="drawer.classList.add('open')">Subir CSV de Time Doctor</button></div>`; return; }
  const byDay:Record<string,number>={}; E.forEach(e=>byDay[e.date]=(byDay[e.date]||0)+e.seconds);
  const days=[]; for(let i=13;i>=0;i--){ const k=dayKey(now-i*DAY); days.push([k,(byDay[k]||0)/3600]); }
  const mx=Math.max(1,...days.map(d=>d[1]));
  const byT:Record<string,number>={}; E.filter(e=>e.ticket).forEach(e=>byT[e.ticket]=(byT[e.ticket]||0)+e.seconds);
  const tk=Object.entries(byT).sort((a,b)=>b[1]-a[1]).slice(0,10);
  const totalT = resolved.filter(t=>byT[t.id]); const hpt = totalT.length? totalT.reduce((a,t)=>a+byT[t.id],0)/3600/totalT.length : null;
  el.innerHTML = `<div class="grid two"><div><div class="sub" style="margin-bottom:6px">Horas por día · últimos 14 días</div>${days.map(([k,h])=>`<div class="hbar"><span class="t">${new Date(k+"T12:00:00Z").toLocaleDateString("es-MX",{timeZone:"UTC",weekday:"short",day:"numeric"})}</span><span class="b"><i style="width:${h/mx*100}%"></i></span><span class="n">${h?h.toFixed(1):""}</span></div>`).join("")}</div>
   <div><div class="sub" style="margin-bottom:6px">Horas por ticket${hpt?` · promedio ${hpt.toFixed(1)} h por ticket resuelto`:""}</div>${tk.length?`<table>${tk.map(([id,s])=>`<tr><td>${id}</td><td class="num">${(s/3600).toFixed(1)} h</td></tr>`).join("")}</table>`:`<p class="empty">Ninguna tarea de Time Doctor menciona un TKT-xxxxx.</p>`}</div></div>`;
})();

document.getElementById("footnote").textContent = `Resuelto = estado cerrado en ClickUp (cancelados no cuentan). Puntos: quick edit 1, fix bug 2, config 2, optimización 3, build 3, emergencia 3. Semanas de domingo a sábado, hora de CDMX. Fuente: ${D.source||"ClickUp"}.`;
// ---------- Personalización ----------
const THEMES=[["tokyo-night","Tokyo Night"],["tokyo-storm","Tokyo Storm"],["catppuccin","Catppuccin"],["dracula","Dracula"],["matrix","Matrix"],["tokyo-day","Tokyo Day"],["paper","Paper (claro)"]];
const PREF_KEY="pulse.prefs", root=document.documentElement;
const prefs=Object.assign({auto:0,theme:"tokyo-night",accent:null,font:"mono",radius:14,glow:false,scan:false,boot:true},JSON.parse(localStorage.getItem(PREF_KEY)||"{}"));
function applyPrefs(){
  root.dataset.theme=prefs.theme;
  prefs.accent?root.style.setProperty("--accent",prefs.accent):root.style.removeProperty("--accent");
  root.style.setProperty("--radius",prefs.radius+"px");
  document.body.classList.toggle("sans",prefs.font==="sans");
  document.body.classList.toggle("glow",prefs.glow);
  document.body.classList.toggle("scan",prefs.scan);
  localStorage.setItem(PREF_KEY,JSON.stringify(prefs));
  document.querySelectorAll<HTMLElement>(".swatch").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.t===prefs.theme)));
  accentPick.value=prefs.accent||getComputedStyle(root).getPropertyValue("--accent").trim();
}
const themesEl=document.getElementById("themes");
THEMES.forEach(([id,name])=>{
  const b=document.createElement("button"); b.className="swatch"; b.dataset.t=id;
  const probe=document.createElement("div"); probe.dataset.theme=id; document.body.appendChild(probe);
  const cs=getComputedStyle(probe), cols=["--bg","--surface-2","--accent","--accent-2","--good"].map(v=>cs.getPropertyValue(v).trim()); probe.remove();
  b.innerHTML=`<span>${cols.map(c=>`<i style="background:${c};border:1px solid var(--line)"></i>`).join("")}</span>${name}`;
  b.onclick=()=>{prefs.theme=id;prefs.accent=null;applyPrefs();};
  themesEl.appendChild(b);
});
const accentPick=document.getElementById("accentPick") as HTMLInputElement;
accentPick.oninput=()=>{prefs.accent=accentPick.value;applyPrefs();};
document.getElementById("accentReset").onclick=()=>{prefs.accent=null;applyPrefs();};
const fontPick=document.getElementById("fontPick") as HTMLSelectElement, radiusPick=document.getElementById("radiusPick") as HTMLInputElement, glowPick=document.getElementById("glowPick") as HTMLInputElement, scanPick=document.getElementById("scanPick") as HTMLInputElement;
fontPick.value=prefs.font; radiusPick.value=String(prefs.radius); glowPick.checked=prefs.glow; scanPick.checked=prefs.scan;
fontPick.onchange=()=>{prefs.font=fontPick.value;applyPrefs();};
radiusPick.oninput=()=>{prefs.radius=+radiusPick.value;applyPrefs();};
glowPick.onchange=()=>{prefs.glow=glowPick.checked;applyPrefs();};
scanPick.onchange=()=>{prefs.scan=scanPick.checked;applyPrefs();};
const bootPick=document.getElementById("bootPick") as HTMLInputElement; bootPick.checked=prefs.boot!==false; bootPick.onchange=()=>{prefs.boot=bootPick.checked;applyPrefs();};
const drawer=document.getElementById("drawer");
document.getElementById("openSettings").onclick=()=>drawer.classList.add("open");
document.getElementById("closeSettings").onclick=()=>drawer.classList.remove("open");
addEventListener("keydown",e=>{if(e.key==="Escape"){drawer.classList.remove("open"); if(!syncing) $("consoleWrap").classList.remove("open");}});
applyPrefs();
drawGoal();

// ---------- Cuenta, sync y Time Doctor (requiere: python3 pulse.py serve) ----------
const SRV = window.PULSE_SERVER, $ = (id: string): any => document.getElementById(id);   // any: se afinará al tipar el resto
const toast=(t,ms=2600)=>{const e=$("toast"); e.textContent=t; e.classList.add("show"); clearTimeout(e._t); e._t=setTimeout(()=>e.classList.remove("show"),ms);};
async function api(path: string, opt: RequestInit & {headers?: Record<string,string>} = {}){
  const r=await fetch(path,{...opt,headers:{"X-Pulse":SRV.secret,...(opt.headers||{})}});
  const j=await r.json().catch(()=>({error:`HTTP ${r.status}`}));
  if(!r.ok) throw new Error(j.error||`HTTP ${r.status}`); return j;
}
const autoPick=$("autoPick"); autoPick.value=String(prefs.auto||0);
function setDot(c){ $("connDot").className="dot "+c; }
async function refreshAccount(){
  const box=$("account"), td=$("tdBox");
  if(!SRV){
    box.innerHTML=`<p class="empty">Estás viendo la versión de solo lectura. Para conectar tu cuenta y sincronizar desde aquí, abre una terminal y corre:<br><code>python3 ~/Documents/pulse/pulse.py serve</code></p>`;
    td.innerHTML=""; autoPick.disabled=true; $("syncBtn").disabled=true; return;
  }
  let st; try{ st=await api("/api/status"); }catch(e){ box.innerHTML=`<p class="msg err">${esc(e.message)}</p>`; setDot("err"); return; }
  if(st.user){
    setDot("on");
    box.innerHTML=`<div>Conectado como <b style="color:var(--text)">${esc(st.user.name)}</b><br><span class="sub">${esc(st.user.email||"")}</span></div>
      <div class="btns"><button class="btn-primary" id="syncNow">${st.demo?"Regenerar demo":"Sincronizar ahora"}</button><button class="icon-btn" id="logout">${st.demo?"Salir del demo":"Desconectar"}</button>${st.demo?"":`<button class="icon-btn" id="demoBtn" title="Datos falsos con todo desbloqueado (token pulse-demo-max). Tu cuenta real no se toca.">Modo demo</button>`}</div><div class="msg" id="acctMsg"></div>`;
    $("syncNow").onclick=doSync;
    if($("demoBtn")) $("demoBtn").onclick=async()=>{ await api("/api/token",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:"pulse-demo-max"})}); toast("Modo demo: datos falsos, todo desbloqueado"); setTimeout(()=>location.reload(),600); };
    $("logout").onclick=async()=>{ const r=await api("/api/logout",{method:"POST"}); if(r.reload){ toast("Saliste del modo demo · cargando tus datos reales…"); setTimeout(()=>location.reload(),700); return; } toast("Cuenta desconectada"); refreshAccount(); };
  } else {
    setDot(st.error?"err":"");
    box.innerHTML=`${st.error?`<p class="msg err">${esc(st.error)}</p>`:""}
      <div>Pega tu token personal de ClickUp <span class="sub">(ClickUp → avatar → Settings → Apps → API Token)</span>.</div>
      <input type="password" id="tokenIn" placeholder="pk_..." autocomplete="off" spellcheck="false">
      <div class="btns"><button class="btn-primary" id="connect">Conectar</button></div>
      <div class="sub" style="margin-top:6px">Se guarda en el llavero de tu Mac, no en este navegador.</div><div class="msg" id="acctMsg"></div>`;
    $("connect").onclick=async()=>{
      const b=$("connect"), m=$("acctMsg"); b.disabled=true; m.className="msg"; m.textContent="Verificando…";
      try{ const r=await api("/api/token",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:$("tokenIn").value})});
        $("tokenIn").value=""; if(r.demo){ toast("Modo demo: datos falsos, todo desbloqueado"); setTimeout(()=>location.reload(),600); return; }
        toast(`Conectado como ${r.user.name}. Sincronizando…`); await refreshAccount(); doSync();
      }catch(e){ m.className="msg err"; m.textContent=e.message; b.disabled=false; }
    };
  }
  td.innerHTML=`<div>${st.td_files.length?`Archivos: ${st.td_files.map(esc).join(", ")}`:"Sin archivos todavía. Exporta tu reporte de horas en Time Doctor y súbelo aquí."}</div>
    <div class="btns"><label class="btn-primary" style="margin:0;text-transform:none;letter-spacing:0;font-size:12px;color:var(--on-accent)">Subir CSV<input type="file" id="tdFile" accept=".csv,text/csv" multiple hidden></label>${st.td_files.length?`<button class="icon-btn" id="tdClear">Borrar datos</button>`:""}</div><div class="msg" id="tdMsg"></div>`;
  $("tdFile").onchange=async e=>{
    const m=$("tdMsg"); m.className="msg"; m.textContent="Importando…";
    try{ let r; for(const f of (e.target as HTMLInputElement).files){ r=await api("/api/timedoctor",{method:"POST",headers:{"X-Filename":f.name,"Content-Type":"text/csv"},body:await f.arrayBuffer()}); }
      toast(`Time Doctor: ${r.timedoctor} registros`); setTimeout(()=>location.reload(),600);
    }catch(err){ m.className="msg err"; m.textContent=err.message; }
  };
  if($("tdClear")) $("tdClear").onclick=async()=>{ await api("/api/timedoctor/clear",{method:"POST"}); toast("Datos de Time Doctor borrados"); setTimeout(()=>location.reload(),600); };
}
const REDUCED=matchMedia("(prefers-reduced-motion: reduce)").matches;
let syncing=false;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const SPIN="⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
function term(){
  const out=$("consoleOut"), prog=$("consoleProg"); let spinT=null;
  return {
    open(){ out.innerHTML=""; prog.className="progress"; $("consoleWrap").classList.add("open"); },
    close(){ $("consoleWrap").classList.remove("open"); },
    async type(txt,cls="hl"){ const sp=document.createElement("span"); sp.className=cls; out.appendChild(sp);
      for(const ch of txt){ sp.textContent+=ch; await sleep(REDUCED?0:14); } out.append("\n"); },
    line(html){ out.insertAdjacentHTML("beforeend",html+"\n"); },
    spin(txt){ const sp=document.createElement("span"); out.appendChild(sp); out.append("\n"); let i=0;
      const tick=()=>{ sp.innerHTML=`<span class="hl">${SPIN[i++%SPIN.length]}</span> ${txt}`; }; tick(); spinT=setInterval(tick,80);
      return (html)=>{ clearInterval(spinT); sp.innerHTML=html; }; },
    done(ok){ prog.className="progress "+(ok?"done":"fail"); },
  };
}
async function doSync(opts: {quiet?: boolean} = {}){
  if(!SRV||syncing) return; syncing=true; setDot("busy");
  const btn=$("syncBtn"); btn.disabled=true; btn.classList.add("syncing");
  const quiet=opts.quiet, T=term(), before=new Set(resolved.map(t=>t.id));
  try{
    if(!quiet){ T.open(); await T.type(`$ pulse sync --user "${D.user||"?"}"`); }
    const stop = quiet?null:T.spin("conectando con ClickUp y descargando tickets…");
    const t0=performance.now();
    const r=await api("/api/sync",{method:"POST"});
    const secs=((performance.now()-t0)/1000).toFixed(1);
    const nd=await api("/api/data");
    const fresh=nd.tickets.filter(t=>t.status_type==="closed"&&t.closed&&!before.has(t.id));
    if(!quiet){
      stop(`<span class="ok">✓</span> ClickUp: <b>${r.tickets}</b> tickets <span class="dim">(${secs}s)</span>`); await sleep(220);
      T.line(r.timedoctor?`<span class="ok">✓</span> Time Doctor: <b>${r.timedoctor}</b> registros`:`<span class="dim">· Time Doctor: sin archivos</span>`); await sleep(220);
      if(fresh.length){ T.line(`<span class="ok">+</span> <b>${fresh.length}</b> resuelto(s) nuevo(s):`);
        for(const t of fresh.slice(0,6)){ T.line(`  <span class="hl">${t.id}</span> <span class="dim">${esc(t.name.slice(0,48))}</span>`); await sleep(120); }
        if(fresh.length>6) T.line(`  <span class="dim">… y ${fresh.length-6} más</span>`);
      } else T.line(`<span class="dim">= sin tickets resueltos nuevos</span>`);
      await sleep(220); T.line(`<span class="ok">✓</span> dashboard regenerado`); T.done(true);
      await sleep(250); T.line(`<span class="dim">recargando</span> <span class="caret"></span>`); await sleep(900);
    }
    sessionStorage.setItem("pulse.fresh",JSON.stringify(fresh.map(t=>t.id)));
    sessionStorage.setItem("pulse.toast",fresh.length?`+${fresh.length} tickets resueltos nuevos`:`Sincronizado: ${r.tickets} tickets`);
    location.reload();
  }catch(e){
    if(quiet){ toast("Error al sincronizar: "+e.message,5000); }
    else { T.line(`<span class="err">✗ error:</span> ${esc(e.message)}`); T.done(false); T.line(`<span class="dim">presiona Esc o haz clic fuera para cerrar</span>`); }
    setDot("err");
  }finally{ syncing=false; btn.disabled=false; btn.classList.remove("syncing"); }
}
$("consoleWrap").onclick=e=>{ if((e.target as HTMLElement).id==="consoleWrap"&&!syncing) $("consoleWrap").classList.remove("open"); };
$("syncBtn").onclick=()=>{ if(!SRV){ drawer.classList.add("open"); return; } doSync(); };
let autoTimer=null;
function setupAuto(){ clearInterval(autoTimer); if(SRV&&prefs.auto) autoTimer=setInterval(()=>doSync({quiet:true}),prefs.auto*60e3); }
autoPick.onchange=()=>{ prefs.auto=+autoPick.value; applyPrefs(); setupAuto(); toast(prefs.auto?`Sincronización cada ${prefs.auto} min`:"Sincronización automática apagada"); };
if(sessionStorage.getItem("pulse.toast")){ toast(sessionStorage.getItem("pulse.toast")); sessionStorage.removeItem("pulse.toast"); }
refreshAccount(); setupAuto();

// ---------- Animación de números ----------
const REDUCED_MQ = matchMedia("(prefers-reduced-motion: reduce)").matches;
function countUp(root){
  if(REDUCED_MQ) return;
  root.querySelectorAll(".kpi .value").forEach(el=>{
    if(el.dataset.target===undefined) el.dataset.target=el.textContent.trim();   // guarda el valor real una sola vez
    const txt=el.dataset.target, n=parseFloat(txt); if(isNaN(n)) return;
    const dec=(txt.split(".")[1]||"").length, t0=performance.now(), dur=900, run=(el._cu=(el._cu||0)+1);
    const step=now=>{ if(run!==el._cu) return; const k=Math.max(0,Math.min(1,(now-t0)/dur)), e=1-Math.pow(1-k,3); el.textContent=(n*e).toFixed(dec); if(k<1) requestAnimationFrame(step); else el.textContent=txt; };
    requestAnimationFrame(step);
  });
}

// ---------- Tickets ----------
const typeFilter=$("typeFilter");
typeFilter.innerHTML=`<option value="">Todos los tipos</option>`+Object.entries(TYPE_LABEL).map(([k,v])=>`<option value="${k}">${v}</option>`).join("");
let stSel="all";
document.querySelectorAll<HTMLElement>("#stFilter button").forEach(b=>b.onclick=()=>{stSel=b.dataset.s; document.querySelectorAll<HTMLElement>("#stFilter button").forEach(x=>x.setAttribute("aria-pressed",String(x===b))); drawTickets();});
function stClass(t){ return t.status_type==="closed"?"closed":/waiting/.test(t.status)?"wait":"open"; }
function drawTickets(){
  const q=$("q").value.trim().toLowerCase(), ty=typeFilter.value, sort=$("sortBy").value;
  let L=D.tickets.filter(t=>{
    if(t.status_type==="done") return false;                       // cancelados fuera
    if(stSel==="open"&&t.status_type==="closed") return false;
    if(stSel==="closed"&&t.status_type!=="closed") return false;
    if(ty&&tagOf(t,"tipo-")!==ty) return false;
    return !q || `${t.id} ${t.name} ${t.status} ${(t.tags||[]).join(" ")}`.toLowerCase().includes(q);
  });
  const age=t=>((t.closed||now)-t.created);
  L.sort({recent:(a,b)=>b.created-a.created, closed:(a,b)=>(b.closed||0)-(a.closed||0), age:(a,b)=>age(b)-age(a), client:(a,b)=>client(a).localeCompare(client(b))}[sort]);
  $("tCount").textContent=`${L.length} ticket(s)`;
  const fd=ms=>ms?local(ms).toLocaleDateString("es-MX",{timeZone:"UTC",day:"numeric",month:"short"}):"—";
  $("tTable").innerHTML=L.length?`<table><tr><th>Ticket</th><th>Cliente</th><th>Tipo</th><th>Estado</th><th>Creado</th><th>Cerrado</th><th class="num">Días</th></tr>${
    L.map(t=>`<tr class="${FRESH.has(t.id)?"fresh":""}"><td><a href="${url(t)}" target="_blank" rel="noopener">${t.id}</a><div class="sub">${esc(t.name.split(":").slice(1).join(":").trim()||t.name)}</div></td><td>${esc(client(t))}</td><td><span class="pill">${TYPE_LABEL[tagOf(t,"tipo-")]||"—"}</span></td><td><span class="st ${stClass(t)}">${esc(t.status)}</span></td><td>${fd(t.created)}</td><td>${fd(t.closed)}</td><td class="num">${(age(t)/DAY).toFixed(1)}</td></tr>`).join("")}</table>`
    :`<p class="empty">Nada coincide con esos filtros.</p>`;
}
$("q").oninput=drawTickets; typeFilter.onchange=drawTickets; $("sortBy").onchange=drawTickets;

// ---------- Logros ----------
function computeAchievements(){
  const byDay:Record<string,number>={}; resolved.forEach(t=>{const k=dayKey(t.closed); byDay[k]=(byDay[k]||0)+1;});
  const byWeek:Record<string,any[]>={}; resolved.forEach(t=>{const k=weekStart(t.closed); (byWeek[k]=byWeek[k]||[]).push(t);});
  const maxDay=Math.max(0,...Object.values(byDay)), maxWeek=Math.max(0,...Object.values(byWeek).map(a=>a.length));
  const maxClientsWeek=Math.max(0,...Object.values(byWeek).map(a=>new Set(a.map(client)).size));
  const fastest=Math.min(Infinity,...resolved.map(t=>t.closed-t.created));
  const fires=resolved.filter(t=>t.priority==="urgent"||tagOf(t,"tipo-")==="tipo-emergencia").length;
  const oldOpen=open.filter(t=>now-t.created>14*DAY).length;
  const first=resolved.length?Math.min(...resolved.map(t=>t.closed)):null;
  const A=[
    ["first","Primer commit","Resuelve tu primer ticket.",resolved.length,1,"›_"],
    ["w5","Calentando motores","5 tickets en una semana.",maxWeek,5,"5"],
    ["w10","Doble dígito","10 tickets en una semana.",maxWeek,10,"10"],
    ["w20","Modo bestia","20 tickets en una semana.",maxWeek,20,"20"],
    ["d5","Día productivo","5 tickets en un mismo día.",maxDay,5,"⚡"],
    ["d8","Día épico","8 tickets en un mismo día.",maxDay,8,"✦"],
    ["fast","Rayo","Cierra un ticket menos de 4 h después de creado.",fastest<4*36e5?1:0,1,"ϟ"],
    ["fire","Bombero","Resuelve 3 tickets urgentes o de emergencia.",fires,3,"▲"],
    ["clients","Multicliente","Atiende 8 clientes distintos en una semana.",maxClientsWeek,8,"◎"],
    ["inbox","Bandeja al día","Ningún ticket abierto con más de 14 días.",open.length&&oldOpen===0?1:0,1,"✓"],
    ["t50","Medio centenar","50 tickets resueltos en total.",resolved.length,50,"50"],
    ["t100","Centurión","100 tickets resueltos en total.",resolved.length,100,"C"],
  ].map(([id,title,desc,val,goal,icon])=>({id,title,desc,val:Math.min(val,goal),goal,icon,won:val>=goal}));
  // racha: días hábiles seguidos con al menos un cierre (hoy no rompe la racha si aún no cierras)
  let streak=0, d=new Date(local(now)); d.setUTCHours(12,0,0,0);
  const key=x=>x.toISOString().slice(0,10), isWork=x=>x.getUTCDay()%6!==0;
  if(!byDay[key(d)]) d.setUTCDate(d.getUTCDate()-1);
  for(let guard=0;guard<400;guard++){ if(!isWork(d)){ d.setUTCDate(d.getUTCDate()-1); continue; } if(byDay[key(d)]){ streak++; d.setUTCDate(d.getUTCDate()-1);} else break; }
  return {A,streak,first};
}
function drawAchievements(){
  const {A,streak}=computeAchievements(), won=A.filter(a=>a.won);
  $("streak").innerHTML=`<div class="streak"><b>${streak}</b><span>día(s) hábil(es) seguidos cerrando tickets</span></div><p class="sub">${streak?"Cierra al menos un ticket el siguiente día hábil para mantenerla.":"Cierra un ticket hoy para empezar una racha."}</p>`;
  $("achSummary").innerHTML=`<div style="font-size:26px;font-weight:700">${won.length} <span class="sub" style="font-size:14px">de ${A.length} desbloqueados</span></div><div class="bar"><i style="width:${won.length/A.length*100}%"></i></div>`;
  $("achGrid").innerHTML=A.map(a=>`<div class="card ach ${a.won?"won":""}"><div class="medal">${a.icon}</div><div style="flex:1"><h4>${a.title}</h4><p>${a.desc}</p>${a.won?`<span class="when">✓ desbloqueado</span>`:`<div class="bar"><i style="width:${a.val/a.goal*100}%"></i></div><p>${a.val} / ${a.goal}</p>`}</div></div>`).join("");
  // nuevos desbloqueos
  const seen=new Set(JSON.parse(localStorage.getItem("pulse.ach")||"null")||[]);
  const firstRun=localStorage.getItem("pulse.ach")===null;
  const nuevos=won.filter(a=>!seen.has(a.id));
  localStorage.setItem("pulse.ach",JSON.stringify(won.map(a=>a.id)));
  if(nuevos.length&&!firstRun){ $("achBadge").classList.add("on"); setTimeout(()=>toast(`★ Logro desbloqueado: ${nuevos.map(a=>a.title).join(", ")}`,4500),1200); }
}
drawAchievements();

// ---------- Navegación ----------
const VIEWS=["resumen","tickets","tiempo","personaje","base","logros"];
function show(v){
  if(!VIEWS.includes(v)) v="resumen";
  VIEWS.forEach(x=>$("v-"+x).classList.toggle("active",x===v));
  document.querySelectorAll<HTMLElement>(".rail a").forEach(a=>a.dataset.v===v?a.setAttribute("aria-current","page"):a.removeAttribute("aria-current"));
  const view=$("v-"+v); view.querySelectorAll(".card").forEach((c,i)=>c.style.setProperty("--i",String(i)));
  // reinicia animaciones al entrar a la vista
  view.querySelectorAll(".card,.hbar .b i,.bar>i,.wb").forEach(el=>{el.style.animation="none"; el.offsetWidth; el.style.animation="";});
  if(v==="resumen") countUp(view);
  if(v==="tickets") drawTickets();
  if(v==="logros") $("achBadge").classList.remove("on");
  if(v==="personaje"&&window.drawRPG) window.drawRPG();
  if(v==="base"&&window.drawBase) window.drawBase();
  scrollTo({top:0});
}
addEventListener("hashchange",()=>show(location.hash.slice(1)));
addEventListener("keydown",e=>{
  if((e.target as HTMLElement).matches("input,select,textarea")||e.metaKey||e.ctrlKey||e.altKey) return;
  if(e.key>="1"&&e.key<=String(VIEWS.length)){ location.hash=VIEWS[+e.key-1]; }
  else if(e.key==="s"){ $("syncBtn").click(); }
  else if(e.key==="/"){ e.preventDefault(); location.hash="tickets"; setTimeout(()=>$("q").focus(),50); }
});
show(location.hash.slice(1));

// Puente temporal (paso 1 de la migración): boot.js, rpg.js y room.js aún leen esto.
window.PulseApp = {D, esc, resolved, open, show, computeAchievements, client, dayKey, pts, tagOf};
