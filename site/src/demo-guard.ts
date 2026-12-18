// Modo demo (token "pulse-demo-max"): los datos falsos dejan rastro en localStorage
// (logros vistos, nivel guardado, cuarto, retos). Al entrar se respalda tu progreso real
// y al salir se restaura, para que el demo no te arruine las notificaciones reales.
// Tus ajustes visuales (pulse.prefs) se quedan como estén.
const KEEP = "pulse.prefs", BACKUP = "pulse.demo.backup";
const ours = () => Object.keys(localStorage).filter(k => k.startsWith("pulse.") && k !== KEEP && k !== BACKUP);
const demo = !!window.PULSE?.demo, saved = localStorage.getItem(BACKUP);

if (demo && saved === null) {
  const snap: Record<string, string> = {};
  ours().forEach(k => { snap[k] = localStorage.getItem(k)!; });
  localStorage.setItem(BACKUP, JSON.stringify(snap));
} else if (!demo && saved !== null) {
  ours().forEach(k => localStorage.removeItem(k));
  Object.entries(JSON.parse(saved) as Record<string, string>).forEach(([k, v]) => localStorage.setItem(k, v));
  localStorage.removeItem(BACKUP);
}
export {};
