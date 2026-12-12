// Pulso · el revisor. Lo corre GitHub Actions cada hora (y cuando tocas «Programar ahora» en la app).
//
// 1. Baja tus datos cifrados de pulso-datos y los descifra con la contraseña (secreto PULSO_CLAVE).
// 2. Fija el horario al azar de hoy y de mañana (registro dias/<fecha>), con tus ajustes de ese momento.
// 3. Deja programados en ntfy los avisos de las próximas horas: ntfy los guarda y los entrega a su hora,
//    así no hace falta que GitHub corra justo en el minuto del aviso (sus horarios a veces se atrasan).
// 4. Guarda qué avisos mandó (registro envios/<id>), cifrado, en pulso-datos.
//
// Este repositorio es público: el registro de cada ejecución lo puede ver cualquiera, así que aquí
// nunca se imprimen horas, preguntas ni respuestas; solo cuántos avisos se programaron.
import { createGithub } from "../js/comun/github.js";
import { runSync, CAP_GZ } from "../js/comun/sync.js";
import { pathToFileURL } from "node:url";
import { planDelDia, enPausa, fechaEn, sumarDias, ZONA } from "../js/horario.js";

export const VERSION = "0.1.0";
const MIN = 60 * 1000;
export const HORIZONTE = 150 * MIN; // se programan los avisos de las próximas 2 h y media
const MINIMO_DEMORA = 15 * 1000; // ntfy pide al menos 10 s para programar; si falta menos, se manda ya

export function memoria() {
  const registros = new Map();
  const meta = new Map();
  return {
    async getAllRecords() { return [...registros.values()].map((r) => ({ ...r })); },
    async putRecords(lista) { for (const r of lista) registros.set(`${r.col}/${r.id}`, { ...r }); },
    async getMeta(k) { return meta.get(k); },
    async setMeta(k, v) { meta.set(k, v); },
    async delMeta(k) { meta.delete(k); },
  };
}

// Aviso al celular. ntfy acepta JSON en la raíz del servidor (así las tildes llegan bien).
// `cuando` (ms) programa la entrega: ntfy.sh guarda el mensaje y lo entrega a esa hora (hasta 3 días después).
export async function avisar(ajustes, aviso, { fetchFn = fetch, ahora = Date.now() } = {}) {
  const servidor = (ajustes.ntfyServidor || "https://ntfy.sh").replace(/\/+$/, "");
  const tema = (ajustes.ntfyTema || "").trim();
  if (!tema) return false;
  const cuerpo = {
    topic: tema,
    title: aviso.titulo,
    message: aviso.mensaje,
    priority: aviso.prioridad || 4,
    tags: aviso.etiquetas || [],
  };
  if (aviso.url) {
    cuerpo.click = aviso.url;
    cuerpo.actions = [{ action: "view", label: "Responder", url: aviso.url, clear: true }];
  }
  if (aviso.cuando && aviso.cuando - ahora > MINIMO_DEMORA) cuerpo.delay = String(Math.floor(aviso.cuando / 1000));
  const headers = { "Content-Type": "application/json" };
  if (ajustes.ntfyToken) headers.Authorization = `Bearer ${ajustes.ntfyToken}`;
  try {
    const r = await fetchFn(servidor + "/", { method: "POST", headers, body: JSON.stringify(cuerpo) });
    return r.ok;
  } catch {
    return false;
  }
}

export function textoAviso(item, ajustes, urlApp) {
  const ventana = Number(ajustes.ventanaMin) || 30;
  const url = urlApp ? `${urlApp}#r=${encodeURIComponent(item.id)}` : "";
  if (item.tipo === "cierre") {
    return { titulo: "Pulso · cierre del día", mensaje: `¿Cómo estuvo tu día? Tienes ${ventana} minutos para responder.`, prioridad: 3, etiquetas: ["crescent_moon"], url, cuando: item.t };
  }
  const frases = ["¿Cómo estás ahora?", "¿Qué estás haciendo y cómo te sientes?", "Un momento: ¿cómo vas?", "¿Cómo te sientes justo ahora?"];
  const frase = frases[(item.n + item.t / MIN) % frases.length | 0] || frases[0];
  return { titulo: "Pulso", mensaje: `${frase} Tienes ${ventana} minutos para responder.`, prioridad: Number(ajustes.prioridad) || 4, etiquetas: ["sparkles"], url, cuando: item.t };
}

