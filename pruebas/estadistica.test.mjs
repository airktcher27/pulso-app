import test from "node:test";
import assert from "node:assert/strict";
import { multinivel, valorP, tCritico, correlacion } from "../js/estadistica.js";

function normal(r) { return Math.sqrt(-2 * Math.log(r() || 1e-12)) * Math.cos(2 * Math.PI * r()); }
function lcg(s) { return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

test("valores p y t críticos", () => {
  assert.ok(Math.abs(valorP(2, 30) - 0.0546) < 0.001);
  assert.ok(Math.abs(tCritico(30) - 2.042) < 0.002);
});

test("correlación perfecta", () => {
  const c = correlacion([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]);
  assert.ok(Math.abs(c.r - 1) < 1e-9);
});

test("el modelo multinivel recupera los parámetros de una simulación", () => {
  const r = lcg(7);
  const filas = [];
  for (let d = 0; d < 60; d++) {
    const u = 10 * normal(r);
    for (let i = 0; i < 5; i++) { const x = 20 * normal(r); filas.push({ grupo: `d${d}`, x: [x], y: 50 + 0.5 * x + u + 8 * normal(r) }); }
  }
  const m = multinivel(filas, ["x"]);
  assert.ok(!m.error, m.error);
  const b = m.coeficientes[1];
  assert.ok(Math.abs(b.b - 0.5) < 0.1, `b=${b.b}`);
  assert.ok(b.p < 0.001);
  assert.ok(m.icc > 0.3 && m.icc < 0.8, `icc=${m.icc}`);
});

test("con pocos datos devuelve un error legible", () => {
  const m = multinivel([{ grupo: "a", y: 1, x: [1] }], ["x"]);
  assert.ok(m.error);
});
