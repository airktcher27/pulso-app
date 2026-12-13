// Pulso · la app: responder los avisos, historial, análisis (con tus otras apps) y ajustes.
import { crearDocumento, ESTADOS } from "./comun/documento.js";
import { aRegistros, desdeRegistros } from "./registros.js";
import { planDelDia, enPausa, fechaEn, sumarDias, diasEntre, normalizarHorario, fechaDeId, ZONA } from "./horario.js";
import { PREGUNTAS_INICIALES, TIPOS, MOMENTOS, preguntasPara, mezclarPreguntas } from "./preguntas.js";
import { VERSION, $, $$, nuevoId, clonar, escapar, temaAleatorio, semillaAleatoria, hace, horaCorta, fechaBonita, decimal, entero, porcentaje, DIAS_CORTOS, minutosTexto } from "./nucleo.js";
import * as A from "./analisis.js";

const MIN = 60 * 1000;

// Estilos del sistema de diseño "Apps de Mateo" (los colores están en css/temas.css).
const ESTILOS = [
  { id: "sereno", nombre: "Sereno", muestra: ["#f2ede3", "#33452f", "#dce3d0", "#fbf8f2"], letra: "Fraunces, Georgia, serif", peso: 400,
    fuentes: "family=Fraunces:opsz,wght@9..144,400;9..144,500&family=Manrope:wght@400;500;600;700" },
  { id: "daylight", nombre: "Daylight", muestra: ["#f7f5f0", "#7c84d6", "#f7de7e", "#1d2252"], letra: "Outfit, system-ui, sans-serif", peso: 500,
    fuentes: "family=Outfit:wght@300;400;500;600" },
  { id: "panel", nombre: "Panel", muestra: ["#161714", "#ee6b2f", "#d6d9c2", "#2e2f29"], letra: "'Space Grotesk', system-ui, sans-serif", peso: 600,
    fuentes: "family=Space+Grotesk:wght@400;500;600;700&family=DotGothic16" },
  { id: "gatitos", nombre: "Gatitos", muestra: ["#fbf7f0", "#1e1b33", "#f9c393", "#ffffff"], letra: "Fredoka, Nunito, sans-serif", peso: 600,
    fuentes: "family=Fredoka:wght@400;500;600;700&family=Nunito:wght@400;600;700;800" },
  { id: "tinta", nombre: "Tinta", muestra: ["#ffffff", "#111111", "#e4e3de", "#111111"], letra: "Montserrat, Nunito, sans-serif", peso: 800,
    fuentes: "family=Montserrat:wght@500;600;700;800&family=Nunito:wght@400;600;700;800" },
  // Sobrio (base común diseno-apps): su letra viene dentro de la app, no de Google Fonts.
  window.Apariencia?.ESTILO_SOBRIO || { id: "sobrio", nombre: "Sobrio", muestra: ["#edf4fd", "#12161b", "#d4e6ff", "#ffffff"],
    letra: "'Plus Jakarta Sans', system-ui, sans-serif", peso: 700, fuentes: null },
];
function estiloCompartido() {
  try { const e = localStorage.getItem("apps:estilo"); if (ESTILOS.some((x) => x.id === e)) return e; } catch {}
  return "sereno";
}

const AJUSTES = () => ({
  activo: true, pausaHasta: "", avisosPorDia: 5, separacionMin: 45, ventanaMin: 30, prioridad: 4, cierre: false,
  horario: normalizarHorario({}), zona: ZONA, semilla: "", inicioEstudio: "", semanas: 6,
  ntfyServidor: "https://ntfy.sh", ntfyTema: "", ntfyToken: "", repoApp: "pulso-app", cambioEn: 0,
});
const datosIniciales = () => ({ ajustes: AJUSTES(), preguntas: PREGUNTAS_INICIALES(), respuestas: [], dias: {}, envios: {}, revisor: null });

function normalizarDatos(d) {
  if (!d || typeof d !== "object") return datosIniciales();
  d.ajustes = { ...AJUSTES(), ...(d.ajustes || {}) };
  d.ajustes.horario = normalizarHorario(d.ajustes);
  d.preguntas = mezclarPreguntas(d.preguntas);
  d.respuestas = Array.isArray(d.respuestas) ? d.respuestas.filter((r) => r && r.id) : [];
  d.dias = d.dias && typeof d.dias === "object" ? d.dias : {};
  d.envios = d.envios && typeof d.envios === "object" ? d.envios : {};
  d.revisor ??= null;
  return d;
}

let listo = false;
let datos = datosIniciales();
const sync = await crearDocumento({
  app: "pulso",
  version: VERSION,
  inicial: datosIniciales,
  aRegistros,
  desdeRegistros,
  pedirContrasena,
  alCambiar: ({ estado: e, mensaje, datosCambiaron }) => {
    if (!listo) return;
    if (datosCambiaron) {
      datos = normalizarDatos(clonar(sync.datos));
      aplicarApariencia();
      if (!formularioAbierto()) pintar();
      revisarPedido();
    }
    pintarEstadoSync(e, mensaje);
  },
});
datos = normalizarDatos(clonar(sync.datos));
// Primera vez: semilla del azar y fecha de inicio.
if (!datos.ajustes.semilla) {
  datos.ajustes.semilla = semillaAleatoria();
  datos.ajustes.inicioEstudio ||= fechaEn(Date.now(), datos.ajustes.zona);
  datos.ajustes.estilo ||= estiloCompartido();
  setTimeout(() => guardar(), 0);
}

// Lo que escribe el revisor (dias, envios, revisor) siempre se toma de lo último sincronizado.
function guardar() {
  const ultimo = sync.datos || {};
  datos.dias = clonar(ultimo.dias || {});
  datos.envios = clonar(ultimo.envios || {});
  datos.revisor = ultimo.revisor ? clonar(ultimo.revisor) : null;
  sync.guardar(clonar(datos));
}
// Cambios que mueven el horario: el revisor rehace los avisos que todavía no ha programado.
function guardarHorario() {
  datos.ajustes.cambioEn = Date.now();
  guardar();
  clearTimeout(temporizadorProgramar);
  temporizadorProgramar = setTimeout(() => programarAhora({ silencioso: true }), 4000);
}
let temporizadorProgramar;

const zona = () => datos.ajustes.zona || ZONA;
const ventana = () => (Number(datos.ajustes.ventanaMin) || 30) * MIN;
const hoyISO = () => fechaEn(Date.now(), zona());

// ---------- apariencia ----------
const K_TEMA = "pulso:tema";
const TEMAS = ["auto", "claro", "oscuro", "negro"];
function temaDispositivo() {
  try { const t = localStorage.getItem(K_TEMA); if (TEMAS.includes(t)) return t; } catch {}
  return "auto";
}
function aplicarApariencia() {
  if (!ESTILOS.some((x) => x.id === datos.ajustes.estilo)) datos.ajustes.estilo = estiloCompartido();
  const estilo = ESTILOS.find((x) => x.id === datos.ajustes.estilo);
  const tema = temaDispositivo();
  const modo = tema !== "auto" ? tema : matchMedia("(prefers-color-scheme: light)").matches ? "claro" : "oscuro";
  const raiz = document.documentElement;
  raiz.dataset.estilo = estilo.id;
  raiz.dataset.modo = modo;
  raiz.dataset.tema = modo === "claro" ? "claro" : "oscuro";
  const enlace = $("#fuentes-estilo");
  if (enlace) {
    if (estilo.fuentes) {
      const href = `https://fonts.googleapis.com/css2?${estilo.fuentes}&display=swap`;
      if (enlace.href !== href) enlace.href = href;
    } else enlace.removeAttribute("href");
  }
  const fondo = getComputedStyle(raiz).getPropertyValue("--bg").trim() || "#1a1d18";
  $('meta[name="theme-color"]').setAttribute("content", fondo);
  try {
    localStorage.setItem("pulso:apariencia", JSON.stringify({ tema, estilo: estilo.id, fondo }));
    localStorage.setItem("apps:estilo", estilo.id);
  } catch {}
}
matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => aplicarApariencia());

// ---------- avisos: plan del día y aviso abierto ----------
function planDe(fecha) {
  const fijado = datos.dias[fecha];
  if (fijado) return fijado.pausa ? [] : fijado.avisos || [];
  if (enPausa(datos.ajustes, fecha)) return [];
  return planDelDia(datos.ajustes, fecha);
}
const respondida = (id) => datos.respuestas.some((r) => r.id === id);
function buscarAviso(id) {
  const f = fechaDeId(id);
  if (!f) return null;
  const a = planDe(f).find((x) => x.id === id);
  return a ? { ...a, fecha: f } : null;
}
function avisoAbierto(ahora = Date.now()) {
  const hoy = fechaEn(ahora, zona());
  for (const f of [sumarDias(hoy, -1), hoy]) {
    for (const a of planDe(f)) if (a.t <= ahora && ahora <= a.t + ventana() && !respondida(a.id)) return { ...a, fecha: f };
  }
  return null;
}
function resumenHoy(ahora = Date.now()) {
  const hoy = fechaEn(ahora, zona());
  const plan = planDe(hoy).filter((a) => a.tipo === "aviso");
  const pasados = plan.filter((a) => a.t <= ahora);
  return {
    total: plan.length,
    respondidos: pasados.filter((a) => respondida(a.id)).length,
    perdidos: pasados.filter((a) => !respondida(a.id) && a.t + ventana() < ahora).length,
    faltan: plan.filter((a) => a.t > ahora).length,
    propios: datos.respuestas.filter((r) => r.tipo === "propio" && fechaEn(r.enviada, zona()) === hoy).length,
  };
}

