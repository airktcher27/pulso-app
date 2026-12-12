// De punta a punta: la app sube los ajustes cifrados, el revisor los lee, programa y sube el plan.
import test from "node:test";
import assert from "node:assert/strict";
import { runSync } from "../js/comun/sync.js";
import { ejecutar, memoria } from "../revisor/programar.mjs";
import { aRegistros, desdeRegistros } from "../js/registros.js";
import { normalizarHorario } from "../js/horario.js";
import { PREGUNTAS_INICIALES } from "../js/preguntas.js";

function ghFalso() {
  let archivo = null, n = 0;
  return {
    get archivo() { return archivo; },
    async get() { return archivo && { ...archivo }; },
    async put(text, sha) {
      if ((archivo?.sha || null) !== (sha || null)) { const e = new Error("conflicto"); e.code = "CONFLICT"; throw e; }
      archivo = { sha: `s${++n}`, text };
      return { sha: archivo.sha };
    },
  };
}

test("la app y el revisor se entienden a través del archivo cifrado", { timeout: 60000 }, async () => {
  const gh = ghFalso();
  const clave = "una-clave-larga";
  const app = memoria();
  const ajustes = { semilla: "e2e", avisosPorDia: 5, separacionMin: 45, ventanaMin: 30, horario: normalizarHorario({}), ntfyTema: "pulso-secreto", zona: "America/Bogota" };
  await app.putRecords(aRegistros({ ajustes, preguntas: PREGUNTAS_INICIALES(), respuestas: [] }).map((r) => ({ ...r, updatedAt: 1, dev: "app", deleted: false })));
  await runSync({ store: app, gh, getPassphrase: async () => clave });
  assert.ok(gh.archivo);
  assert.ok(!gh.archivo.text.includes("pulso-secreto"), "el archivo debe ir cifrado");

  const enviados = [];
  const ahora = Date.UTC(2026, 11, 14, 15); // 10 a. m. en Bogotá
  const lineas = [];
  const res = await ejecutar({ gh, clave, ahora: () => ahora, fetchFn: async (u, o) => { enviados.push(JSON.parse(o.body)); return { ok: true }; }, urlApp: "https://x.github.io/pulso-app/", log: (l) => lineas.push(l) });
  assert.ok(res.programados > 0);
  assert.equal(enviados.length, res.programados);

  await runSync({ store: app, gh, getPassphrase: async () => clave });
  const datos = desdeRegistros(await app.getAllRecords());
  const plan = datos.dias["2026-12-14"]?.avisos || [];
  assert.ok(plan.length >= 3 && plan.every((a) => a.t > ahora), "el plan fijado tiene los avisos que faltan del día");
  assert.equal(plan[0].n, 1);
  assert.equal(Object.keys(datos.envios).length, res.programados);
  assert.ok(!lineas.join(" ").includes("pulso-secreto"));
});
