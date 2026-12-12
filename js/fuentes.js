// Pulso · lee tus otras apps SIN escribir nada en ellas, para cruzarlas con tus respuestas.
//
// Todas viven en airktcher27.github.io, así que comparten "origen" con Pulso: desde aquí se puede abrir la base
// local (IndexedDB) de cada app y, con la clave que esa app ya guardó en este dispositivo, bajar y descifrar lo
// último de su repo de datos (como hace Inicio). Nunca se modifica nada de otra app: lo bajado se mezcla en memoria.
// Funciona en los dispositivos donde ya abriste cada app al menos una vez.
import { createGithub } from "./comun/github.js";
import { decryptJson } from "./comun/crypto.js";
import { mergeRecords } from "./comun/merge.js";
import { fechaEn, minutoDelDia, diaSemana, sumarDias, ZONA } from "./horario.js";

export const APPS = {
  gym: { nombre: "Gym", db: "gym", cfg: "gym:sync" },
  semestre: { nombre: "Semestre", db: "semestre", cfg: "semestre:sync" },
  finanzas: { nombre: "Finanzas", db: "finanzas", cfg: "finanzas.cfg" },
  paideia: { nombre: "Paideia", db: "paideia", cfg: "paideia:sync" },
  notas: { nombre: "Notas", db: "notas", cfg: "notas:sync" },
};

function leerConfig(id) {
  try {
    const c = JSON.parse(localStorage.getItem(APPS[id].cfg));
    return c && c.owner && c.repo && c.token ? c : null;
  } catch {
    return null;
  }
}

function abrirSiExiste(nombre) {
  return new Promise((resolve) => {
    let nueva = false;
    const req = indexedDB.open(nombre);
    req.onupgradeneeded = (e) => {
      if (e.oldVersion === 0) { nueva = true; req.transaction.abort(); }
    };
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("records") || !db.objectStoreNames.contains("meta")) { db.close(); resolve(null); return; }
      resolve(db);
    };
    req.onerror = (e) => { if (nueva) e.preventDefault(); resolve(null); };
    req.onblocked = () => resolve(null);
  });
}
const pedir = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

async function leerLocal(id) {
  if (indexedDB.databases) {
    try { if (!(await indexedDB.databases()).some((d) => d.name === APPS[id].db)) return null; } catch {}
  }
  const db = await abrirSiExiste(APPS[id].db);
  if (!db) return null;
  try {
    const t = db.transaction(["records", "meta"], "readonly");
    const filas = await pedir(t.objectStore("records").getAll());
    const clave = await pedir(t.objectStore("meta").get("syncKey"));
    return { registros: filas.map(({ k, ...r }) => r), clave };
  } finally {
    db.close();
  }
}

async function leerApp(id) {
  const local = await leerLocal(id);
  if (!local) return null;
  let registros = local.registros;
  const cfg = leerConfig(id);
  if (cfg && local.clave) {
    try {
      const gh = createGithub({ owner: cfg.owner, repo: cfg.repo, branch: cfg.branch || "main", path: cfg.path || "datos.enc.json", token: cfg.token });
      const remoto = await gh.get();
      if (remoto) {
        const archivo = JSON.parse(remoto.text);
        if (archivo.salt === local.clave.salt && archivo.iter === local.clave.iter) {
          const datos = await decryptJson(local.clave.key, archivo);
          registros = mergeRecords(registros, datos.records || []).merged;
        }
      }
    } catch {}
  }
  return registros.filter((r) => !r.deleted && !r.trash);
}

const sumar = (mapa, fecha, clave, v = 1) => {
  if (!fecha) return;
  const d = mapa.get(fecha) || {};
  d[clave] = (d[clave] || 0) + v;
  mapa.set(fecha, d);
};
const hhmm = (s) => { const [h, m] = String(s || "").split(":").map(Number); return isFinite(h) ? h * 60 + (m || 0) : null; };

// Variables por día, sacadas de tus apps. Devuelve { porDia: Map(fecha → {...}), enClase(ts), apps: { id: true|false } }.
export async function leerCovariables({ zona = ZONA } = {}) {
  const porDia = new Map();
  const apps = {};
  let bloquesClase = [];
  const leidos = await Promise.all(Object.keys(APPS).map(async (id) => [id, await leerApp(id).catch(() => null)]));
  for (const [id, regs] of leidos) {
    apps[id] = !!regs;
    if (!regs) continue;
    const de = (col) => regs.filter((r) => r.col === col);
    if (id === "gym") {
      for (const s of de("sesiones")) if (s.fin) sumar(porDia, s.fecha || (s.inicio ? fechaEn(typeof s.inicio === "number" ? s.inicio : Date.parse(s.inicio), zona) : null), "entreno", 1);
      for (const c of de("comidas")) { sumar(porDia, c.fecha, "kcal", Number(c.kcal) || 0); sumar(porDia, c.fecha, "proteina", Number(c.proteina) || 0); }
    }
    if (id === "semestre") {
      for (const t of de("tareas")) {
        if (t.hecha && t.hechaEn) sumar(porDia, fechaEn(Date.parse(t.hechaEn), zona), "tareasHechas", 1);
        if (t.evaluacion && t.fecha) for (let k = 0; k <= 3; k++) sumar(porDia, sumarDias(t.fecha, -k), "evaluacionesCerca", 1);
      }
      const semestres = de("semestres").filter((s) => !s.archivado);
      const activos = new Set(semestres.map((s) => s.id));
      const canceladas = new Set(de("materias").filter((m) => m.cancelada).map((m) => m.id));
      bloquesClase = de("horario").filter((b) => activos.has(b.semestreId) && !canceladas.has(b.materiaId))
        .map((b) => ({ dia: Number(b.dia), ini: hhmm(b.inicio), fin: hhmm(b.fin) })).filter((b) => b.ini != null && b.fin != null);
    }
    if (id === "finanzas") {
      const monedas = new Map(de("cuentas").map((c) => [c.id, c.currency]));
      for (const m of de("movs")) if (m.kind === "gasto" && monedas.get(m.accountId) === "COP" && m.date) sumar(porDia, m.date.slice(0, 10), "gasto", (Number(m.amount) || 0) / 1000);
    }
    if (id === "paideia") for (const s of de("sesiones")) sumar(porDia, s.fecha, "estudio", Number(s.minutos) || 0);
    if (id === "notas") for (const n of de("notas")) if (n.creada && !n.papelera) sumar(porDia, fechaEn(n.creada, zona), "notasNuevas", 1);
  }
  const enClase = (ts) => {
    if (!bloquesClase.length) return null;
    const f = fechaEn(ts, zona);
    const dia = diaSemana(f);
    const m = minutoDelDia(ts, zona);
    return bloquesClase.some((b) => b.dia === dia && m >= b.ini && m < b.fin) ? 1 : 0;
  };
  const clasesDelDia = (fecha) => (bloquesClase.length ? bloquesClase.filter((b) => b.dia === diaSemana(fecha)).length : null);
  return { porDia, enClase, clasesDelDia, apps };
}
