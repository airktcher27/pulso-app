// Pulso · arma la tabla de análisis (una fila por respuesta) y los resúmenes.
import { fechaEn, minutoDelDia, diaSemana, enPausa, planDelDia, ZONA } from "./horario.js";
import { media, desviacion, correlacion, multinivel, iccVacio } from "./estadistica.js";

const MIN = 60 * 1000;

// Todos los avisos que ya vencieron (para el cumplimiento): los del plan fijado por el revisor y, si no hay, los calculados.
export function avisosVencidos(datos, ahora = Date.now()) {
  const aj = datos.ajustes || {};
  const ventana = (Number(aj.ventanaMin) || 30) * MIN;
  const desde = aj.inicioEstudio || null;
  const lista = [];
  for (const [fecha, plan] of Object.entries(datos.dias || {})) {
    if (desde && fecha < desde) continue;
    if (plan.pausa) continue;
    for (const a of plan.avisos || []) if (a.t + ventana < ahora) lista.push({ ...a, fecha, enviado: !!datos.envios?.[a.id] });
  }
  return lista.sort((a, b) => a.t - b.t);
}

export function cumplimiento(datos, ahora = Date.now()) {
  const vencidos = avisosVencidos(datos, ahora).filter((a) => a.enviado);
  const respondidas = new Map(datos.respuestas.map((r) => [r.id, r]));
  const hechos = vencidos.filter((a) => respondidas.has(a.id));
  const latencias = hechos.map((a) => (respondidas.get(a.id).abierta || respondidas.get(a.id).enviada) - a.t).filter((x) => x >= 0);
  // Por semana (las últimas 8)
  const semanas = new Map();
  for (const a of vencidos) {
    const f = new Date(a.t);
    const lunes = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate() - ((f.getUTCDay() + 6) % 7)));
    const k = lunes.toISOString().slice(0, 10);
    const s = semanas.get(k) || { semana: k, enviados: 0, respondidos: 0 };
    s.enviados++;
    if (respondidas.has(a.id)) s.respondidos++;
    semanas.set(k, s);
  }
  return {
    enviados: vencidos.length,
    respondidos: hechos.length,
    tasa: vencidos.length ? hechos.length / vencidos.length : null,
    latenciaMediana: latencias.length ? latencias.sort((a, b) => a - b)[Math.floor(latencias.length / 2)] / MIN : null,
    semanas: [...semanas.values()].sort((a, b) => a.semana.localeCompare(b.semana)).slice(-8),
    propias: datos.respuestas.filter((r) => r.tipo === "propio").length,
  };
}

