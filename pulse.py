#!/usr/bin/env python3
"""Pulse - your work rhythm.

Uso:
  python3 pulse.py sync      # baja tus tickets de ClickUp (necesita token, ver README)
  python3 pulse.py td        # importa los CSV de Time Doctor en data/timedoctor/
  python3 pulse.py build     # genera site/public/data.js con todo
  python3 pulse.py all       # sync + td + build
  python3 pulse.py open      # igual que serve (el sitio compilado con Vite necesita servidor)
  python3 pulse.py serve     # dashboard completo: login, sync y Time Doctor desde la interfaz
  python3 pulse.py start     # TODO en uno (= npm start): instala, compila, recompila al editar y sirve

Modo demo: en ajustes pega el token  pulse-demo-max  (o botón "Modo demo") → datos falsos con todo
desbloqueado en data/demo/. "Salir del demo" regresa a tus datos; tu token real no se toca.

Solo usa la libreria estandar de Python. La interfaz (site/) se compila con Vite a dist/:
  npm install && npm run build   # una vez, y cada que cambie el codigo de site/
  npm run dev                    # opcional: Vite en caliente (sin login/sync, solo vista)
"""
import csv, glob, json, os, re, secrets, shutil, subprocess, sys, threading, time, urllib.error, urllib.request, webbrowser
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "data")
SITE = os.path.join(ROOT, "site")
DIST = os.path.join(ROOT, "dist")                     # salida de `npm run build`
DATA_JS = os.path.join(SITE, "public", "data.js")     # datos para la interfaz (no se sube a git)
TICKETS = os.path.join(DATA, "tickets.json")
TD_DIR = os.path.join(DATA, "timedoctor")
TD_JSON = os.path.join(DATA, "timedoctor.json")
KEYCHAIN_SERVICE = "pulse-clickup"
API = "https://api.clickup.com/api/v2"


# ---------- ClickUp ----------
def clickup_token():
    tok = os.environ.get("CLICKUP_TOKEN")
    if tok:
        return tok.strip()
    try:
        return subprocess.check_output(
            ["security", "find-generic-password", "-s", KEYCHAIN_SERVICE, "-w"],
            stderr=subprocess.DEVNULL, text=True).strip()
    except Exception:
        return None


def save_token(token):
    subprocess.run(["security", "add-generic-password", "-U", "-a", os.environ.get("USER", "pulse"),
                    "-s", KEYCHAIN_SERVICE, "-w", token], check=True, capture_output=True)


def delete_token():
    subprocess.run(["security", "delete-generic-password", "-s", KEYCHAIN_SERVICE], capture_output=True)


def whoami(token):
    return get("/user", token)["user"]


def get(path, token):
    req = urllib.request.Request(API + path, headers={"Authorization": token})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def sync():
    if demo_on():
        return make_demo()
    token = clickup_token()
    if not token:
        raise RuntimeError("No hay token de ClickUp. Conectalo desde el dashboard (python3 pulse.py serve) "
                           f'o con: security add-generic-password -a "$USER" -s {KEYCHAIN_SERVICE} -w')
    me = get("/user", token)["user"]
    teams = get("/team", token)["teams"]
    out = []
    for team in teams:
        page = 0
        while True:
            q = (f"/team/{team['id']}/task?assignees[]={me['id']}&include_closed=true"
                 f"&subtasks=true&page={page}")
            res = get(q, token)
            for t in res.get("tasks", []):
                st = t.get("status") or {}
                closed = t.get("date_closed") or t.get("date_done")
                out.append({
                    "id": t.get("custom_id") or t["id"],
                    "name": t.get("name", ""),
                    "url": t.get("url"),
                    "status": st.get("status", ""),
                    "status_type": st.get("type", ""),
                    "priority": (t.get("priority") or {}).get("priority"),
                    "tags": [g["name"] for g in t.get("tags", [])],
                    "created": int(t["date_created"]),
                    "closed": int(closed) if closed else None,
                    "comments": None,
                    "list": (t.get("list") or {}).get("name"),
                })
            if res.get("last_page", True) or not res.get("tasks"):
                break
            page += 1
    json.dump({"synced_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
               "source": "ClickUp API", "user": me.get("username"),
               "user_id": me.get("id"), "tickets": out},
              open(TICKETS, "w"), ensure_ascii=False, indent=1)
    print(f"ClickUp: {len(out)} tickets guardados")
    return len(out)