// ---------- vistas ----------
let vista = "ahora";
let formulario = null; // { aviso, tipo, abierta, valores, tocadas:Set }
const formularioAbierto = () => !!formulario;

function pintar() {
  pintarVista();
  if (vista === "ahora") pintarAhora();
  if (vista === "historial") pintarHistorial();
  if (vista === "analisis") pintarAnalisis();
  const abierto = avisoAbierto();
  $("#insignia-ahora").classList.toggle("oculto", !abierto || vista === "ahora");
  marcarEntrada();
}
// Las tarjetas de Ahora entran escalonadas solo al abrir la app y al abrir o cerrar el formulario.
// Los repintados de siempre (el reloj de cada 30 s, la sincronización) no vuelven a animar nada,
// y al cambiar de pestaña ya mueve la vista Movimiento.transicion.
let ultimaPantalla = null;
function marcarEntrada() {
  const pantalla = `${vista}|${formulario ? "formulario" : ""}`;
  const misma = pantalla === ultimaPantalla;
  const otraPestana = ultimaPantalla && !ultimaPantalla.startsWith(`${vista}|`);
  ultimaPantalla = pantalla;
  if (misma || otraPestana || vista !== "ahora") return;
  const caja = formulario ? $("#form-respuesta") : $("#vista-ahora");
  if (!caja) return;
  [...caja.children].forEach((el, i) => { el.classList.add("mv-entra"); el.style.setProperty("--i", String(Math.min(i, 8))); });
}
const VISTAS = ["ahora", "historial", "analisis"];
function pintarVista() {
  for (const b of $$("#pestanas button")) b.setAttribute("aria-pressed", String(b.dataset.vista === vista));
  for (const v of ["ahora", "historial", "analisis"]) $(`#vista-${v}`).classList.toggle("oculto", v !== vista);
}
$("#pestanas").addEventListener("click", (e) => {
  const b = e.target.closest("[data-vista]");
  if (!b || b.dataset.vista === vista) return;
  const nueva = b.dataset.vista;
  const atras = VISTAS.indexOf(nueva) < VISTAS.indexOf(vista);
  const hacer = () => {
    vista = nueva;
    pintar();
    window.scrollTo({ top: 0 });
  };
  // La vista nueva entra deslizándose (o con un fundido en Suave); con el movimiento apagado, cambia sin más.
  if (window.Movimiento) Movimiento.transicion(hacer, { direccion: atras ? "atras" : undefined });
  else hacer();
});

// ---------- Ahora ----------
function progresoEstudio() {
  const aj = datos.ajustes;
  if (!aj.inicioEstudio) return null;
  const dia = diasEntre(aj.inicioEstudio, hoyISO()) + 1;
  const total = (Number(aj.semanas) || 0) * 7;
  return { dia: Math.max(1, dia), total, pct: total ? Math.min(1, dia / total) : null };
}

function pasosPendientes() {
  const pasos = [];
  if (sync.estado === ESTADOS.SIN_CONFIGURAR) pasos.push({ texto: "Conecta Pulso con tu repo privado pulso-datos.", accion: "conectar", boton: "Conectar" });
  if (!datos.ajustes.ntfyTema) pasos.push({ texto: "Genera tu tema de ntfy y suscríbete en el celular.", accion: "ajustes-ntfy", boton: "Ir a avisos" });
  if (sync.config && !rondas.ultimaOk && rondas.cargado) pasos.push({ texto: "Crea los secretos PULSO_TOKEN y PULSO_CLAVE en pulso-app para que el revisor programe los avisos.", accion: "ajustes-revisor", boton: "Ver cómo" });
  return pasos;
}

function pintarAhora() {
  const cont = $("#vista-ahora");
  if (formulario) { pintarFormulario(); return; }
  const abierto = avisoAbierto();
  const r = resumenHoy();
  const prog = progresoEstudio();
  const pausado = enPausa(datos.ajustes, hoyISO());
  const pasos = pasosPendientes();
  const quedan = abierto ? Math.max(1, Math.round((abierto.t + ventana() - Date.now()) / MIN)) : 0;
  cont.innerHTML = `
    ${abierto ? `
    <div class="tarjeta-aviso tarjeta-destacada">
      <div>
        <p class="etiqueta-destacada">${abierto.tipo === "cierre" ? "Cierre del día" : "Aviso de las " + escapar(horaCorta(abierto.t, zona()))}</p>
        <h2 class="destacada-titulo">${abierto.tipo === "cierre" ? "¿Cómo estuvo tu día?" : "¿Cómo estás ahora?"}</h2>
        <p>Te quedan ${quedan} min para responder.</p>
      </div>
      <button type="button" class="boton primario grande" data-responder="${escapar(abierto.id)}">Responder</button>
    </div>` : ""}
    <div class="rejilla-hoy">
      <div class="tarjeta">
        <p class="etiqueta">Hoy</p>
        ${pausado ? `<p class="cifra">En pausa</p><p class="sutil">${datos.ajustes.activo === false ? "Los avisos están apagados en Ajustes." : `Hasta el ${escapar(fechaBonita(datos.ajustes.pausaHasta))}.`}</p>`
          : r.total ? `<p class="cifra"><span data-mv-cuenta="${r.respondidos}">${r.respondidos}</span> <span class="sutil">de ${r.total}</span></p>
          <div class="puntos-hoy">${planDe(hoyISO()).filter((a) => a.tipo === "aviso").map((a) => `<span class="punto-aviso ${respondida(a.id) ? "hecho" : a.t + ventana() < Date.now() ? "perdido" : a.t <= Date.now() ? "abierto" : ""}"></span>`).join("")}</div>
          <p class="sutil">${r.faltan ? `Faltan ${r.faltan} aviso${r.faltan === 1 ? "" : "s"}; llegan a horas al azar.` : "Ya pasaron los avisos de hoy."}${r.perdidos ? ` Se te pasa${r.perdidos === 1 ? "ó 1" : `ron ${r.perdidos}`}.` : ""}</p>`
          : `<p class="cifra">—</p><p class="sutil">Hoy no hay avisos en tu horario.</p>`}
      </div>
      <div class="tarjeta">
        <p class="etiqueta">Tu estudio</p>
        ${prog ? `<p class="cifra">Día <span data-mv-cuenta="${prog.dia}">${prog.dia}</span>${prog.total ? ` <span class="sutil">de ${prog.total}</span>` : ""}</p>
          ${prog.pct != null ? `<div class="pista"><div class="relleno mv-llena" style="width:${prog.pct * 100}%"></div></div>` : ""}
          <p class="sutil">${datos.respuestas.filter((x) => x.tipo !== "cierre").length} momentos registrados${prog.total && prog.dia >= prog.total ? " · ¡ya completaste el periodo!" : ""}</p>` : `<p class="sutil">Elige la fecha de inicio en Ajustes.</p>`}
      </div>
    </div>
    <div class="botones-fila centrado">
      <button type="button" class="boton" data-accion-app="propio">Registrar cómo estoy ahora</button>
    </div>
    <p class="ayuda centrado">Úsalo si quieres anotar un momento por tu cuenta. Para el análisis cuentan aparte de los avisos al azar.</p>
    ${pasos.length ? `<div class="tarjeta pasos-inicio"><p class="etiqueta">Para empezar</p>${pasos.map((p) => `<div class="paso-inicio"><span>${escapar(p.texto)}</span><button type="button" class="boton" data-accion-app="${p.accion}">${escapar(p.boton)}</button></div>`).join("")}</div>` : ""}
    ${ultimasHoy()}`;
}

function ultimasHoy() {
  const hoy = hoyISO();
  const lista = datos.respuestas.filter((r) => fechaEn(r.t || r.enviada, zona()) === hoy).sort((a, b) => (b.t || b.enviada) - (a.t || a.enviada));
  if (!lista.length) return "";
  return `<h3 class="titulo-seccion">Lo de hoy</h3><div class="lista-respuestas">${lista.map(filaRespuesta).join("")}</div>`;
}

// ---------- formulario ----------
function abrirFormulario(aviso, tipo = "aviso") {
  formulario = { aviso, tipo: aviso ? aviso.tipo : tipo, abierta: Date.now(), valores: {}, tocadas: new Set() };
  vista = "ahora";
  pintar();
  window.scrollTo({ top: 0 });
}

function controlPregunta(p) {
  const v = formulario.valores[p.id];
  const nombre = `p-${p.id}`;
  if (p.tipo === "escala") {
    const tocada = formulario.tocadas.has(p.id);
    return `<div class="escala ${tocada ? "" : "sin-tocar"}">
      <input type="range" min="0" max="100" step="1" value="${tocada ? v : 50}" data-pregunta="${p.id}" aria-label="${escapar(p.texto)}">
      <div class="escala-extremos"><span>${escapar(p.min || "")}</span><span>${escapar(p.max || "")}</span></div>
    </div>`;
  }
  if (p.tipo === "una" || p.tipo === "varias") {
    const tipo = p.tipo === "una" ? "radio" : "checkbox";
    const elegidos = new Set(Array.isArray(v) ? v : v ? [v] : []);
    return `<div class="opciones-chips">${(p.opciones || []).map((o) => `<label class="chip-opcion"><input type="${tipo}" name="${nombre}" value="${escapar(o)}" data-pregunta="${p.id}" ${elegidos.has(o) ? "checked" : ""}><span>${escapar(o)}</span></label>`).join("")}</div>`;
  }
  if (p.tipo === "numero") {
    return `<div class="numero-fila"><input type="number" inputmode="decimal" min="${p.minN ?? 0}" max="${p.maxN ?? 1000}" step="${p.paso ?? 1}" value="${v ?? ""}" data-pregunta="${p.id}">${p.unidad ? `<span class="sutil">${escapar(p.unidad)}</span>` : ""}</div>`;
  }
  return `<textarea rows="2" data-pregunta="${p.id}" maxlength="600" placeholder="Escribe aquí…">${escapar(v || "")}</textarea>`;
}