// Una fila por respuesta de momento (avisos y registros propios; el cierre del día va aparte).
export function tabla(datos, cov = null) {
  const zona = datos.ajustes?.zona || ZONA;
  const preguntas = datos.preguntas || [];
  const escalas = preguntas.filter((p) => p.tipo === "escala" && p.momento !== "cierre");
  const desde = datos.ajustes?.inicioEstudio || null;
  const resp = datos.respuestas.filter((r) => r.valores && r.tipo !== "cierre").map((r) => ({ ...r, ts: r.t || r.abierta || r.enviada }))
    .filter((r) => !desde || fechaEn(r.ts, zona) >= desde)
    .sort((a, b) => a.ts - b.ts);
  // Sueño: lo responde el primer aviso del día; vale para todo ese día.
  const sueno = new Map();
  for (const r of resp) {
    const f = fechaEn(r.ts, zona);
    const s = sueno.get(f) || {};
    if (isFinite(r.valores.suenoHoras) && s.horas == null) s.horas = Number(r.valores.suenoHoras);
    if (isFinite(r.valores.suenoCalidad) && s.calidad == null) s.calidad = Number(r.valores.suenoCalidad);
    sueno.set(f, s);
  }
  const cierres = new Map(datos.respuestas.filter((r) => r.tipo === "cierre" && r.valores).map((r) => [fechaEn(r.t || r.enviada, zona), r.valores]));
  return resp.map((r) => {
    const fecha = fechaEn(r.ts, zona);
    const c = cov?.porDia.get(fecha) || {};
    const fila = {
      id: r.id, tipo: r.tipo, fecha, ts: r.ts, hora: minutoDelDia(r.ts, zona) / 60, semana: diaSemana(fecha),
      latencia: r.t && r.abierta ? Math.max(0, (r.abierta - r.t) / MIN) : null,
      valores: r.valores,
      suenoHoras: sueno.get(fecha)?.horas ?? null, suenoCalidad: sueno.get(fecha)?.calidad ?? null,
      cierre: cierres.get(fecha) || null,
      entreno: cov?.apps.gym ? (c.entreno ? 1 : 0) : null,
      kcal: cov?.apps.gym && c.kcal ? c.kcal : null,
      gasto: cov?.apps.finanzas ? c.gasto || 0 : null,
      tareasHechas: cov?.apps.semestre ? c.tareasHechas || 0 : null,
      evaluacionesCerca: cov?.apps.semestre ? (c.evaluacionesCerca ? 1 : 0) : null,
      clases: cov ? cov.clasesDelDia(fecha) : null,
      enClase: cov ? cov.enClase(r.ts) : null,
      estudio: cov?.apps.paideia ? c.estudio || 0 : null,
      notasNuevas: cov?.apps.notas ? c.notasNuevas || 0 : null,
    };
    for (const p of escalas) fila[p.id] = isFinite(r.valores[p.id]) ? Number(r.valores[p.id]) : null;
    return fila;
  });
}

// Resumen de cada escala: media, desviación y qué parte de la variación es entre días (ICC).
export function resumenEscalas(filas, preguntas) {
  return preguntas.filter((p) => p.tipo === "escala" && p.momento !== "cierre" && p.activa !== false).map((p) => {
    const vals = filas.map((f) => f[p.id]).filter((v) => v != null);
    const icc = iccVacio(filas.filter((f) => f[p.id] != null).map((f) => ({ grupo: f.fecha, y: f[p.id] })));
    return { id: p.id, texto: p.texto, n: vals.length, media: media(vals), de: desviacion(vals), icc: icc?.icc ?? null };
  });
}

// Media de una escala por grupos (hora, actividad, compañía, lugar…). `grupo(fila)` devuelve una o varias claves.
export function porGrupo(filas, escala, grupo, orden = null) {
  const m = new Map();
  for (const f of filas) {
    if (f[escala] == null) continue;
    let ks = grupo(f);
    if (ks == null) continue;
    if (!Array.isArray(ks)) ks = [ks];
    for (const k of ks) {
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(f[escala]);
    }
  }
  let lista = [...m.entries()].map(([clave, vals]) => ({ clave, n: vals.length, media: media(vals) }));
  if (orden) lista.sort((a, b) => orden.indexOf(a.clave) - orden.indexOf(b.clave));
  else lista.sort((a, b) => b.n - a.n);
  return lista;
}

export function mediaPorDia(filas, escala) {
  return porGrupo(filas, escala, (f) => f.fecha).sort((a, b) => a.clave.localeCompare(b.clave));
}

// Cruces con tus apps: correlación entre días de la media de la escala con cada variable del día.
export const VARIABLES_DIA = [
  { id: "entreno", nombre: "Entrenaste ese día", app: "Gym", binaria: true },
  { id: "gasto", nombre: "Gasto del día (miles de pesos)", app: "Finanzas" },
  { id: "tareasHechas", nombre: "Tareas que terminaste", app: "Semestre" },
  { id: "evaluacionesCerca", nombre: "Entrega o parcial en los próximos 3 días", app: "Semestre", binaria: true },
  { id: "clases", nombre: "Bloques de clase ese día", app: "Semestre" },
  { id: "estudio", nombre: "Minutos de estudio en Paideia", app: "Paideia" },
  { id: "notasNuevas", nombre: "Notas nuevas", app: "Notas" },
  { id: "suenoHoras", nombre: "Horas de sueño", app: "Pulso" },
  { id: "suenoCalidad", nombre: "Calidad del sueño", app: "Pulso" },
];

