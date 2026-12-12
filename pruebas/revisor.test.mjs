import test from "node:test";
import assert from "node:assert/strict";
import { programarTodo, memoria, fijarPlan, HORIZONTE } from "../revisor/programar.mjs";
import { planDelDia, normalizarHorario } from "../js/horario.js";

const ajustes = { semilla: "prueba", avisosPorDia: 5, separacionMin: 45, ventanaMin: 30, horario: normalizarHorario({}), ntfyTema: "pulso-prueba", ntfyServidor: "https://ntfy.sh", zona: "America/Bogota" };

function falsoNtfy() {
  const enviados = [];
  return { enviados, fetchFn: async (url, op) => { enviados.push({ url, cuerpo: JSON.parse(op.body) }); return { ok: true }; } };
}

async function ronda(store, ahora, extra = {}) {
  const ntfy = falsoNtfy();
  const res = await programarTodo({ store, ahora: () => ahora, fetchFn: ntfy.fetchFn, urlApp: "https://x.github.io/pulso-app/", ...extra });
  await store.putRecords(res.cambios);
  return { res, ntfy };
}

test("programa con demora solo los avisos de las próximas 2 h y media, y no repite", async () => {
  const store = memoria();
  await store.putRecords([{ col: "ajustes", id: "general", ...ajustes, updatedAt: 1 }]);
  const fecha = "2026-12-14";
  const plan = planDelDia(ajustes, fecha);
  const ahora = plan[0].t - 60 * 60000; // una hora antes del primero
  const { res, ntfy } = await ronda(store, ahora);
  const esperados = plan.filter((a) => a.t - ahora <= HORIZONTE);
  assert.equal(res.programados, esperados.length);
  for (const e of ntfy.enviados) {
    assert.equal(e.cuerpo.topic, "pulso-prueba");
    assert.ok(Number(e.cuerpo.delay) * 1000 > ahora);
    assert.match(e.cuerpo.click, /#r=2026-12-14-\d{4}$/);
  }
  const otra = await ronda(store, ahora + 30 * 60000);
  const nuevos = plan.filter((a) => a.t - (ahora + 30 * 60000) <= HORIZONTE).length - esperados.length;
  assert.equal(otra.res.programados, nuevos);
});

test("no manda avisos ya respondidos ni vencidos, ni en pausa", async () => {
  const store = memoria();
  const fecha = "2026-12-14";
  const plan = planDelDia(ajustes, fecha);
  await store.putRecords([
    { col: "ajustes", id: "general", ...ajustes, updatedAt: 1 },
    { col: "respuestas", id: plan[1].id, valores: {}, updatedAt: 1 },
  ]);
  const ahora = plan[1].t + 60 * 60000; // el primero ya venció
  const { ntfy } = await ronda(store, ahora);
  const ids = ntfy.enviados.map((e) => decodeURIComponent(e.cuerpo.click.split("#r=")[1]));
  assert.ok(!ids.includes(plan[0].id));
  assert.ok(!ids.includes(plan[1].id));

  const pausado = memoria();
  await pausado.putRecords([{ col: "ajustes", id: "general", ...ajustes, pausaHasta: "2026-12-31", updatedAt: 1 }]);
  const p = await ronda(pausado, plan[0].t - 30 * 60000);
  assert.equal(p.res.programados, 0);
});

test("si cambias los ajustes a mitad del día, conserva lo ya mandado y rehace el resto", () => {
  const fecha = "2026-12-14";
  const plan0 = planDelDia(ajustes, fecha);
  const previo = { avisos: plan0, creado: plan0[0].t - 3600e3, pausa: false };
  const ahora = plan0[1].t + 60e3;
  const envios = { [plan0[0].id]: {}, [plan0[1].id]: {} };
  const nuevo = fijarPlan({ ...ajustes, avisosPorDia: 8, cambioEn: ahora }, fecha, previo, envios, ahora);
  assert.ok(nuevo);
  assert.deepEqual(nuevo.avisos.slice(0, 2).map((a) => a.id), [plan0[0].id, plan0[1].id]);
  assert.ok(nuevo.avisos.slice(2).every((a) => a.t > ahora));
  assert.deepEqual(nuevo.avisos.map((a) => a.n), nuevo.avisos.map((_, i) => i + 1));
  assert.equal(fijarPlan(ajustes, fecha, { ...nuevo, creado: ahora }, envios, ahora + 1), null);
});

test("el registro no muestra datos personales", async () => {
  const store = memoria();
  await store.putRecords([{ col: "ajustes", id: "general", ...ajustes, updatedAt: 1 }]);
  const lineas = [];
  await ronda(store, Date.UTC(2026, 11, 14, 14), { log: (l) => lineas.push(l) });
  const texto = lineas.join("\n");
  assert.ok(!texto.includes("pulso-prueba"));
  assert.match(texto, /Avisos programados: \d+/);
});