# ---------- Time Doctor (CSV exportado) ----------
def parse_duration(v):
    v = (v or "").strip().lower()
    if not v:
        return 0
    m = re.fullmatch(r"(\d+):(\d{1,2})(?::(\d{1,2}))?", v)
    if m:
        h, mi, s = int(m[1]), int(m[2]), int(m[3] or 0)
        return h * 3600 + mi * 60 + s
    m = re.findall(r"(\d+(?:\.\d+)?)\s*([hms])", v)
    if m:
        return int(sum(float(n) * {"h": 3600, "m": 60, "s": 1}[u] for n, u in m))
    try:
        return int(float(v.replace(",", ".")) * 3600)  # horas decimales
    except ValueError:
        return 0


def parse_date(v):
    v = (v or "").strip()
    for cand in (v, v.split(" ")[0], v[:10]):
        for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%d/%m/%Y", "%b %d, %Y", "%d %b %Y",
                    "%Y-%m-%d %H:%M:%S", "%m/%d/%Y %H:%M", "%a, %b %d, %Y"):
            try:
                return datetime.strptime(cand, fmt).date().isoformat()
            except ValueError:
                pass
    m = re.search(r"\d{4}-\d{2}-\d{2}", v)
    return m.group(0) if m else None


def pick(headers, *words):
    for h in headers:
        hl = h.lower()
        if any(w in hl for w in words):
            return h
    return None


def import_td():
    if demo_on():   # en demo, Time Doctor también es falso (lo genera make_demo)
        return len(json.load(open(TD_JSON))["entries"]) if os.path.exists(TD_JSON) else 0
    files = sorted(glob.glob(os.path.join(TD_DIR, "*.csv")))
    if not files:
        print("Time Doctor: no hay CSV en data/timedoctor/ (se omite)")
        return 0
    rows = []
    for f in files:
        with open(f, newline="", encoding="utf-8-sig") as fh:
            rd = csv.DictReader(fh)
            hd = rd.fieldnames or []
            c_date = pick(hd, "date", "fecha", "day", "start")
            c_dur = pick(hd, "duration", "tracked", "total time", "time worked", "hours", "horas", "time")
            c_task = pick(hd, "task", "tarea")
            c_proj = pick(hd, "project", "proyecto")
            if not (c_date and c_dur):
                print(f"  ! {os.path.basename(f)}: no encontre columnas de fecha/duracion en {hd}")
                continue
            for r in rd:
                d, s = parse_date(r.get(c_date)), parse_duration(r.get(c_dur))
                if not d or not s:
                    continue
                task = (r.get(c_task) or "") if c_task else ""
                tk = re.search(r"TKT-\d+", f"{task} {r.get(c_proj) or ''}", re.I)
                rows.append({"date": d, "seconds": s, "task": task,
                             "project": (r.get(c_proj) or "") if c_proj else "",
                             "ticket": tk.group(0).upper() if tk else None})
    # sin duplicados si exportas periodos que se enciman
    uniq = {json.dumps(r, sort_keys=True): r for r in rows}
    json.dump({"imported_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
               "entries": list(uniq.values())}, open(TD_JSON, "w"), ensure_ascii=False, indent=1)
    print(f"Time Doctor: {len(uniq)} registros de {len(files)} archivo(s)")
    return len(uniq)