function pintarFormulario() {
  const f = formulario;
  const pregs = preguntasPara(datos.preguntas, f.aviso || { tipo: "aviso", n: esPrimeroDelDia() ? 1 : 2 });
  const titulo = f.tipo === "cierre" ? "Cierre del día" : f.aviso ? `Aviso de las ${horaCorta(f.aviso.t, zona())}` : "Registro propio";
  $("#vista-ahora").innerHTML = `
    <form id="form-respuesta" class="form-respuesta" novalidate>
      <div class="cabeza-form">
        <div><p class="etiqueta">${escapar(titulo)}</p>
        ${f.aviso ? `<p class="sutil" id="reloj-form"></p>` : ""}</div>
        <button type="button" class="boton fantasma" data-accion-app="cancelar-form">Cancelar</button>
      </div>
      ${pregs.map((p) => `<fieldset class="pregunta" data-id="${p.id}"><legend>${escapar(p.texto)}${p.opcional && !/opcional/i.test(p.texto) ? ' <span class="sutil">(opcional)</span>' : ""}</legend>${controlPregunta(p)}</fieldset>`).join("")}
      <p class="error-form" id="error-respuesta"></p>
      <button type="submit" class="boton primario grande ancho">Enviar</button>
    </form>`;
  relojFormulario();
}
function relojFormulario() {
  const el = $("#reloj-form");
  if (!el || !formulario?.aviso) return;
  const quedan = Math.round((formulario.aviso.t + ventana() - Date.now()) / MIN);
  el.textContent = quedan > 0 ? `Quedan ${quedan} min` : "Se acabó el tiempo, pero puedes enviarla: queda marcada como tarde.";
}
function esPrimeroDelDia() {
  const hoy = hoyISO();
  return !datos.respuestas.some((r) => fechaEn(r.t || r.enviada, zona()) === hoy && r.valores && r.valores.suenoHoras != null);
}

document.addEventListener("input", (e) => {
  const el = e.target.closest("#form-respuesta [data-pregunta]");
  if (!el || !formulario) return;
  const id = el.dataset.pregunta;
  const p = datos.preguntas.find((x) => x.id === id);
  if (p.tipo === "escala") {
    formulario.valores[id] = Number(el.value);
    formulario.tocadas.add(id);
    el.closest(".escala").classList.remove("sin-tocar");
  } else if (p.tipo === "una") formulario.valores[id] = el.value;
  else if (p.tipo === "varias") {
    formulario.valores[id] = $$(`#form-respuesta input[name="p-${id}"]:checked`).map((x) => x.value);
    // «Solo» no va con nadie más.
    if (id === "con" && el.value === "Solo" && el.checked) { $$(`#form-respuesta input[name="p-con"]`).forEach((x) => { if (x.value !== "Solo") x.checked = false; }); formulario.valores.con = ["Solo"]; }
    else if (id === "con" && el.checked && el.value !== "Solo") { const s = $(`#form-respuesta input[name="p-con"][value="Solo"]`); if (s?.checked) { s.checked = false; formulario.valores.con = formulario.valores.con.filter((x) => x !== "Solo"); } }
  } else if (p.tipo === "numero") formulario.valores[id] = el.value === "" ? null : Number(el.value);
  else formulario.valores[id] = el.value;
});
// Tocar un deslizador sin moverlo también cuenta (si de verdad estás en el medio).
document.addEventListener("pointerup", (e) => {
  const el = e.target.closest?.("#form-respuesta input[type=range]");
  if (!el || !formulario) return;
  formulario.valores[el.dataset.pregunta] = Number(el.value);
  formulario.tocadas.add(el.dataset.pregunta);
  el.closest(".escala").classList.remove("sin-tocar");
});