export function cruces(filas, escala) {
  const dias = new Map();
  for (const f of filas) {
    if (f[escala] == null) continue;
    if (!dias.has(f.fecha)) dias.set(f.fecha, { vals: [], fila: f });
    dias.get(f.fecha).vals.push(f[escala]);
  }
  const lista = [...dias.values()].map((d) => ({ y: media(d.vals), f: d.fila }));
  return VARIABLES_DIA.map((v) => {
    const xs = lista.map((d) => d.f[v.id]);
    const ys = lista.map((d) => d.y);
    if (xs.every((x) => x == null)) return { ...v, sinDatos: true };
    const r = correlacion(xs, ys);
    let comparacion = null;
    if (v.binaria) {
      const si = lista.filter((d) => d.f[v.id] === 1).map((d) => d.y);
      const no = lista.filter((d) => d.f[v.id] === 0).map((d) => d.y);
      comparacion = { si: media(si), no: media(no), nSi: si.length, nNo: no.length };
    }
    return { ...v, r, comparacion };
  });
}

// ---------- modelo multinivel ----------
// Predictores posibles para una escala de resultado. Las variables de momento se separan en
// «dentro del día» (desviación respecto a tu media de ese día) y «entre días» (la media del día respecto a la general).
export function predictoresPosibles(preguntas, resultado) {
  const escalas = preguntas.filter((p) => p.tipo === "escala" && p.momento === "siempre" && p.id !== resultado);
  return [
    ...escalas.map((p) => ({ id: `esc:${p.id}`, nombre: p.texto.replace(/[¿?]/g, ""), grupo: "Otras preguntas", partir: true, valor: (f) => f[p.id] })),
    { id: "anterior", nombre: "Tu respuesta del aviso anterior (mismo día)", grupo: "Momento", valor: null },
    { id: "hora", nombre: "Hora del día", grupo: "Momento", valor: (f) => f.hora - 14 },
    { id: "estudiando", nombre: "Estabas en clase o estudiando", grupo: "Momento", valor: (f) => (f.valores.actividad ? (["Clase", "Estudiar o leer para la U"].includes(f.valores.actividad) ? 1 : 0) : null) },
    { id: "acompanado", nombre: "Estabas con alguien (en persona)", grupo: "Momento", valor: (f) => (Array.isArray(f.valores.con) && f.valores.con.length ? (f.valores.con.some((c) => !["Solo", "En línea"].includes(c)) ? 1 : 0) : null) },
    { id: "celular", nombre: "Celular sin propósito (últimos 15 min)", grupo: "Momento", valor: (f) => (f.valores.celular ? (f.valores.celular === "Sí" ? 1 : 0) : null) },
    { id: "enClase", nombre: "Hora de clase según Semestre", grupo: "Momento", valor: (f) => f.enClase },
    { id: "finde", nombre: "Fin de semana", grupo: "Día", valor: (f) => (f.semana === 0 || f.semana === 6 ? 1 : 0) },
    ...VARIABLES_DIA.map((v) => ({ id: v.id, nombre: v.nombre, grupo: "Día", valor: (f) => f[v.id] })),
  ];
}

