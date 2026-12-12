// Pulso · el horario de avisos al azar. Módulo puro: lo usan la app (en el navegador) y el revisor (en GitHub Actions).
//
// Cada día activo se parte la franja en que estás despierto en tantos bloques como avisos quieras, y en cada bloque
// se elige un minuto al azar (muestreo estratificado, como en ESMira y la mayoría de estudios de muestreo de experiencias).
// Los bordes de cada bloque se dejan libres para que entre dos avisos siempre haya al menos la separación mínima.
// El azar sale de una semilla tuya más la fecha: así la app y el revisor llegan a las mismas horas sin hablarse.

export const ZONA = "America/Bogota";
const MIN = 60 * 1000;

// ---------- zonas horarias ----------
const formatos = new Map();
function partesEn(ts, zona) {
  let f = formatos.get(zona);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: zona, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short" });
    formatos.set(zona, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return { anio: +p.year, mes: +p.month, dia: +p.day, hora: +p.hour % 24, minuto: +p.minute, segundo: +p.second, semana: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) };
}

const dos = (n) => String(n).padStart(2, "0");
export function fechaEn(ts, zona = ZONA) {
  const p = partesEn(ts, zona);
  return `${p.anio}-${dos(p.mes)}-${dos(p.dia)}`;
}
export function minutoDelDia(ts, zona = ZONA) {
  const p = partesEn(ts, zona);
  return p.hora * 60 + p.minuto;
}
export function diaSemana(fechaISO) {
  const [a, m, d] = fechaISO.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
}
export function sumarDias(fechaISO, n) {
  const [a, m, d] = fechaISO.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d + n));
  return `${f.getUTCFullYear()}-${dos(f.getUTCMonth() + 1)}-${dos(f.getUTCDate())}`;
}
export function diasEntre(desde, hasta) {
  const a = Date.UTC(...desde.split("-").map((x, i) => (i === 1 ? x - 1 : +x)));
  const b = Date.UTC(...hasta.split("-").map((x, i) => (i === 1 ? x - 1 : +x)));
  return Math.round((b - a) / 864e5);
}

// "2026-12-12" + "08:30" en esa zona → milisegundos UTC.
export function aUtc(fechaISO, hhmm, zona = ZONA) {
  const [a, m, d] = fechaISO.split("-").map(Number);
  const [h, mi] = String(hhmm || "00:00").split(":").map(Number);
  const deseado = Date.UTC(a, m - 1, d, h, mi);
  let t = deseado;
  for (let i = 0; i < 3; i++) {
    const p = partesEn(t, zona);
    const visto = Date.UTC(p.anio, p.mes - 1, p.dia, p.hora, p.minuto);
    const dif = deseado - visto;
    if (!dif) break;
    t += dif;
  }
  return t;
}

// ---------- azar con semilla ----------
function hash32(texto) {
  let h = 1779033703 ^ texto.length;
  for (let i = 0; i < texto.length; i++) {
    h = Math.imul(h ^ texto.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}
export function azar(semilla) {
  let a = hash32(String(semilla));
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- ajustes ----------
export const HORARIO_INICIAL = () => [
  { activo: true, inicio: "10:00", fin: "23:00" }, // domingo
  { activo: true, inicio: "08:00", fin: "22:30" },
  { activo: true, inicio: "08:00", fin: "22:30" },
  { activo: true, inicio: "08:00", fin: "22:30" },
  { activo: true, inicio: "08:00", fin: "22:30" },
  { activo: true, inicio: "08:00", fin: "22:30" },
  { activo: true, inicio: "10:00", fin: "23:00" }, // sábado
];

export function normalizarHorario(aj = {}) {
  const base = HORARIO_INICIAL();
  const h = Array.isArray(aj.horario) && aj.horario.length === 7 ? aj.horario : base;
  return h.map((d, i) => ({
    activo: d?.activo !== false,
    inicio: /^\d{2}:\d{2}$/.test(d?.inicio || "") ? d.inicio : base[i].inicio,
    fin: /^\d{2}:\d{2}$/.test(d?.fin || "") ? d.fin : base[i].fin,
  }));
}

export function enPausa(aj, fechaISO) {
  if (aj.activo === false) return true;
  if (aj.pausaHasta && fechaISO <= aj.pausaHasta) return true;
  return false;
}

// Los avisos de un día: [{ id, t, tipo: "aviso" | "cierre", n }], ordenados.
// n = 1 es el primero del día (lleva las preguntas de la mañana, como el sueño).
export function planDelDia(aj, fechaISO) {
  const zona = aj.zona || ZONA;
  const dia = normalizarHorario(aj)[diaSemana(fechaISO)];
  if (!dia.activo) return [];
  const ini = aUtc(fechaISO, dia.inicio, zona);
  let fin = aUtc(fechaISO, dia.fin, zona);
  if (fin <= ini) fin += 24 * 60 * MIN; // termina después de medianoche
  const n = Math.max(1, Math.min(12, Math.round(Number(aj.avisosPorDia) || 5)));
  const sep = Math.max(10, Number(aj.separacionMin) || 45) * MIN;
  const lista = [];
  let finAvisos = fin;
  if (aj.cierre) {
    const tc = fin - 30 * MIN;
    lista.push({ t: tc, tipo: "cierre" });
    finAvisos = tc - Math.min(sep, 60 * MIN);
  }
  const largo = (finAvisos - ini) / n;
  if (largo > 5 * MIN) {
    const margen = Math.min(sep / 2, largo * 0.45);
    const r = azar(`${aj.semilla || "pulso"}|${fechaISO}|${n}`);
    for (let k = 0; k < n; k++) {
      const desde = ini + k * largo + margen;
      const t = desde + r() * (largo - 2 * margen);
      lista.push({ t: Math.round(t / MIN) * MIN, tipo: "aviso" });
    }
  }
  lista.sort((a, b) => a.t - b.t);
  let k = 0;
  return lista.map((x) => {
    const p = partesEn(x.t, zona);
    const id = `${fechaISO}-${x.tipo === "cierre" ? "c" : dos(p.hora) + dos(p.minuto)}`;
    return { id, t: x.t, tipo: x.tipo, n: x.tipo === "aviso" ? ++k : 0 };
  });
}

// La fecha a la que pertenece un aviso, por su id ("2026-12-12-1437" → "2026-12-12").
export const fechaDeId = (id) => (/^\d{4}-\d{2}-\d{2}/.exec(id || "") || [null])[0];