document.addEventListener("submit", (e) => {
  if (e.target.id !== "form-respuesta") return;
  e.preventDefault();
  const f = formulario;
  const pregs = preguntasPara(datos.preguntas, f.aviso || { tipo: "aviso", n: esPrimeroDelDia() ? 1 : 2 });
  const faltan = pregs.filter((p) => !p.opcional && p.tipo !== "texto").filter((p) => {
    const v = f.valores[p.id];
    return v == null || v === "" || (Array.isArray(v) && !v.length);
  });
  $$("#form-respuesta .pregunta").forEach((x) => x.classList.toggle("falta", faltan.some((p) => p.id === x.dataset.id)));
  if (faltan.length) {
    $("#error-respuesta").textContent = faltan.length === 1 ? "Te falta una pregunta (marcada arriba)." : `Te faltan ${faltan.length} preguntas (marcadas arriba).`;
    $(`#form-respuesta .pregunta.falta`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    return;
  }
  const valores = {};
  for (const p of pregs) {
    const v = f.valores[p.id];
    if (v == null || v === "" || (Array.isArray(v) && !v.length)) continue;
    valores[p.id] = typeof v === "string" ? v.trim() : v;
  }
  const ahora = Date.now();
  const r = {
    id: f.aviso ? f.aviso.id : `p-${nuevoId()}`,
    tipo: f.aviso ? f.aviso.tipo : "propio",
    t: f.aviso ? f.aviso.t : null,
    n: f.aviso ? f.aviso.n : null,
    abierta: f.abierta,
    enviada: ahora,
    tarde: f.aviso ? ahora > f.aviso.t + ventana() : false,
    valores,
  };
  datos.respuestas = datos.respuestas.filter((x) => x.id !== r.id);
  datos.respuestas.push(r);
  formulario = null;
  guardar();
  pintar();
  mostrarToast("¡Gracias! Respuesta guardada", { check: true });
});

// ---------- Historial ----------
function resumenValores(v) {
  const partes = [];
  if (v.animo != null) partes.push(`ánimo ${v.animo}`);
  if (v.energia != null) partes.push(`energía ${v.energia}`);
  if (v.dia != null) partes.push(`día ${v.dia}`);
  if (v.actividad) partes.push(v.actividad.toLowerCase());
  if (Array.isArray(v.con) && v.con.length) partes.push(v.con.join(", ").toLowerCase());
  return partes.join(" · ");
}
function barraMini(v) {
  return v == null ? "" : `<span class="mini-barra" title="${v}"><i class="mv-llena" style="width:${v}%"></i></span>`;
}
function filaRespuesta(r) {
  const ts = r.t || r.enviada;
  const etiqueta = r.tipo === "cierre" ? "Cierre" : r.tipo === "propio" ? "Propio" : "Aviso";
  return `<button type="button" class="fila-respuesta mv-vivo" data-respuesta="${escapar(r.id)}">
    <span class="fr-hora">${escapar(horaCorta(ts, zona()))}</span>
    <span class="fr-texto"><span class="fr-titulo">${barraMini(r.valores?.animo ?? r.valores?.dia)}<span>${escapar(resumenValores(r.valores || {}))}</span></span>
    <span class="fr-meta">${etiqueta}${r.tarde ? " · tarde" : ""}${r.valores?.nota ? " · con nota" : ""}</span></span>
  </button>`;
}

function pintarHistorial() {
  const cont = $("#vista-historial");
  const porDia = new Map();
  for (const r of datos.respuestas) {
    const f = fechaEn(r.t || r.enviada, zona());
    if (!porDia.has(f)) porDia.set(f, []);
    porDia.get(f).push(r);
  }
  // Días con avisos perdidos también se muestran.
  const ahora = Date.now();
  for (const [f, plan] of Object.entries(datos.dias)) {
    if (plan.pausa || !(plan.avisos || []).some((a) => a.t + ventana() < ahora && !respondida(a.id))) continue;
    if (!porDia.has(f)) porDia.set(f, []);
  }
  const fechas = [...porDia.keys()].sort().reverse();
  if (!fechas.length) {
    cont.innerHTML = `<div class="vacio-grande"><p><b>Todavía no hay respuestas.</b></p><p>Cuando respondas tu primer aviso aparecerá aquí.</p></div>`;
    return;
  }
  cont.innerHTML = fechas.slice(0, 60).map((f) => {
    const lista = porDia.get(f).sort((a, b) => (a.t || a.enviada) - (b.t || b.enviada));
    const plan = datos.dias[f]?.avisos || [];
    const perdidos = plan.filter((a) => a.t + ventana() < ahora && !respondida(a.id));
    const animos = lista.map((r) => r.valores?.animo).filter((x) => x != null);
    return `<div class="dia-historial mv-aparece">
      <div class="cabeza-dia"><h3>${escapar(fechaBonita(f))}</h3>
      <span class="sutil">${animos.length ? `ánimo medio ${Math.round(animos.reduce((a, b) => a + b, 0) / animos.length)}` : ""}${perdidos.length ? ` · ${perdidos.length} sin responder` : ""}</span></div>
      <div class="lista-respuestas">${lista.map(filaRespuesta).join("")}</div></div>`;
  }).join("");
}

let detalleId = null;
function abrirDetalle(id) {
  const r = datos.respuestas.find((x) => x.id === id);
  if (!r) return;
  detalleId = id;
  const ts = r.t || r.enviada;
  const filas = Object.entries(r.valores || {}).map(([k, v]) => {
    const p = datos.preguntas.find((x) => x.id === k);
    const texto = p ? p.texto : k;
    const valor = Array.isArray(v) ? v.join(", ") : p?.tipo === "escala" ? `${v} de 100` : p?.unidad ? `${v} ${p.unidad}` : v;
    return `<div class="fila-detalle"><span>${escapar(texto)}</span><b>${escapar(valor)}</b></div>`;
  }).join("");
  const latencia = r.t && r.abierta ? Math.max(0, Math.round((r.abierta - r.t) / MIN)) : null;
  $("#detalle-respuesta").innerHTML = `<h2>${escapar(fechaBonita(fechaEn(ts, zona())))}, ${escapar(horaCorta(ts, zona()))}</h2>
    <p class="sutil">${r.tipo === "propio" ? "Registro propio" : r.tipo === "cierre" ? "Cierre del día" : `Aviso al azar${latencia != null ? ` · lo abriste ${latencia ? `${latencia} min después` : "al momento"}` : ""}`}${r.tarde ? " · enviada tarde" : ""}</p>
    <div class="detalle-valores">${filas}</div>`;
  $("#dialogo-respuesta").showModal();
}
$("#boton-borrar-respuesta").addEventListener("click", () => {
  if (!detalleId || !confirm("¿Borrar esta respuesta? No se puede deshacer.")) return;
  datos.respuestas = datos.respuestas.filter((x) => x.id !== detalleId);
  guardar();
  $("#dialogo-respuesta").close();
  pintar();
});

// ---------- Análisis ----------
let cov = null;
let cargandoCov = false;
let escalaAnalisis = "animo";
let modelo = { resultado: "animo", predictores: ["esc:energia", "estudiando", "acompanado", "celular", "entreno", "suenoHoras"], res: null };

async function cargarCovariables() {
  if (cargandoCov) return;
  cargandoCov = true;
  try {
    const { leerCovariables } = await import("./fuentes.js");
    cov = await leerCovariables({ zona: zona() });
  } catch { cov = { porDia: new Map(), enClase: () => null, clasesDelDia: () => null, apps: {} }; }
  cargandoCov = false;
  if (vista === "analisis") pintarAnalisis();
}

const ORDEN_HORAS = ["6–8", "8–10", "10–12", "12–14", "14–16", "16–18", "18–20", "20–22", "22–24", "0–6"];
function bloqueHora(h) {
  if (h < 6) return "0–6";
  const b = Math.floor(h / 2) * 2;
  return `${b}–${b + 2}`;
}

function barras(lista, { max = 100, formato = (v) => Math.round(v) } = {}) {
  if (!lista.length) return `<p class="sutil">Sin datos todavía.</p>`;
  return `<div class="barras">${lista.map((x) => `<div class="barra-fila"><span class="barra-nombre">${escapar(x.clave)}</span>
    <span class="barra-pista"><i class="mv-llena" style="width:${Math.max(0, Math.min(1, x.media / max)) * 100}%"></i></span>
    <b>${formato(x.media)}</b><span class="sutil">n=${x.n}</span></div>`).join("")}</div>`;
}

function linea(lista) {
  if (lista.length < 2) return `<p class="sutil">Necesito al menos dos días con respuestas.</p>`;
  const W = 640, H = 170, m = 24;
  const x = (i) => m + (i * (W - 2 * m)) / (lista.length - 1);
  const y = (v) => H - m - (v / 100) * (H - 2 * m);
  const pts = lista.map((d, i) => `${x(i).toFixed(1)},${y(d.media).toFixed(1)}`).join(" ");
  // Media móvil de 7 días
  const mov = lista.map((_, i) => { const s = lista.slice(Math.max(0, i - 6), i + 1); return s.reduce((a, b) => a + b.media, 0) / s.length; });
  const ptsMov = mov.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return `<svg class="grafica-linea" viewBox="0 0 ${W} ${H}" role="img" aria-label="Media por día">
    ${[0, 50, 100].map((v) => `<line x1="${m}" x2="${W - m}" y1="${y(v)}" y2="${y(v)}" class="rejilla"/><text x="2" y="${y(v) + 4}" class="eje">${v}</text>`).join("")}
    <polyline points="${pts}" class="serie-tenue"/>
    <polyline points="${ptsMov}" class="serie"/>
    ${lista.map((d, i) => `<circle cx="${x(i)}" cy="${y(d.media)}" r="3" class="punto-serie"><title>${d.clave}: ${Math.round(d.media)} (n=${d.n})</title></circle>`).join("")}
    <text x="${m}" y="${H - 4}" class="eje">${escapar(lista[0].clave.slice(5))}</text><text x="${W - m}" y="${H - 4}" class="eje" text-anchor="end">${escapar(lista[lista.length - 1].clave.slice(5))}</text>
  </svg><p class="ayuda">Puntos: la media de cada día. Línea: media de los últimos 7 días.</p>`;
}

function textoP(p) {
  if (p == null) return "—";
  return p < 0.001 ? "< 0,001" : decimal(p, 3);
}

function pintarAnalisis() {
  const cont = $("#vista-analisis");
  if (!cov) { cargarCovariables(); }
  const filas = A.tabla(datos, cov);
  const c = A.cumplimiento(datos);
  const escalas = datos.preguntas.filter((p) => p.tipo === "escala" && p.momento !== "cierre" && p.activa !== false);
  if (!escalas.some((p) => p.id === escalaAnalisis)) escalaAnalisis = escalas[0]?.id || "animo";
  const resumen = A.resumenEscalas(filas, datos.preguntas);
  const nombreEscala = (id) => (datos.preguntas.find((p) => p.id === id)?.texto || id).replace(/[¿?]/g, "");
  const apps = cov ? Object.entries(cov.apps).filter(([, v]) => v).map(([k]) => k) : [];
  const nombresApps = { gym: "Gym", semestre: "Semestre", finanzas: "Finanzas", paideia: "Paideia", notas: "Notas" };
  const cr = A.cruces(filas, escalaAnalisis);
  const posibles = A.predictoresPosibles(datos.preguntas, modelo.resultado);
  const grupos = [...new Set(posibles.map((p) => p.grupo))];

  cont.innerHTML = `
    <div class="tarjeta mv-aparece">
      <p class="etiqueta">Cumplimiento</p>
      <div class="cifras">
        <div><b>${c.tasa == null || !isFinite(c.tasa) ? "—" : `<span data-mv-cuenta="${Math.round(c.tasa * 100)}" data-mv-sufijo=" %">${porcentaje(c.tasa)}</span>`}</b><span>respondidos</span></div>
        <div><b><span data-mv-cuenta="${c.respondidos}">${c.respondidos}</span><span class="sutil"> / ${c.enviados}</span></b><span>avisos</span></div>
        <div><b>${c.latenciaMediana == null ? "—" : minutosTexto(c.latenciaMediana)}</b><span>en abrirlos (mediana)</span></div>
        <div><b><span data-mv-cuenta="${c.propias}">${c.propias}</span></b><span>registros propios</span></div>
      </div>
      ${c.semanas.length > 1 ? `<div class="semanas">${c.semanas.map((s) => `<div class="semana-col" title="Semana del ${s.semana}: ${s.respondidos} de ${s.enviados}"><span class="mv-llena" style="height:${(s.respondidos / Math.max(1, s.enviados)) * 100}%"></span><small>${s.semana.slice(5)}</small></div>`).join("")}</div>` : ""}
      <p class="ayuda">En los estudios de muestreo de experiencias se busca responder al menos el 70 % de los avisos. Los que se pasan no dañan el análisis si no son siempre a la misma hora.</p>
    </div>

    <div class="tarjeta mv-aparece">
      <p class="etiqueta">Tus escalas</p>
      <table class="tabla"><thead><tr><th>Pregunta</th><th>Media</th><th>DE</th><th title="Qué parte de la variación es de un día a otro (y no dentro del mismo día)">Entre días</th><th>n</th></tr></thead>
      <tbody>${resumen.map((s) => `<tr><td>${escapar(s.texto.replace(/[¿?]/g, ""))}</td><td>${s.media == null ? "—" : Math.round(s.media)}</td><td>${s.de == null ? "—" : Math.round(s.de)}</td><td>${porcentaje(s.icc)}</td><td>${s.n}</td></tr>`).join("")}</tbody></table>
      <p class="ayuda">«Entre días» es el ICC: si es bajo, lo que sientes cambia sobre todo dentro de cada día (por la hora, lo que haces, con quién estás); si es alto, hay días buenos y días malos.</p>
    </div>

    <div class="cabeza-lista"><h2 class="titulo-seccion">Mirar</h2>
      <select class="selector" id="escala-analisis">${escalas.map((p) => `<option value="${p.id}" ${p.id === escalaAnalisis ? "selected" : ""}>${escapar(nombreEscala(p.id))}</option>`).join("")}</select></div>

    <div class="tarjeta mv-aparece"><p class="etiqueta">Día a día</p>${linea(A.mediaPorDia(filas, escalaAnalisis))}</div>
    <div class="rejilla-analisis">
      <div class="tarjeta mv-aparece"><p class="etiqueta">Según la hora</p>${barras(A.porGrupo(filas, escalaAnalisis, (f) => bloqueHora(f.hora), ORDEN_HORAS))}</div>
      <div class="tarjeta mv-aparece"><p class="etiqueta">Según el día de la semana</p>${barras(A.porGrupo(filas, escalaAnalisis, (f) => DIAS_CORTOS[f.semana], ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]))}</div>
      <div class="tarjeta mv-aparece"><p class="etiqueta">Según lo que hacías</p>${barras(A.porGrupo(filas, escalaAnalisis, (f) => f.valores.actividad || null))}</div>
      <div class="tarjeta mv-aparece"><p class="etiqueta">Según con quién estabas</p>${barras(A.porGrupo(filas, escalaAnalisis, (f) => f.valores.con || null))}</div>
      <div class="tarjeta mv-aparece"><p class="etiqueta">Según dónde estabas</p>${barras(A.porGrupo(filas, escalaAnalisis, (f) => f.valores.lugar || null))}</div>
      <div class="tarjeta mv-aparece"><p class="etiqueta">Celular sin propósito</p>${barras(A.porGrupo(filas, escalaAnalisis, (f) => (f.valores.celular ? (f.valores.celular === "Sí" ? "Sí" : "No") : null), ["Sí", "No"]))}</div>
    </div>

    <div class="tarjeta mv-aparece">
      <p class="etiqueta">Cruces con tus apps</p>
      <p class="sutil">${cov ? (apps.length ? `Leí ${apps.map((a) => nombresApps[a]).join(", ")} en este dispositivo.` : "No encontré tus otras apps en este dispositivo: ábrelas una vez aquí (con su sincronización) y vuelve.") : "Leyendo tus apps…"}</p>
      <table class="tabla"><thead><tr><th>Variable del día</th><th title="Correlación entre días">r</th><th>p</th><th>Días</th><th></th></tr></thead><tbody>
      ${cr.filter((x) => !x.sinDatos).map((x) => `<tr><td>${escapar(x.nombre)} <span class="sutil">· ${escapar(x.app)}</span></td>
        <td>${x.r ? decimal(x.r.r, 2) : "—"}</td><td>${x.r ? textoP(x.r.p) : "—"}</td><td>${x.r?.n ?? "—"}</td>
        <td class="sutil">${x.comparacion && x.comparacion.nSi && x.comparacion.nNo ? `sí ${Math.round(x.comparacion.si)} · no ${Math.round(x.comparacion.no)}` : ""}</td></tr>`).join("") || `<tr><td colspan="5" class="sutil">Sin datos de tus apps todavía.</td></tr>`}
      </tbody></table>
      <p class="ayuda">Cada fila compara la media de «${escapar(nombreEscala(escalaAnalisis))}» de cada día con esa variable del mismo día. Con pocos días, una correlación puede salir grande por azar: míralas como pistas para el modelo de abajo.</p>
    </div>

    <div class="tarjeta mv-aparece">
      <p class="etiqueta">Modelo multinivel</p>
      <p class="sutil">Momentos (nivel 1) dentro de días (nivel 2), con un intercepto aleatorio por día, estimado por REML: el mismo modelo que <code>lmer(y ~ x + (1 | dia))</code>. Las preguntas de momento se separan en su parte <b>dentro del día</b> (cómo estabas respecto a tu media de ese día) y <b>entre días</b> (cómo fue ese día respecto a los demás).</p>
      <label class="campo"><span>Lo que quieres explicar</span>
        <select id="modelo-resultado" class="selector">${escalas.map((p) => `<option value="${p.id}" ${p.id === modelo.resultado ? "selected" : ""}>${escapar(nombreEscala(p.id))}</option>`).join("")}</select></label>
      <div class="predictores">${grupos.map((g) => `<div><p class="sub">${escapar(g)}</p>${posibles.filter((p) => p.grupo === g).map((p) => `<label class="casilla"><input type="checkbox" data-predictor="${p.id}" ${modelo.predictores.includes(p.id) ? "checked" : ""}> ${escapar(p.nombre)}</label>`).join("")}</div>`).join("")}</div>
      <div class="botones-fila"><button type="button" class="boton primario" data-accion-app="ajustar-modelo">Ajustar el modelo</button></div>
      <div id="resultado-modelo">${pintarModelo()}</div>
    </div>

    <div class="tarjeta mv-aparece">
      <p class="etiqueta">Exportar</p>
      <p class="sutil">${filas.length} momentos. La tabla trae una fila por respuesta, con tus variables del día de cada app.</p>
      <div class="botones-fila">
        <button type="button" class="boton" data-accion-app="exportar-csv">Descargar CSV</button>
        <a class="boton" href="https://github.com/airktcher27/pulso-app/tree/main/analisis" target="_blank" rel="noopener">Scripts de R y Python</a>
      </div>
    </div>`;
}

function pintarModelo() {
  const r = modelo.res;
  if (!r) return "";
  if (r.error) return `<p class="texto-alerta">${escapar(r.error)}</p>`;
  const nombre = (datos.preguntas.find((p) => p.id === modelo.resultado)?.texto || "").replace(/[¿?]/g, "");
  const destacados = r.coeficientes.slice(1).filter((c) => c.p != null && c.p < 0.05);
  return `<table class="tabla"><thead><tr><th>Predictor</th><th>b</th><th>IC 95 %</th><th>p</th></tr></thead><tbody>
    ${r.coeficientes.map((c) => `<tr class="${c.p != null && c.p < 0.05 && c.nombre !== "(Intercepto)" ? "destaca" : ""}"><td>${escapar(c.nombre)}</td><td>${decimal(c.b, 2)}</td><td>${decimal(c.li, 2)} a ${decimal(c.ls, 2)}</td><td>${textoP(c.p)}</td></tr>`).join("")}
  </tbody></table>
  <p class="sutil">${r.N} momentos en ${r.dias} días · varianza entre días ${decimal(r.tau2, 1)} · dentro del día ${decimal(r.sigma2, 1)} · ICC ${porcentaje(r.icc)}${r.quitados?.length ? ` · quité por no variar: ${escapar(r.quitados.join(", "))}` : ""}</p>
  ${destacados.length ? `<p>${destacados.map((c) => `Cuando <b>${escapar(c.nombre.toLowerCase())}</b> sube una unidad, «${escapar(nombre.toLowerCase())}» ${c.b > 0 ? "sube" : "baja"} en promedio ${decimal(Math.abs(c.b), 1)} puntos.`).join(" ")}</p>` : `<p class="sutil">Ningún predictor sale claramente distinto de cero (p &lt; 0,05) con estos datos.</p>`}
  <p class="ayuda">Las binarias (sí/no) valen 1 cuando pasa; «hora» está centrada en las 2 p. m.; «aviso anterior» está centrado en 50. Es un modelo exploratorio sobre ti: con muchos predictores y pocos días, alguno puede salir por azar. Para modelos más finos (pendientes aleatorias, AR(1)), usa el CSV con los scripts.</p>`;
}

document.addEventListener("change", (e) => {
  if (e.target.id === "escala-analisis") { escalaAnalisis = e.target.value; pintarAnalisis(); }
  if (e.target.id === "modelo-resultado") { modelo.resultado = e.target.value; modelo.predictores = modelo.predictores.filter((p) => p !== `esc:${modelo.resultado}`); modelo.res = null; pintarAnalisis(); }
  if (e.target.matches("[data-predictor]")) {
    const id = e.target.dataset.predictor;
    modelo.predictores = e.target.checked ? [...new Set([...modelo.predictores, id])] : modelo.predictores.filter((x) => x !== id);
  }
});

function descargar(nombre, texto, tipo) {
  const blob = new Blob([texto], { type: tipo });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ---------- GitHub: el revisor ----------
function configGithub() {
  try {
    const c = JSON.parse(localStorage.getItem("pulso:sync"));
    return c && c.owner && c.token ? c : null;
  } catch {
    return null;
  }
}
const repoApp = () => (datos.ajustes.repoApp || "pulso-app").trim();
const cabeceras = (token) => ({
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
});

let rondas = { cargado: false };
async function consultarRondas() {
  const c = configGithub();
  if (!c) { rondas = { cargado: true, sinConexion: true }; return; }
  const url = `https://api.github.com/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(repoApp())}/actions/workflows/programar.yml/runs?per_page=10`;
  try {
    let r = await fetch(url, { headers: cabeceras(c.token), cache: "no-store" });
    if (r.status === 401 || r.status === 403) r = await fetch(url, { headers: cabeceras(null), cache: "no-store" });
    if (r.status === 404) rondas = { cargado: true, noEncontrado: true };
    else if (!r.ok) rondas = { cargado: true, fallo: true };
    else {
      const lista = (await r.json()).workflow_runs || [];
      const fecha = (x) => Date.parse(x.updated_at || x.run_started_at || x.created_at);
      const ultima = lista[0] || null;
      const ok = lista.find((x) => x.status === "completed" && x.conclusion === "success");
      rondas = { cargado: true, ultima: ultima && { estado: ultima.status, resultado: ultima.conclusion, t: fecha(ultima), url: ultima.html_url }, ultimaOk: ok ? fecha(ok) : null };
    }
  } catch {
    rondas = { cargado: true, fallo: true };
  }
  if ($("#dialogo-ajustes").open) pintarAjustesRevisor();
  if (vista === "ahora" && !formulario) pintarAhora();
}

let pedido = null;
async function programarAhora({ silencioso = false } = {}) {
  const c = configGithub();
  if (!c) { if (!silencioso) abrirConectar(); return false; }
  if (pedido) return true;
  pedido = { id: "", desde: Date.now() };
  try {
    await sync.sincronizar({ interactivo: !silencioso });
    const id = nuevoId();
    const r = await fetch(`https://api.github.com/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(repoApp())}/actions/workflows/programar.yml/dispatches`, {
      method: "POST",
      headers: { ...cabeceras(c.token), "Content-Type": "application/json" },
      body: JSON.stringify({ ref: "main", inputs: { pedido: id } }),
    });
    if (r.status !== 204) {
      pedido = null;
      if (!silencioso) mostrarToast(r.status === 403 || r.status === 404 ? "No pude pedirlo: al token le falta «Actions: Read and write» sobre pulso-app, o el revisor aún no está en GitHub." : `GitHub no aceptó el pedido (${r.status}).`, { largo: true });
      return false;
    }
    pedido = { id, desde: Date.now() };
    if (!silencioso) mostrarToast("Programando… tarda cerca de un minuto");
    setTimeout(seguirPedido, 20000);
    return true;
  } catch {
    pedido = null;
    if (!silencioso) mostrarToast("No pude conectar con GitHub.");
    return false;
  }
}
async function seguirPedido() {
  if (!pedido) return;
  if (Date.now() - pedido.desde > 4 * MIN) { pedido = null; consultarRondas(); return; }
  await sync.sincronizar();
  revisarPedido();
  if (pedido) setTimeout(seguirPedido, 15000);
}
function revisarPedido() {
  if (pedido?.id && datos.revisor?.pedido === pedido.id) {
    mostrarToast(datos.revisor.programados ? `Listo: ${datos.revisor.programados} aviso${datos.revisor.programados === 1 ? "" : "s"} programado${datos.revisor.programados === 1 ? "" : "s"} para las próximas horas` : "Listo: el revisor revisó tu horario");
    pedido = null;
    consultarRondas();
  }
}

// ---------- estado de sincronización ----------
const TEXTO_SYNC = {
  [ESTADOS.SIN_CONFIGURAR]: "Sin conectar",
  [ESTADOS.BLOQUEADO]: "Falta contraseña",
  [ESTADOS.SINCRONIZADO]: "Sincronizado",
  [ESTADOS.PENDIENTE]: "Guardando…",
  [ESTADOS.SINCRONIZANDO]: "Sincronizando…",
  [ESTADOS.ERROR]: "Error",
  [ESTADOS.SIN_CONEXION]: "Sin conexión",
};
function pintarEstadoSync(e, mensaje) {
  const b = $("#boton-sync");
  b.dataset.estado = e;
  $(".texto", b).textContent = TEXTO_SYNC[e] || e;
  b.title = mensaje || TEXTO_SYNC[e] || "";
  const avisos = $("#avisos");
  let html = "";
  if (e === ESTADOS.ERROR) {
    html = `<div class="aviso alerta mv-aviso"><p><b>No se pudo sincronizar.</b> ${escapar(mensaje)}</p><button class="boton" data-accion-app="reintentar">Reintentar</button></div>`;
  } else if (e === ESTADOS.BLOQUEADO) {
    html = `<div class="aviso alerta mv-aviso"><p>${escapar(mensaje || "Escribe tu contraseña de cifrado para sincronizar en este dispositivo.")}</p><button class="boton primario" data-accion-app="desbloquear">Escribir contraseña</button></div>`;
  }
  // Solo se reescribe si cambió: así el aviso entra una vez y no vuelve a entrar en cada estado de la sincronización.
  if (avisos.dataset.html !== html) {
    avisos.dataset.html = html;
    const viejo = avisos.firstElementChild;
    if (!html && viejo && window.Movimiento) Movimiento.quitar(viejo);
    else avisos.innerHTML = html;
  }
  if ($("#dialogo-ajustes").open) { pintarAjustesSync(); pintarAjustesRevisor(); }
}

// ---------- toast ----------
let temporizadorToast;
// check: true dibuja un check junto al texto (cuando algo quedó guardado o conectado).
function mostrarToast(texto, { largo = false, check = false } = {}) {
  document.querySelector(".toast")?.remove();
  const t = document.createElement("div");
  t.className = "toast mv-aviso";
  t.setAttribute("role", "status");
  t.innerHTML = `${check ? `<svg class="toast-check" viewBox="0 0 24 24" aria-hidden="true"><path class="mv-trazo" pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg>` : ""}<span>${escapar(texto)}</span>`;
  (document.querySelector("dialog[open]") || document.body).append(t);
  clearTimeout(temporizadorToast);
  temporizadorToast = setTimeout(() => (window.Movimiento ? Movimiento.quitar(t) : t.remove()), largo ? 7000 : 3500);
}

// ---------- clics generales ----------
document.addEventListener("click", (e) => {
  const resp = e.target.closest("[data-responder]");
  if (resp) {
    const a = buscarAviso(resp.dataset.responder);
    if (a) abrirFormulario(a);
    return;
  }
  const fila = e.target.closest("[data-respuesta]");
  if (fila) { abrirDetalle(fila.dataset.respuesta); return; }
  const b = e.target.closest("[data-accion-app]");
  if (b) {
    switch (b.dataset.accionApp) {
      case "conectar": abrirConectar(); break;
      case "desbloquear": sync.sincronizar({ interactivo: true }); break;
      case "reintentar": case "sincronizar-ya": sync.sincronizar({ interactivo: true }); break;
      case "propio": abrirFormulario(null, "propio"); break;
      case "cancelar-form":
        if (Object.keys(formulario?.valores || {}).length && !confirm("¿Salir sin guardar esta respuesta?")) return;
        formulario = null; pintar(); break;
      case "programar": programarAhora(); break;
      case "ajustes-ntfy": abrirAjustes().then(() => $("#form-ntfy").scrollIntoView({ block: "start" })); break;
      case "ajustes-revisor": abrirAjustes().then(() => $("#ajustes-revisor").scrollIntoView({ block: "start" })); break;
      case "ajustar-modelo": {
        const filas = A.tabla(datos, cov);
        modelo.res = A.ajustarModelo(filas, modelo.resultado, modelo.predictores, datos.preguntas);
        $("#resultado-modelo").innerHTML = pintarModelo();
        break;
      }
      case "exportar-csv": {
        const filas = A.tabla(datos, cov);
        descargar(`pulso-${hoyISO()}.csv`, A.aCSV(filas, datos.preguntas), "text/csv;charset=utf-8");
        break;
      }
      case "exportar-json":
        descargar(`pulso-${hoyISO()}.json`, JSON.stringify({ app: "pulso", version: VERSION, exportado: new Date().toISOString(), preguntas: datos.preguntas, respuestas: datos.respuestas }, null, 2), "application/json");
        break;
      case "olvidar-clave":
        if (confirm("¿Olvidar la contraseña en este dispositivo? Se pedirá otra vez al sincronizar.")) sync.olvidarContrasena();
        break;
      case "desconectar":
        if (confirm("¿Desconectar este dispositivo de GitHub? Tus respuestas siguen en GitHub; solo este dispositivo deja de sincronizar.")) sync.desconectar();
        break;
    }
  }
  if (e.target.matches("[data-cerrar]")) e.target.closest("dialog").close();
});
document.querySelectorAll("dialog").forEach((d) =>
  d.addEventListener("click", (e) => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
  })
);

// ---------- ajustes ----------
$("#boton-ajustes").addEventListener("click", abrirAjustes);
$("#boton-sync").addEventListener("click", () => {
  if (sync.estado === ESTADOS.SIN_CONFIGURAR) abrirConectar();
  else sync.sincronizar({ interactivo: true });
});

async function abrirAjustes() {
  $("#version").textContent = VERSION;
  pintarAjustesAvisos();
  pintarAjustesEstudio();
  pintarPreguntas();
  pintarAjustesApariencia();
  pintarAjustesNtfy();
  pintarAjustesRevisor();
  pintarAjustesSync();
  if (!$("#dialogo-ajustes").open) $("#dialogo-ajustes").showModal();
}

function pintarAjustesAvisos() {
  const f = $("#form-avisos");
  const a = datos.ajustes;
  f.activo.checked = a.activo !== false;
  f.pausaHasta.value = a.pausaHasta || "";
  f.avisosPorDia.value = String(a.avisosPorDia);
  f.separacionMin.value = String(a.separacionMin);
  f.ventanaMin.value = String(a.ventanaMin);
  f.prioridad.value = String(a.prioridad);
  f.cierre.checked = !!a.cierre;
  const orden = [1, 2, 3, 4, 5, 6, 0];
  $("#horario").innerHTML = orden.map((i) => {
    const d = a.horario[i];
    return `<div class="fila-horario" data-dia="${i}">
      <label class="casilla"><input type="checkbox" data-h="activo" ${d.activo ? "checked" : ""}> ${DIAS_CORTOS[i]}</label>
      <input type="time" data-h="inicio" value="${d.inicio}" ${d.activo ? "" : "disabled"}>
      <span class="sutil">a</span>
      <input type="time" data-h="fin" value="${d.fin}" ${d.activo ? "" : "disabled"}>
    </div>`;
  }).join("");
}
let temporizadorAvisos;
$("#form-avisos").addEventListener("input", (e) => {
  clearTimeout(temporizadorAvisos);
  temporizadorAvisos = setTimeout(() => {
    const f = $("#form-avisos");
    const a = datos.ajustes;
    a.activo = f.activo.checked;
    a.pausaHasta = f.pausaHasta.value || "";
    a.avisosPorDia = Number(f.avisosPorDia.value);
    a.separacionMin = Number(f.separacionMin.value);
    a.ventanaMin = Number(f.ventanaMin.value);
    a.prioridad = Number(f.prioridad.value);
    a.cierre = f.cierre.checked;
    for (const fila of $$("#horario .fila-horario")) {
      const d = a.horario[Number(fila.dataset.dia)];
      d.activo = $('[data-h="activo"]', fila).checked;
      d.inicio = $('[data-h="inicio"]', fila).value || d.inicio;
      d.fin = $('[data-h="fin"]', fila).value || d.fin;
      $$('input[type="time"]', fila).forEach((x) => (x.disabled = !d.activo));
    }
    guardarHorario();
    pintar();
  }, 500);
});
$("#form-avisos").addEventListener("submit", (e) => e.preventDefault());

function pintarAjustesEstudio() {
  const f = $("#form-estudio");
  f.inicioEstudio.value = datos.ajustes.inicioEstudio || "";
  f.semanas.value = String(datos.ajustes.semanas ?? 6);
}
$("#form-estudio").addEventListener("input", () => {
  const f = $("#form-estudio");
  datos.ajustes.inicioEstudio = f.inicioEstudio.value || "";
  datos.ajustes.semanas = Number(f.semanas.value);
  guardar();
  pintar();
});
$("#form-estudio").addEventListener("submit", (e) => e.preventDefault());

// --- preguntas ---
function pintarPreguntas() {
  const usadas = new Set(datos.respuestas.flatMap((r) => Object.keys(r.valores || {})));
  $("#lista-preguntas").innerHTML = datos.preguntas.map((p, i) => `<div class="fila-pregunta ${p.activa === false ? "inactiva" : ""}">
    <div class="fp-texto"><b>${escapar(p.texto)}</b><span class="sutil">${escapar(TIPOS[p.tipo])} · ${escapar(MOMENTOS[p.momento] || "")}${usadas.has(p.id) ? " · con respuestas" : ""}</span></div>
    <div class="fp-botones">
      <button type="button" class="boton boton-icono" data-pregunta-accion="subir" data-i="${i}" title="Subir" ${i === 0 ? "disabled" : ""}>↑</button>
      <button type="button" class="boton boton-icono" data-pregunta-accion="bajar" data-i="${i}" title="Bajar" ${i === datos.preguntas.length - 1 ? "disabled" : ""}>↓</button>
      <button type="button" class="boton" data-pregunta-accion="editar" data-i="${i}">Editar</button>
      <button type="button" class="boton" data-pregunta-accion="activar" data-i="${i}">${p.activa === false ? "Activar" : "Desactivar"}</button>
    </div></div>`).join("");
}
$("#lista-preguntas").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pregunta-accion]");
  if (!b) return;
  const i = Number(b.dataset.i);
  const p = datos.preguntas;
  if (b.dataset.preguntaAccion === "subir" && i > 0) [p[i - 1], p[i]] = [p[i], p[i - 1]];
  else if (b.dataset.preguntaAccion === "bajar" && i < p.length - 1) [p[i + 1], p[i]] = [p[i], p[i + 1]];
  else if (b.dataset.preguntaAccion === "activar") p[i].activa = p[i].activa === false;
  else if (b.dataset.preguntaAccion === "editar") { abrirPregunta(i); return; }
  guardar();
  pintarPreguntas();
});
$("#boton-nueva-pregunta").addEventListener("click", () => abrirPregunta(null));

