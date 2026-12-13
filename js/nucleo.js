// Pulso · utilidades de la app.

export const VERSION = "0.2.1";

export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];
export const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID().slice(0, 13) : Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
export const clonar = (o) => JSON.parse(JSON.stringify(o));

export function escapar(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export function preferencia(clave, porDefecto) {
  try {
    const v = localStorage.getItem(`pulso:${clave}`);
    return v === null ? porDefecto : JSON.parse(v);
  } catch {
    return porDefecto;
  }
}
export function guardarPreferencia(clave, valor) {
  try { localStorage.setItem(`pulso:${clave}`, JSON.stringify(valor)); } catch {}
}

function aleatorio(n, prefijo = "") {
  const letras = "abcdefghijkmnpqrstuvwxyz23456789";
  const b = crypto.getRandomValues(new Uint8Array(n));
  return prefijo + [...b].map((x) => letras[x % letras.length]).join("");
}
// Tema de ntfy difícil de adivinar (cualquiera que lo conozca podría leer tus avisos).
export const temaAleatorio = () => aleatorio(12, "pulso-");
// Semilla del horario al azar de cada día (la app y el revisor llegan a las mismas horas con ella).
export const semillaAleatoria = () => aleatorio(16);

// ---------- números ----------
export const decimal = (x, d = 1) => (x == null || !isFinite(x) ? "—" : Number(x).toLocaleString("es-CO", { minimumFractionDigits: d, maximumFractionDigits: d }));
export const entero = (x) => (x == null || !isFinite(x) ? "—" : Math.round(x).toLocaleString("es-CO"));
export const porcentaje = (x) => (x == null || !isFinite(x) ? "—" : `${Math.round(x * 100)} %`);

// ---------- fechas ----------
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
export const nombreDia = (i) => DIAS[i];

export function horaCorta(ts, zona) {
  return new Date(ts).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit", timeZone: zona || undefined });
}

export function fechaBonita(iso) {
  const [a, m, d] = iso.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d, 12));
  return `${DIAS[f.getUTCDay()]} ${d} ${MESES[m - 1]}`;
}

export function hace(ts, ahora = Date.now()) {
  if (!ts) return "";
  const s = Math.round((ahora - ts) / 1000);
  if (s < 60) return "hace un momento";
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return `hace ${d} día${d === 1 ? "" : "s"}`;
}

export function minutosTexto(min) {
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}