# ---------- Sitio ----------
def build():
    if demo_on() and not os.path.exists(TICKETS):
        make_demo()
    data = json.load(open(TICKETS))
    data["timedoctor"] = json.load(open(TD_JSON))["entries"] if os.path.exists(TD_JSON) else []
    os.makedirs(os.path.dirname(DATA_JS), exist_ok=True)
    with open(DATA_JS, "w") as fh:
        fh.write("window.PULSE = " + json.dumps(data, ensure_ascii=False) + ";\n")
    print(f"Datos listos: {DATA_JS}")


# ---------- Servidor local (solo 127.0.0.1) ----------
def serve(port=8765):
    if not os.path.exists(os.path.join(DIST, "index.html")):
        sys.exit("Falta compilar la interfaz: corre `npm install && npm run build` y vuelve a intentar.")
    from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
    lock = threading.Lock()
    origin = f"http://127.0.0.1:{port}"
    secret = secrets.token_urlsafe(24)   # se inyecta en la pagina; otras webs no lo conocen

    class H(SimpleHTTPRequestHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=DIST, **k)

        def log_message(self, fmt, *args):
            pass

        def send_json(self, code, obj):
            body = json.dumps(obj, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def allowed(self):
            return (self.headers.get("Host") == f"127.0.0.1:{port}"
                    and self.headers.get("Origin") in (None, origin)
                    and self.headers.get("X-Pulse") == secret)

        def body(self, limit=20_000_000):
            n = int(self.headers.get("Content-Length") or 0)
            if n > limit:
                raise ValueError("archivo demasiado grande")
            return self.rfile.read(n)

        def do_GET(self):
            if self.headers.get("Host") != f"127.0.0.1:{port}":
                return self.send_error(403)
            path = self.path.split("?")[0]
            if path in ("/", "/index.html"):
                html = open(os.path.join(DIST, "index.html"), encoding="utf-8").read()
                html = html.replace("<head>", f'<head>\n<script>window.PULSE_SERVER={{secret:"{secret}"}};</script>', 1)
                b = html.encode()
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                return self.wfile.write(b)
            if path == "/data.js":
                self.send_response(200)
                self.send_header("Content-Type", "application/javascript; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                b = open(DATA_JS, "rb").read()   # siempre el mas reciente, no la copia de dist/
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                return self.wfile.write(b)
            if path == "/api/data":
                if not self.allowed():
                    return self.send_error(403)
                return self.send_json(200, json.load(open(TICKETS)))
            if path == "/api/status":
                if not self.allowed():
                    return self.send_error(403)
                if demo_on():
                    return self.send_json(200, {"connected": True, "demo": True, "td_files": [],
                                                "user": {"name": "Modo demo (datos falsos)", "email": "token pulse-demo-max"}})
                tok = clickup_token()
                info = {"connected": bool(tok), "user": None, "td_files": sorted(
                    os.path.basename(f) for f in glob.glob(os.path.join(TD_DIR, "*.csv")))}
                if tok:
                    try:
                        u = whoami(tok)
                        info["user"] = {"name": u.get("username"), "email": u.get("email")}
                    except Exception as e:
                        info["error"] = f"El token guardado no funciona ({e})"
                return self.send_json(200, info)
            if re.fullmatch(r"/(assets/)?[A-Za-z0-9_-]+\.(js|css|png|svg|ico|json|webmanifest|woff2?)", path):
                return super().do_GET()   # archivos estaticos de dist/
            return self.send_error(404)

        def do_POST(self):
            if not self.allowed():
                return self.send_error(403)
            path = self.path.split("?")[0]
            try:
                if path == "/api/token":
                    tok = (json.loads(self.body(10_000) or b"{}").get("token") or "").strip()
                    if tok.lower() in DEMO_TOKENS:
                        with lock:
                            set_demo(True)
                            make_demo()
                            build()
                        return self.send_json(200, {"user": {"name": "Modo demo", "email": ""}, "demo": True})
                    if not re.fullmatch(r"pk_[A-Za-z0-9_]+", tok):
                        return self.send_json(400, {"error": "Eso no parece un token personal de ClickUp (empieza con pk_)."})
                    try:
                        u = whoami(tok)
                    except urllib.error.HTTPError:
                        return self.send_json(401, {"error": "ClickUp rechazo el token."})
                    save_token(tok)
                    return self.send_json(200, {"user": {"name": u.get("username"), "email": u.get("email")}})
                if path == "/api/logout":
                    if demo_on():   # salir del demo: tu token real sigue en el Llavero
                        with lock:
                            set_demo(False)
                            build()
                        return self.send_json(200, {"ok": True, "reload": True})
                    delete_token()
                    return self.send_json(200, {"ok": True})
                if path == "/api/sync":
                    with lock:
                        n = sync()
                        m = import_td()
                        build()
                    return self.send_json(200, {"tickets": n, "timedoctor": m})
                if path.startswith("/api/timedoctor") and demo_on():
                    return self.send_json(400, {"error": "En modo demo no se suben ni borran CSV. Desconecta el demo primero."})
                if path == "/api/timedoctor":
                    name = re.sub(r"[^A-Za-z0-9._-]", "_", os.path.basename(self.headers.get("X-Filename") or "")).lstrip(".") or "export.csv"
                    if not name.lower().endswith(".csv"):
                        name += ".csv"
                    data = self.body()
                    with lock:
                        with open(os.path.join(TD_DIR, name), "wb") as fh:
                            fh.write(data)
                        m = import_td()
                        build()
                    return self.send_json(200, {"file": name, "timedoctor": m})
                if path == "/api/timedoctor/clear":
                    with lock:
                        for f in glob.glob(os.path.join(TD_DIR, "*.csv")):
                            os.remove(f)
                        if os.path.exists(TD_JSON):
                            os.remove(TD_JSON)
                        build()
                    return self.send_json(200, {"ok": True})
            except Exception as e:
                return self.send_json(500, {"error": str(e)})
            return self.send_error(404)

    try:
        srv = ThreadingHTTPServer(("127.0.0.1", port), H)
    except OSError as e:
        if e.errno != 48:   # 48 = puerto ocupado (macOS)
            raise
        sys.exit(f"El puerto {port} ya está en uso (¿otro Pulse abierto?). Ciérralo con Ctrl+C en su terminal,\n"
                 f"o mira cuál es con: lsof -iTCP:{port} -sTCP:LISTEN   · O usa otro puerto: python3 pulse.py start {port+1}")
    print(f"Pulse corriendo en {origin}  (Ctrl+C para detener)")
    webbrowser.open(origin)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


# ---------- Modo demo: token falso "pulse-demo-max" ----------
# Datos inventados en data/demo/ para probar la interfaz con todo desbloqueado.
# Nunca toca tus datos reales (data/tickets.json, CSV de Time Doctor) ni tu token en el Llavero.
DEMO_DIR = os.path.join(DATA, "demo")
DEMO_FLAG = os.path.join(DEMO_DIR, "ACTIVO")
DEMO_TOKENS = ("pulse-demo-max", "demo")
REAL_PATHS = (TICKETS, TD_JSON)


def demo_on():
    return os.path.exists(DEMO_FLAG)


def apply_mode():
    """Apunta TICKETS/TD_JSON a data/demo/ si el modo demo está activo."""
    global TICKETS, TD_JSON
    if demo_on():
        TICKETS, TD_JSON = os.path.join(DEMO_DIR, "tickets.json"), os.path.join(DEMO_DIR, "timedoctor.json")
    else:
        TICKETS, TD_JSON = REAL_PATHS


def set_demo(on):
    if on:
        os.makedirs(DEMO_DIR, exist_ok=True)
        open(DEMO_FLAG, "w").write("Borra este archivo (o usa Desconectar) para volver a tus datos reales.\n")
    elif demo_on():
        os.remove(DEMO_FLAG)
    apply_mode()


def make_demo(seed=7):
    """~400 tickets resueltos en 6 meses (todos los días hábiles hasta hoy) + Time Doctor."""
    import random
    from datetime import timedelta
    rng = random.Random(seed)
    clients = ["Northbridge Legal", "Rivera & Stone Law", "Halcyon Injury Group", "Marlowe Family Law", "Pinecrest Attorneys",
               "Ortega Trial Lawyers", "Bluewater Legal", "Kessler & Vance", "Summit Defense Firm", "Lumen Law Partners",
               "Ashford Injury Center", "Redwood Estate Law", "Crescent Legal Aid", "Ironside Litigation", "Vega Immigration Law",
               "Copperline Attorneys"]
    work = {"tipo-quick-edit": ["Update phone number in header", "Swap hero image on homepage", "Add new attorney bio",
                                "Fix typo on practice area page", "Update office hours in footer"],
            "tipo-fix-bug": ["Contact form not sending", "Mobile menu not opening", "Broken links on blog",
                             "Images missing after update", "Popup covering CTA on mobile"],
            "tipo-config-setup": ["Set up GA4 conversions", "Configure 301 redirects", "Install SSL on new domain",
                                  "Connect CallRail numbers", "Set up SMTP for forms"],
            "tipo-optimizacion": ["Improve mobile PageSpeed", "Lazy load YouTube embeds", "Optimize LCP image",
                                  "Reduce unused CSS", "Defer chat widget script"],
            "tipo-build": ["Build new landing page", "Create location page template", "Build FAQ module",
                           "New results page layout", "Build Spanish version of homepage"],
            "tipo-emergencia": ["Site down — 500 error", "Malware warning on Google", "Forms losing leads", "Homepage blank"]}
    types = list(work)
    tw = [30, 22, 14, 12, 12, 10]
    cats = ["cat-seo", "cat-content", "cat-layout", "cat-tracking", "cat-shortcodes"]
    MX = timedelta(hours=-6)
    now = datetime.now(timezone.utc)
    today = (now + MX).date()
    ms = lambda dt: int(dt.timestamp() * 1000)
    tickets, td, n = [], [], 90000
    big_week = today - timedelta(days=today.weekday() + 14)       # lunes de hace 2 semanas: semana de 25 tickets
    for back in range(182, -1, -1):
        day = today - timedelta(days=back)
        if day.weekday() >= 5:
            continue
        k = 5 if big_week <= day < big_week + timedelta(days=5) else rng.choice([1, 2, 2, 3, 3, 3, 4])
        if back == 30:
            k = 9                                                     # día épico
        start = datetime(day.year, day.month, day.day, 9, tzinfo=timezone.utc) - MX
        for i in range(k):
            closed = start + timedelta(minutes=rng.randint(0, 9 * 60))
            if closed > now - timedelta(minutes=5):
                if back == 0 and i == 0:
                    closed = now - timedelta(minutes=rng.randint(5, 30))   # siempre hay cierre hoy (racha)
                else:
                    continue
            typ = rng.choices(types, tw)[0]
            fast = rng.random() < .45
            created = closed - timedelta(minutes=rng.randint(30, 230) if fast else rng.randint(300, 6 * 24 * 60))
            pr = "urgent" if typ == "tipo-emergencia" else rng.choices(["urgent", "high", "normal", "low"], [6, 20, 58, 16])[0]
            tags = ["dev-911", typ, rng.choice(cats)] + (["cliente-directo"] if rng.random() < .2 else [])
            n += rng.randint(1, 9)
            tickets.append({"id": f"TKT-{n}", "name": f"{rng.choice(clients)}: {rng.choice(work[typ])}", "url": "#demo",
                            "status": "complete", "status_type": "closed", "priority": pr, "tags": tags,
                            "created": ms(created), "closed": ms(closed), "comments": None, "list": "Dev 911 Ticket"})
            if back <= 60:
                td.append({"date": (closed + MX).date().isoformat(), "seconds": rng.randint(20, 150) * 60,
                           "task": tickets[-1]["id"] + " " + tickets[-1]["name"].split(": ")[1],
                           "project": tickets[-1]["name"].split(":")[0], "ticket": tickets[-1]["id"]})
    for i in range(4):                                                # bandeja: abiertos recientes
        n += 3
        typ = rng.choice(types)
        tickets.append({"id": f"TKT-{n}", "name": f"{rng.choice(clients)}: {rng.choice(work[typ])}", "url": "#demo",
                        "status": rng.choice(["in progress", "open", "review"]), "status_type": "custom",
                        "priority": rng.choice(["high", "normal"]), "tags": ["dev-911", typ, rng.choice(cats)],
                        "created": ms(now - timedelta(hours=rng.randint(2, 96))), "closed": None, "comments": None,
                        "list": "Dev 911 Ticket"})
    os.makedirs(DEMO_DIR, exist_ok=True)
    json.dump({"synced_at": now.isoformat(timespec="seconds"), "source": "Demo (datos falsos)", "user": "Demo Dev",
               "user_id": 0, "demo": True, "tickets": tickets[::-1]},
              open(os.path.join(DEMO_DIR, "tickets.json"), "w"), ensure_ascii=False, indent=1)
    json.dump({"imported_at": now.isoformat(timespec="seconds"), "entries": td},
              open(os.path.join(DEMO_DIR, "timedoctor.json"), "w"), ensure_ascii=False, indent=1)
    print(f"Demo: {sum(t['closed'] is not None for t in tickets)} tickets resueltos falsos generados")
    return len(tickets)


# ---------- Todo en uno: datos + Vite en modo watch + servidor ----------
def node_env():
    """PATH con Node: el del sistema o el de nvm (nvm no se carga fuera de la terminal)."""
    env = dict(os.environ)
    if not shutil.which("npm", path=env.get("PATH")):
        bins = sorted(glob.glob(os.path.expanduser("~/.nvm/versions/node/*/bin")),
                      key=lambda b: [int(x) for x in re.findall(r"\d+", b.split("/node/")[1])])
        if not bins:
            sys.exit("No encuentro Node.js. Instálalo (nvm install --lts) y vuelve a intentar.")
        env["PATH"] = bins[-1] + os.pathsep + env.get("PATH", "")
    return env


def start(port=8765):
    env = node_env()
    if not os.path.isdir(os.path.join(ROOT, "node_modules")):
        print("Instalando dependencias (solo la primera vez)…")
        subprocess.run(["npm", "install"], cwd=ROOT, env=env, check=True)
    build()
    index = os.path.join(DIST, "index.html")
    t0 = time.time()
    # vite build --watch: compila ahora y otra vez cada que cambie algo en site/
    watcher = subprocess.Popen(["npx", "vite", "build", "--watch", "--logLevel", "warn"], cwd=ROOT, env=env)
    try:
        while not (os.path.exists(index) and os.path.getmtime(index) >= t0 - 1):
            if watcher.poll() is not None:
                sys.exit("Vite no pudo compilar; revisa el error de arriba.")
            time.sleep(0.2)
        print("Interfaz compilada; se recompila sola al guardar cambios en site/ (recarga la página para verlos).")
        serve(port)
    finally:
        watcher.terminate()
        try:
            watcher.wait(5)
        except subprocess.TimeoutExpired:
            watcher.kill()


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "build"
    apply_mode()
    if demo_on():
        print("** Modo demo activo (datos falsos). Para salir: Desconectar en ajustes, o borra data/demo/ACTIVO **")
    os.makedirs(TD_DIR, exist_ok=True)
    if cmd in ("sync", "all"):
        sync()
    if cmd in ("td", "all"):
        import_td()
    if cmd in ("build", "all", "sync", "td"):
        build()
    if cmd == "start":
        start(int(sys.argv[2]) if len(sys.argv) > 2 else 8765)
    if cmd in ("serve", "open"):
        build()
        serve(int(sys.argv[2]) if len(sys.argv) > 2 else 8765)