let preguntaEditando = null;
function abrirPregunta(i) {
  preguntaEditando = i;
  const p = i == null ? { tipo: "escala", momento: "siempre", texto: "", min: "Nada", max: "Muchísimo", opciones: [] } : datos.preguntas[i];
  const f = $("#form-pregunta");
  f.tipo.innerHTML = Object.entries(TIPOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  f.momento.innerHTML = Object.entries(MOMENTOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  f.texto.value = p.texto || "";
  f.tipo.value = p.tipo;
  f.momento.value = p.momento || "siempre";
  f.min.value = p.min || "";
  f.max.value = p.max || "";
  f.opciones.value = (p.opciones || []).join("\n");
  f.opcional.checked = !!p.opcional;
  $("#titulo-pregunta").textContent = i == null ? "Nueva pregunta" : "Editar pregunta";
  $("#error-pregunta").textContent = "";
  actualizarFormPregunta();
  $("#dialogo-pregunta").showModal();
}
function actualizarFormPregunta() {
  const t = $("#form-pregunta").tipo.value;
  $("#campos-escala").classList.toggle("oculto", t !== "escala");
  $("#campo-opciones").classList.toggle("oculto", t !== "una" && t !== "varias");
}
$("#form-pregunta").tipo.addEventListener("change", actualizarFormPregunta);
$("#form-pregunta").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const opciones = f.opciones.value.split("\n").map((x) => x.trim()).filter(Boolean);
  if ((f.tipo.value === "una" || f.tipo.value === "varias") && opciones.length < 2) { $("#error-pregunta").textContent = "Pon al menos dos opciones."; return; }
  const base = preguntaEditando == null ? { id: `q${nuevoId().replace(/-/g, "").slice(0, 8)}`, activa: true } : datos.preguntas[preguntaEditando];
  const p = { ...base, texto: f.texto.value.trim(), tipo: f.tipo.value, momento: f.momento.value, opcional: f.opcional.checked };
  if (p.tipo === "escala") { p.min = f.min.value.trim(); p.max = f.max.value.trim(); }
  if (p.tipo === "una" || p.tipo === "varias") p.opciones = opciones;
  if (preguntaEditando == null) datos.preguntas.push(p);
  else datos.preguntas[preguntaEditando] = p;
  guardar();
  $("#dialogo-pregunta").close();
  pintarPreguntas();
});

