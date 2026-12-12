// Pulso · estadística sin dependencias: descriptivos, correlación y un modelo multinivel de intercepto aleatorio.
//
// Modelo: y_ij = X_ij·β + u_j + e_ij, con u_j ~ N(0, τ²) por día y e_ij ~ N(0, σ²).
// Se estima por REML perfilando λ = τ²/σ²: para cada λ, la transformación de «casi desmedia»
// (restar θ_j veces la media del día, θ_j = 1 − 1/√(1 + n_j·λ)) convierte el modelo en mínimos cuadrados
// ordinarios; λ se busca con sección dorada. Es el mismo modelo que lmer(y ~ x + (1 | dia), REML = TRUE).

export const media = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export function desviacion(xs) {
  if (xs.length < 2) return null;
  const m = media(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

export function correlacion(xs, ys) {
  const pares = xs.map((x, i) => [x, ys[i]]).filter(([a, b]) => isFinite(a) && isFinite(b) && a != null && b != null);
  if (pares.length < 4) return null;
  const mx = media(pares.map((p) => p[0]));
  const my = media(pares.map((p) => p[1]));
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of pares) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  if (!sxx || !syy) return null;
  const r = sxy / Math.sqrt(sxx * syy);
  const n = pares.length;
  const t = r * Math.sqrt((n - 2) / Math.max(1e-12, 1 - r * r));
  return { r, n, p: valorP(t, n - 2) };
}

// ---------- álgebra pequeña ----------
function resolverConInversa(A) {
  const n = A.length;
  const M = A.map((fila, i) => [...fila, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  let logdet = 0;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let f = c + 1; f < n; f++) if (Math.abs(M[f][c]) > Math.abs(M[piv][c])) piv = f;
    if (Math.abs(M[piv][c]) < 1e-10) return null; // singular: predictores repetidos o sin variación
    [M[c], M[piv]] = [M[piv], M[c]];
    const d = M[c][c];
    logdet += Math.log(Math.abs(d));
    for (let j = 0; j < 2 * n; j++) M[c][j] /= d;
    for (let f = 0; f < n; f++) {
      if (f === c) continue;
      const k = M[f][c];
      if (!k) continue;
      for (let j = 0; j < 2 * n; j++) M[f][j] -= k * M[c][j];
    }
  }
  return { inversa: M.map((fila) => fila.slice(n)), logdet };
}

// ---------- distribución t ----------
function lgamma(x) {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (const k of c) ser += k / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}
function betacf(a, b, x) {
  const MAXIT = 200, EPS = 3e-14, FPMIN = 1e-300;
  let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}
function betai(a, b, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}
// p bilateral de un estadístico t con gl grados de libertad.
export function valorP(t, gl) {
  if (!isFinite(t) || gl <= 0) return null;
  return betai(gl / 2, 0.5, gl / (gl + t * t));
}
// Valor crítico t para un intervalo del 95 % (bisección sobre valorP).
export function tCritico(gl) {
  let lo = 0, hi = 50;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (valorP(m, gl) > 0.05) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
}

// ---------- modelo multinivel ----------
// filas: [{ grupo, y, x: [x1, x2, …] }]  (el intercepto se agrega solo)
// nombres: nombres de los predictores, en el orden de x.
export function multinivel(filas, nombres) {
  const datos = filas.filter((f) => isFinite(f.y) && f.x.every((v) => isFinite(v)));
  const N = datos.length;
  const p = nombres.length + 1;
  if (N < p + 5) return { error: "Faltan respuestas para estimar este modelo." };
  const grupos = new Map();
  for (const f of datos) {
    if (!grupos.has(f.grupo)) grupos.set(f.grupo, []);
    grupos.get(f.grupo).push(f);
  }
  const G = [...grupos.values()].map((filasG) => {
    const X = filasG.map((f) => [1, ...f.x]);
    const y = filasG.map((f) => f.y);
    const n = y.length;
    const mx = X[0].map((_, j) => X.reduce((a, fila) => a + fila[j], 0) / n);
    const my = y.reduce((a, b) => a + b, 0) / n;
    return { X, y, n, mx, my };
  });

  function ajustar(lambda) {
    const XtX = Array.from({ length: p }, () => Array(p).fill(0));
    const Xty = Array(p).fill(0);
    let yty = 0;
    let sumLog = 0;
    for (const g of G) {
      const th = 1 - 1 / Math.sqrt(1 + g.n * lambda);
      sumLog += Math.log(1 + g.n * lambda);
      for (let i = 0; i < g.n; i++) {
        const xs = g.X[i].map((v, j) => v - th * g.mx[j]);
        const ys = g.y[i] - th * g.my;
        for (let a = 0; a < p; a++) {
          Xty[a] += xs[a] * ys;
          for (let b = a; b < p; b++) XtX[a][b] += xs[a] * xs[b];
        }
        yty += ys * ys;
      }
    }
    for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) XtX[a][b] = XtX[b][a];
    const inv = resolverConInversa(XtX);
    if (!inv) return null;
    const beta = inv.inversa.map((fila) => fila.reduce((s, v, j) => s + v * Xty[j], 0));
    const rss = yty - beta.reduce((s, b, j) => s + b * Xty[j], 0);
    const s2 = Math.max(rss, 1e-12) / (N - p);
    const reml = -0.5 * ((N - p) * Math.log(s2) + sumLog + inv.logdet);
    return { beta, s2, inv: inv.inversa, reml };
  }

  // Sección dorada sobre log λ.
  const f = (l) => ajustar(Math.exp(l))?.reml ?? -Infinity;
  let a = -9, b = 5;
  const r = (Math.sqrt(5) - 1) / 2;
  let c = b - r * (b - a), d = a + r * (b - a);
  let fc = f(c), fd = f(d);
  for (let i = 0; i < 80; i++) {
    if (fc > fd) { b = d; d = c; fd = fc; c = b - r * (b - a); fc = f(c); }
    else { a = c; c = d; fc = fd; d = a + r * (b - a); fd = f(d); }
  }
  let lambda = Math.exp((a + b) / 2);
  let m = ajustar(lambda);
  const cero = ajustar(0); // en el borde (sin diferencias entre días)
  if (!m && !cero) return { error: "Hay predictores repetidos o que no cambian: quita alguno." };
  if (!m || (cero && cero.reml > m.reml)) { m = cero; lambda = 0; }
  const gl = Math.max(1, N - p);
  const tc = tCritico(gl);
  const coeficientes = ["(Intercepto)", ...nombres].map((nombre, j) => {
    const se = Math.sqrt(m.s2 * m.inv[j][j]);
    const t = m.beta[j] / se;
    return { nombre, b: m.beta[j], se, t, p: valorP(t, gl), li: m.beta[j] - tc * se, ls: m.beta[j] + tc * se };
  });
  const sigma2 = m.s2;
  const tau2 = lambda * m.s2;
  return { coeficientes, N, dias: G.length, sigma2, tau2, icc: tau2 / (tau2 + sigma2), gl };
}

// ICC de una sola variable (modelo vacío): qué parte de la variación es entre días y qué parte dentro del día.
export function iccVacio(filas) {
  const m = multinivel(filas.map((f) => ({ grupo: f.grupo, y: f.y, x: [] })), []);
  return m.error ? null : m;
}
