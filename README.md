# Pulse

Tu ritmo de trabajo: tickets resueltos, producción, tiempos y bandeja, en un sitio local.

## Uso diario
```bash
python3 ~/Documents/pulse/pulse.py serve
```
Abre http://127.0.0.1:8765. Desde **⚙ ajustes**:
- **Cuenta ClickUp:** pega tu token personal (ClickUp → avatar → Settings → Apps → API Token). Se verifica y se
  guarda en el llavero de tu Mac. Pulse usa los tickets del dueño del token. "Desconectar" lo borra del llavero.
- **sync** (barra de arriba): baja tus tickets y regenera el dashboard. También puedes programar sincronización
  automática cada 15/30/60 min mientras la pestaña esté abierta.
- **Time Doctor:** exporta tu reporte de horas a CSV y súbelo desde ahí. Si la tarea incluye `TKT-12345`,
  Pulse calcula las horas por ticket.

Sin el servidor (`python3 pulse.py open`) el dashboard se abre en modo de solo lectura.
El servidor solo escucha en tu Mac (127.0.0.1) y rechaza peticiones que no vengan del propio dashboard.

Por terminal también funciona: `python3 pulse.py all` (sync + Time Doctor + build).

## Personalizar
- Botón **⚙ tema**: 7 temas (Tokyo Night, Tokyo Storm, Catppuccin, Dracula, Matrix, Tokyo Day, Paper),
  color de acento, tipografía, redondez, brillo neón y líneas CRT. Se guarda en el navegador.
- Tema nuevo: copia un bloque `[data-theme="..."]` en el CSS de `site/index.html` y agrégalo a `THEMES`.
- Puntos por tipo de ticket, zona horaria e inicio de semana: constantes al inicio del `<script>`.

## Archivos
- `pulse.py` — sync de ClickUp, importador de Time Doctor y build (solo Python estándar).
- `data/tickets.json`, `data/timedoctor.json` — datos.
- `site/index.html` + `site/data.js` — el dashboard (abre sin servidor).