function pintarAjustesApariencia() {
  for (const b of $("#opciones-tema").children) b.setAttribute("aria-pressed", String(b.dataset.tema === temaDispositivo()));
  $("#opciones-estilo").innerHTML = ESTILOS.map((x) => `<button type="button" class="estilo-opcion" data-estilo="${x.id}" aria-pressed="${x.id === datos.ajustes.estilo}">
    <span class="mini" style="background:${x.muestra[0]}" aria-hidden="true"><i style="background:${x.muestra[1]}"></i><i style="background:${x.muestra[2]}"></i><i style="background:${x.muestra[3]}"></i></span>
    <span class="nombre-estilo" style="font-family:${x.letra};font-weight:${x.peso}">${x.nombre}</span></button>`).join("");
  // Tono (solo con Sobrio) y Movimiento: claves compartidas con todas tus apps (apariencia.js).
  $("#seccion-tono").classList.toggle("oculto", datos.ajustes.estilo !== "sobrio" || !window.Apariencia);
  if (window.Apariencia) {
    Apariencia.pintarTonos($("#opciones-tono"), () => aplicarApariencia());
    Apariencia.pintarMovimiento($("#opciones-movimiento"));
  }
}
// El color nuevo se extiende en círculo desde el botón que tocaste (si el movimiento lo permite).
function conCirculo(evento, cambio) {
  if (window.Movimiento) Movimiento.cambiarTema(evento, cambio);
  else cambio();
}
$("#opciones-tema").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tema]");
  if (!b) return;
  try { localStorage.setItem(K_TEMA, b.dataset.tema); } catch {}
  conCirculo(e, () => { aplicarApariencia(); pintarAjustesApariencia(); });
});
$("#opciones-estilo").addEventListener("click", (e) => {
  const b = e.target.closest("[data-estilo]");
  if (!b) return;
  datos.ajustes.estilo = b.dataset.estilo;
  conCirculo(e, () => { aplicarApariencia(); pintarAjustesApariencia(); });
  guardar();
});