const quitarMeta = (r) => {
  if (!r) return null;
  const { col, id, updatedAt, dev, deleted, ...resto } = r;
  return resto;
};

// Fija el plan de un día. Si cambiaste los ajustes después de fijarlo, conserva los avisos ya mandados
// (o que ya pasaron) y rehace solo los que faltan con los ajustes nuevos.
export function fijarPlan(ajustes, fecha, previo, envios, ahora) {
  const pausado = enPausa(ajustes, fecha);
  const cambio = Number(ajustes.cambioEn) || 0;
  if (previo && (previo.creado || 0) >= cambio && !!previo.pausa === pausado) return null; // sigue igual
  const nuevo = pausado ? [] : planDelDia(ajustes, fecha);
  const fijos = (previo?.avisos || []).filter((a) => envios[a.id] || a.t <= ahora);
  const ids = new Set(fijos.map((a) => a.id));
  const ultimoFijo = Math.max(ahora, ...fijos.map((a) => a.t));
  const futuros = nuevo.filter((a) => a.t > ultimoFijo && !ids.has(a.id));
  const avisos = [...fijos, ...futuros].sort((a, b) => a.t - b.t);
  // n = 1 sigue siendo el primer aviso del día (el que lleva las preguntas de la mañana).
  let k = 0;
  for (const a of avisos) a.n = a.tipo === "aviso" ? ++k : 0;
  return { avisos, creado: ahora, pausa: pausado };
}

export async function programarTodo({ store, ahora = () => Date.now(), fetchFn = fetch, pedido = "", urlApp = "", log = () => {} }) {
  const vivos = (await store.getAllRecords()).filter((r) => !r.deleted);
  const ajustes = quitarMeta(vivos.find((r) => r.col === "ajustes" && r.id === "general")) || {};
  const zona = ajustes.zona || ZONA;
  const ya = ahora();
  const dias = new Map(vivos.filter((r) => r.col === "dias").map((r) => [r.id, quitarMeta(r)]));
  const envios = Object.fromEntries(vivos.filter((r) => r.col === "envios").map((r) => [r.id, quitarMeta(r)]));
  const respondidos = new Set(vivos.filter((r) => r.col === "respuestas").map((r) => r.id));
  const cambios = [];
  const marca = (r) => ({ deleted: false, ...r, updatedAt: ya, dev: "revisor" });
  let programados = 0;
  let fallidos = 0;

  if (!ajustes.semilla) {
    log("Todavía no hay ajustes: abre la app y conéctala.");
    return { cambios, programados };
  }

  const hoy = fechaEn(ya, zona);
  // Ayer también: si el día termina después de medianoche, sus últimos avisos caen en esta fecha.
  for (const fecha of [sumarDias(hoy, -1), hoy, sumarDias(hoy, 1)]) {
    let plan = dias.get(fecha);
    if (fecha !== sumarDias(hoy, -1) || plan) {
      const nuevo = fecha === sumarDias(hoy, -1) ? null : fijarPlan(ajustes, fecha, plan, envios, ya);
      if (nuevo) {
        plan = nuevo;
        dias.set(fecha, plan);
        cambios.push(marca({ col: "dias", id: fecha, ...plan }));
      }
    }
    if (!plan || plan.pausa) continue;
    const ventana = (Number(ajustes.ventanaMin) || 30) * MIN;
    for (const item of plan.avisos || []) {
      if (envios[item.id] || respondidos.has(item.id)) continue;
      if (item.t - ya > HORIZONTE) continue; // todavía falta: lo programa una ronda más adelante
      if (item.t + ventana - 5 * MIN < ya) continue; // ya no alcanzaría a responderlo
      if (!ajustes.ntfyTema) continue;
      const ok = await avisar(ajustes, textoAviso(item, ajustes, urlApp), { fetchFn, ahora: ya });
      if (ok) {
        programados++;
        envios[item.id] = { t: item.t, enviado: ya, programado: item.t - ya > MINIMO_DEMORA };
        cambios.push(marca({ col: "envios", id: item.id, ...envios[item.id] }));
      } else fallidos++;
    }
  }

  // Limpieza: los planes y envíos de hace más de 120 días ya no hacen falta (las respuestas se quedan).
  const limite = sumarDias(hoy, -120);
  for (const r of vivos) {
    if ((r.col === "dias" && r.id < limite) || (r.col === "envios" && r.id.slice(0, 10) < limite)) cambios.push(marca({ col: r.col, id: r.id, deleted: true }));
  }

  if (pedido) cambios.push(marca({ col: "revisor", id: "ultimo", pedido, t: ya, programados }));

  const yo = vivos.find((r) => r.col === "dispositivos" && r.id === "revisor");
  if (cambios.length && (!yo || yo.version !== VERSION || ya - (yo.seenAt || 0) > 7 * 864e5)) {
    cambios.push(marca({ col: "dispositivos", id: "revisor", caps: [CAP_GZ], version: VERSION, name: "GitHub Actions", seenAt: ya }));
  }
  for (const c of cambios) if (c.deleted) for (const k of Object.keys(c)) if (!["col", "id", "updatedAt", "dev", "deleted"].includes(k)) delete c[k];

  log(`Avisos programados: ${programados}${fallidos ? ` · no se pudieron mandar: ${fallidos}` : ""}${ajustes.ntfyTema ? "" : " · falta el tema de ntfy en Ajustes"}`);
  return { cambios, programados, fallidos };
}

