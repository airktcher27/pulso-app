import test from "node:test";
import assert from "node:assert/strict";
import { planDelDia, aUtc, fechaEn, enPausa, normalizarHorario, fechaDeId } from "../js/horario.js";

const aj = { semilla: "prueba", avisosPorDia: 5, separacionMin: 45, horario: normalizarHorario({}) };

test("aUtc convierte la hora de Bogotá a UTC", () => {
  assert.equal(new Date(aUtc("2026-12-12", "08:30")).toISOString(), "2026-12-12T13:30:00.000Z");
});

test("el plan respeta el horario, la cantidad y la separación mínima", () => {
  for (let d = 1; d <= 60; d++) {
    const fecha = fechaEn(Date.UTC(2027, 0, d, 17));
    const plan = planDelDia(aj, fecha);
    const h = normalizarHorario(aj)[new Date(fecha + "T12:00:00Z").getUTCDay()];
    assert.equal(plan.length, 5, fecha);
    const ini = aUtc(fecha, h.inicio), fin = aUtc(fecha, h.fin);
    for (const a of plan) assert.ok(a.t >= ini && a.t <= fin, `${a.id} fuera del horario`);
    for (let i = 1; i < plan.length; i++) assert.ok(plan[i].t - plan[i - 1].t >= 44 * 60000, `${fecha}: avisos muy juntos`);
    assert.deepEqual(plan.map((a) => a.n), [1, 2, 3, 4, 5]);
    assert.equal(new Set(plan.map((a) => a.id)).size, plan.length);
    assert.equal(fechaDeId(plan[0].id), fecha);
  }
});

test("el plan es el mismo cada vez (semilla fija) y cambia con otra semilla", () => {
  const a = planDelDia(aj, "2026-12-14").map((x) => x.t);
  assert.deepEqual(planDelDia(aj, "2026-12-14").map((x) => x.t), a);
  assert.notDeepEqual(planDelDia({ ...aj, semilla: "otra" }, "2026-12-14").map((x) => x.t), a);
});

test("con cierre, el cierre va media hora antes del fin y es el último", () => {
  const plan = planDelDia({ ...aj, cierre: true }, "2026-12-14");
  const c = plan.at(-1);
  assert.equal(c.tipo, "cierre");
  assert.equal(c.t, aUtc("2026-12-14", "22:00"));
  assert.equal(plan.filter((a) => a.tipo === "aviso").length, 5);
});

test("día apagado y pausa", () => {
  const h = normalizarHorario({});
  h[0].activo = false;
  assert.deepEqual(planDelDia({ ...aj, horario: h }, "2026-12-13"), []); // domingo
  assert.ok(enPausa({ pausaHasta: "2026-12-20" }, "2026-12-20"));
  assert.ok(!enPausa({ pausaHasta: "2026-12-20" }, "2026-12-21"));
  assert.ok(enPausa({ activo: false }, "2026-12-21"));
});