// --- ntfy ---
function pintarAjustesNtfy() {
  const f = $("#form-ntfy");
  const a = datos.ajustes;
  f.servidor.value = a.ntfyServidor || "https://ntfy.sh";
  f.tema.value = a.ntfyTema || "";
  f.tema.placeholder = "Toca «Generar mi tema»";
  f.token.value = a.ntfyToken || "";
  $("#boton-generar-tema").textContent = a.ntfyTema ? "Generar un tema nuevo" : "Generar mi tema";
  $("#info-ntfy").textContent = "";
}
let temporizadorNtfy;
$("#form-ntfy").addEventListener("input", () => {
  clearTimeout(temporizadorNtfy);
  temporizadorNtfy = setTimeout(() => {
    const f = $("#form-ntfy");
    datos.ajustes.ntfyServidor = f.servidor.value.trim() || "https://ntfy.sh";
    datos.ajustes.ntfyTema = f.tema.value.trim();
    datos.ajustes.ntfyToken = f.token.value.trim();
    guardar();
  }, 600);
});
$("#form-ntfy").addEventListener("submit", (e) => e.preventDefault());
$("#boton-generar-tema").addEventListener("click", () => {
  if (datos.ajustes.ntfyTema && !confirm("¿Cambiar de tema? Tendrás que suscribirte al nuevo en el celular.")) return;
  datos.ajustes.ntfyTema = temaAleatorio();
  guardar();
  pintarAjustesNtfy();
});
$("#boton-copiar-tema").addEventListener("click", async () => {
  const tema = $("#form-ntfy").tema.value.trim();
  if (!tema) return;
  try { await navigator.clipboard.writeText(tema); mostrarToast("Tema copiado"); } catch { $("#form-ntfy").tema.select(); }
});
$("#boton-probar-aviso").addEventListener("click", async () => {
  clearTimeout(temporizadorNtfy);
  const f = $("#form-ntfy");
  const servidor = (f.servidor.value.trim() || "https://ntfy.sh").replace(/\/+$/, "");
  const tema = f.tema.value.trim();
  const info = $("#info-ntfy");
  if (!tema) { info.textContent = "Primero genera tu tema."; return; }
  datos.ajustes.ntfyServidor = servidor;
  datos.ajustes.ntfyTema = tema;
  datos.ajustes.ntfyToken = f.token.value.trim();
  guardar();
  info.textContent = "Enviando…";
  const url = new URL("./#propio", location.href).href;
  try {
    const headers = { "Content-Type": "application/json" };
    if (datos.ajustes.ntfyToken) headers.Authorization = `Bearer ${datos.ajustes.ntfyToken}`;
    const r = await fetch(servidor + "/", {
      method: "POST", headers,
      body: JSON.stringify({ topic: tema, title: "Pulso", message: "Así te llegarán los avisos. Tócalo para abrir un registro de prueba.", tags: ["sparkles"], priority: 4, click: url, actions: [{ action: "view", label: "Responder", url, clear: true }] }),
    });
    info.textContent = r.ok ? "Enviado. Si no te llegó, revisa que estés suscrito a ese mismo tema y servidor." : `El servidor respondió ${r.status}.${r.status === 401 || r.status === 403 ? " Revisa el token de acceso." : ""}`;
  } catch {
    info.textContent = "No pude conectar con el servidor de ntfy.";
  }
});