export function ajustarModelo(filas, resultado, ids, preguntas) {
  const posibles = new Map(predictoresPosibles(preguntas, resultado).map((p) => [p.id, p]));
  let elegidos = ids.map((id) => posibles.get(id)).filter(Boolean);
  // Respuesta anterior del mismo día (rezago 1).
  const anterior = new Map();
  let previa = null;
  for (const f of filas) {
    if (previa && previa.fecha === f.fecha && previa[resultado] != null) anterior.set(f.id, previa[resultado]);
    previa = f;
  }
  // Fuera los predictores casi sin datos (p. ej. una app que no está en este dispositivo).
  const conY = filas.filter((f) => f[resultado] != null);
  const sinDatos = [];
  elegidos = elegidos.filter((p) => {
    const n = p.id === "anterior" ? conY.filter((f) => anterior.has(f.id)).length : conY.filter((f) => p.valor(f) != null).length;
    if (n >= Math.max(10, conY.length * 0.3)) return true;
    sinDatos.push(p.nombre);
    return false;
  });
  // Medias por día de las variables que se parten.
  const mediasDia = new Map();
  const general = new Map();
  for (const p of elegidos.filter((x) => x.partir)) {
    const porDia = new Map();
    for (const f of filas) {
      const v = p.valor(f);
      if (v == null) continue;
      if (!porDia.has(f.fecha)) porDia.set(f.fecha, []);
      porDia.get(f.fecha).push(v);
    }
    const m = new Map([...porDia].map(([k, vs]) => [k, media(vs)]));
    mediasDia.set(p.id, m);
    general.set(p.id, media([...m.values()]));
  }
  const nombres = [];
  for (const p of elegidos) {
    if (p.partir) nombres.push(`${p.nombre} · dentro del día`, `${p.nombre} · entre días`);
    else nombres.push(p.nombre);
  }
  const datos = [];
  for (const f of filas) {
    if (f[resultado] == null) continue;
    const x = [];
    let ok = true;
    for (const p of elegidos) {
      if (p.id === "anterior") {
        const v = anterior.get(f.id);
        if (v == null) { ok = false; break; }
        x.push(v - 50);
        continue;
      }
      const v = p.valor(f);
      if (v == null) { ok = false; break; }
      if (p.partir) {
        const md = mediasDia.get(p.id).get(f.fecha);
        x.push(v - md, md - general.get(p.id));
      } else x.push(v);
    }
    if (ok) datos.push({ grupo: f.fecha, y: f[resultado], x });
  }
  // Quitar predictores sin variación (p. ej. nunca entrenaste en estos días).
  const varia = nombres.map((_, j) => new Set(datos.map((d) => d.x[j].toFixed(6))).size > 1);
  const final = datos.map((d) => ({ ...d, x: d.x.filter((_, j) => varia[j]) }));
  const quitados = [...sinDatos.map((n) => `${n} (sin datos)`), ...nombres.filter((_, j) => !varia[j])];
  const res = multinivel(final, nombres.filter((_, j) => varia[j]));
  return { ...res, quitados };
}

// ---------- exportar ----------
export function aCSV(filas, preguntas) {
  const pregs = preguntas.filter((p) => p.momento !== "cierre");
  const cierre = preguntas.filter((p) => p.momento === "cierre" && p.tipo !== "texto");
  const cols = ["id", "tipo", "fecha", "hora", "dia_semana", "latencia_min", ...pregs.map((p) => p.id), ...cierre.map((p) => `cierre_${p.id}`),
    "entreno", "kcal", "gasto_miles", "tareas_hechas", "evaluaciones_cerca", "clases_dia", "en_clase", "estudio_min", "notas_nuevas"];
  const celda = (v) => {
    if (v == null || v === "") return "";
    const s = Array.isArray(v) ? v.join("|") : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lineas = [cols.join(",")];
  for (const f of filas) {
    lineas.push([
      f.id, f.tipo, f.fecha, f.hora.toFixed(2), f.semana, f.latencia == null ? "" : f.latencia.toFixed(1),
      ...pregs.map((p) => (p.id === "suenoHoras" ? f.suenoHoras : p.id === "suenoCalidad" ? f.suenoCalidad : f.valores[p.id])),
      ...cierre.map((p) => f.cierre?.[p.id]),
      f.entreno, f.kcal, f.gasto == null ? "" : f.gasto.toFixed(1), f.tareasHechas, f.evaluacionesCerca, f.clases, f.enClase, f.estudio, f.notasNuevas,
    ].map(celda).join(","));
  }
  return lineas.join("\n");
}