export async function ejecutar({ gh, clave, log = () => {}, ...opciones }) {
  if (!(await gh.get())) {
    log("Todavía no hay datos: abre la app y conéctala con GitHub.");
    return { cambios: [] };
  }
  const store = memoria();
  const getPassphrase = async () => clave;
  await runSync({ store, gh, getPassphrase });
  const res = await programarTodo({ store, log, ...opciones });
  if (res.cambios.length) {
    await store.putRecords(res.cambios);
    await runSync({ store, gh, getPassphrase });
  }
  return res;
}

export async function principal(env = process.env) {
  const token = env.PULSO_TOKEN;
  const clave = env.PULSO_CLAVE;
  if (!token || !clave) {
    console.log("::notice::Falta configurar los secretos PULSO_TOKEN y PULSO_CLAVE (ver README). No se programó nada.");
    return 0;
  }
  const [owner, repo] = (env.PULSO_DATOS || "").split("/");
  const gh = createGithub({ owner, repo: repo || "pulso-datos", branch: "main", path: "datos.enc.json", token, fetchFn: fetch });
  const urlApp = owner ? `https://${owner.toLowerCase()}.github.io/${env.PULSO_REPO_APP || "pulso-app"}/` : "";
  await ejecutar({ gh, clave, pedido: env.PULSO_PEDIDO || "", urlApp, log: (m) => console.log(m) });
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal().then(
    (c) => process.exit(c),
    (e) => {
      const pistas = {
        WRONG_KEY: "La contraseña (PULSO_CLAVE) no abre los datos.",
        BAD_TOKEN: "El token (PULSO_TOKEN) no es válido o venció.",
        FORBIDDEN: "El token no tiene permiso sobre pulso-datos.",
        REPO_NOT_FOUND: "No encuentro pulso-datos con ese token.",
      };
      console.log(`::error::${pistas[e?.code] || `Falló la programación (${e?.code || e?.name || "error"}).`}`);
      process.exit(1);
    }
  );
}