// --- revisor ---
function pintarAjustesRevisor() {
  const c = configGithub();
  const dueno = c?.owner || "tu-usuario";
  let estado;
  if (!c) estado = "Conecta la app con GitHub para ver el revisor.";
  else if (rondas.noEncontrado) estado = "No encuentro el revisor en pulso-app (¿el repo es privado o el token no lo ve?).";
  else if (rondas.ultimaOk) estado = `Última ronda bien ${hace(rondas.ultimaOk)}.`;
  else if (rondas.ultima) estado = rondas.ultima.resultado === "failure" ? "La última ronda falló: revisa los secretos." : "Todavía no ha terminado una ronda.";
  else estado = rondas.cargado ? "Todavía no ha corrido." : "Consultando…";
  $("#ajustes-revisor").innerHTML = `
    <p class="info-sync">${escapar(estado)}${rondas.ultima?.url ? ` · <a href="${escapar(rondas.ultima.url)}" target="_blank" rel="noopener">ver en GitHub</a>` : ""}</p>
    <ol class="pasos">
      <li>Abre <a href="https://github.com/${encodeURIComponent(dueno)}/${encodeURIComponent(repoApp())}/settings/secrets/actions" target="_blank" rel="noopener">${escapar(repoApp())} → Settings → Secrets and variables → Actions</a>.</li>
      <li>Crea el secreto <code>PULSO_TOKEN</code> con el mismo token que pusiste en esta app.</li>
      <li>Crea el secreto <code>PULSO_CLAVE</code> con tu contraseña de cifrado de Pulso.</li>
      <li>Toca <b>Programar ahora</b>.</li>
    </ol>
    <div class="botones-fila"><button type="button" class="boton" data-accion-app="programar">Programar ahora</button></div>
    <p class="ayuda">El revisor corre dos veces por hora y deja en ntfy los avisos de las próximas 2 horas y media: ntfy los guarda y te los entrega al minuto exacto, aunque GitHub se atrase. El registro de cada ronda es público, pero solo dice cuántos avisos programó.</p>`;
}

function pintarAjustesSync() {
  const c = sync.config;
  const info = $("#info-sync");
  const botones = $("#botones-sync");
  if (!c) {
    info.textContent = "No está conectada: tus respuestas viven solo en este dispositivo y el revisor no puede mandarte avisos.";
    botones.innerHTML = `<button class="boton primario" data-accion-app="conectar">Conectar con GitHub</button>`;
    return;
  }
  const cuandoSync = sync.ultimaSincronizacion ? new Date(sync.ultimaSincronizacion).toLocaleString("es-CO") : "aún no";
  info.innerHTML = `Conectada a <code>${escapar(c.usuario)}/${escapar(c.repo)}</code> · ${escapar(TEXTO_SYNC[sync.estado])} · última: ${escapar(cuandoSync)}`;
  botones.innerHTML = `
    <button class="boton" data-accion-app="sincronizar-ya">Sincronizar ahora</button>
    ${sync.estado === ESTADOS.BLOQUEADO ? `<button class="boton" data-accion-app="desbloquear">Escribir contraseña</button>` : ""}
    <button class="boton" data-accion-app="conectar">Cambiar conexión</button>
    <button class="boton" data-accion-app="olvidar-clave">Olvidar contraseña aquí</button>
    <button class="boton peligro" data-accion-app="desconectar">Desconectar</button>`;
}

// ---------- conectar / contraseña ----------
function abrirConectar() {
  const f = $("#form-conectar");
  const c = sync.config;
  if (c) { f.usuario.value = c.usuario; f.repo.value = c.repo; }
  else if (!f.usuario.value) f.usuario.value = location.hostname.endsWith(".github.io") ? location.hostname.split(".")[0] : "";
  $("#error-conectar").textContent = "";
  $("#dialogo-conectar").showModal();
}
$("#form-conectar").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const boton = $("#boton-conectar-ok");
  boton.disabled = true;
  boton.textContent = "Probando…";
  $("#error-conectar").textContent = "";
  try {
    $("#dialogo-conectar").close();
    await sync.configurar({ usuario: f.usuario.value, repo: f.repo.value, token: f.token.value });
    f.token.value = "";
    if (sync.estado === ESTADOS.SINCRONIZADO) mostrarToast("Conectado con GitHub", { check: true });
    consultarRondas();
  } catch (err) {
    $("#error-conectar").textContent = err.message || String(err);
    $("#dialogo-conectar").showModal();
  } finally {
    boton.disabled = false;
    boton.textContent = "Conectar";
  }
});

function pedirContrasena({ isNew }) {
  return new Promise((resolver) => {
    const dlg = $("#dialogo-desbloquear");
    const f = $("#form-desbloquear");
    f.reset();
    $("#titulo-contrasena").textContent = isNew ? "Crea una contraseña de cifrado" : "Escribe tu contraseña de cifrado";
    $("#texto-contrasena").textContent = isNew
      ? "Cifra tus respuestas antes de subirlas a GitHub. Usa una solo para Pulso: también la vas a poner como secreto del revisor. Si la pierdes, no se puede recuperar."
      : "Es la contraseña con la que cifraste Pulso en tu otro dispositivo.";
    $("#repetir-contrasena").classList.toggle("oculto", !isNew);
    f.repetir.required = !!isNew;
    $("#error-desbloquear").textContent = "";
    const terminar = (valor) => {
      f.removeEventListener("submit", enviar);
      dlg.removeEventListener("close", cerrar);
      if (dlg.open) dlg.close();
      resolver(valor);
    };
    const enviar = (e) => {
      e.preventDefault();
      if (isNew && f.contrasena.value.length < 8) { $("#error-desbloquear").textContent = "Usa al menos 8 caracteres."; return; }
      if (isNew && f.contrasena.value !== f.repetir.value) { $("#error-desbloquear").textContent = "Las contraseñas no coinciden."; return; }
      terminar(f.contrasena.value);
    };
    const cerrar = () => terminar(null);
    f.addEventListener("submit", enviar);
    dlg.addEventListener("close", cerrar);
    dlg.showModal();
    f.contrasena.focus();
  });
}

// ---------- enlaces: #r=<id> (desde el aviso) y #propio ----------
async function atenderEnlace() {
  const h = location.hash;
  if (h === "#propio") {
    history.replaceState(null, "", location.pathname + location.search);
    abrirFormulario(null, "propio");
    return;
  }
  const m = /^#r=(.+)$/.exec(h);
  if (!m) return;
  history.replaceState(null, "", location.pathname + location.search);
  const id = decodeURIComponent(m[1]);
  // Primero trae lo último (por si ya respondiste en otro dispositivo o el revisor fijó el horario).
  try { if (sync.config) await sync.sincronizar(); } catch {}
  datos = normalizarDatos(clonar(sync.datos));
  if (respondida(id)) { mostrarToast("Ya respondiste este aviso"); vista = "ahora"; pintar(); return; }
  const a = buscarAviso(id);
  if (!a) { mostrarToast("No encuentro ese aviso. Puedes registrar cómo estás ahora.", { largo: true }); vista = "ahora"; pintar(); return; }
  if (Date.now() > a.t + ventana() + 30 * MIN) {
    mostrarToast(`Ese aviso venció (era de las ${horaCorta(a.t, zona())}). Puedes registrar cómo estás ahora.`, { largo: true });
    vista = "ahora"; pintar(); return;
  }
  abrirFormulario(a);
}

// ---------- arranque ----------
aplicarApariencia();
listo = true;
pintar();
pintarEstadoSync(sync.estado, sync.mensaje);
sync.iniciar();
consultarRondas();
atenderEnlace();
window.addEventListener("hashchange", atenderEnlace);

setInterval(() => {
  if (document.visibilityState !== "visible") return;
  if (formulario) { relojFormulario(); return; }
  if (vista === "ahora") pintarAhora();
  $("#insignia-ahora").classList.toggle("oculto", !avisoAbierto() || vista === "ahora");
}, 30 * 1000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") { if (sync.config && !formulario) sync.sincronizar(); consultarRondas(); }
});

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
